import { expect, test, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";

// Runs after rooms.e2e.ts and signs in with the account it created (one sign-in only). Real server, real socket.
const PASSWORD = "correct-horse-battery";
const viewport = { width: 1280, height: 900 };
// The earlier files use up the sign-in attempts of 127.0.0.1 (the limit is per address). This
// one comes "from" its own address, which the e2e server accepts (`TRUST_PROXY`).
test.use({ viewport, extraHTTPHeaders: { "x-forwarded-for": "10.20.30.40" } });

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  let crc = 0xffffffff;
  for (const byte of body) crc = CRC[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([head, body, tail]);
}

/** A PNG of a sand-coloured map with a dark green line every `step` pixels. */
function gridPng(width: number, height: number, step: number): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x += 1) {
      const line = x % step === 0 || y % step === 0;
      row.set(line ? [20, 83, 45] : [230, 220, 200], 1 + x * 3);
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * How many map pixels of the stage are sand-coloured: proof that the image is drawn. Each canvas
 * is read once, as a whole: a `getImageData` of one pixel makes the browser read the canvas
 * back from the GPU, and hundreds of them took 2.5 to 4 s (the poll's limit is 5 s).
 */
async function sandPixels(page: Page) {
  return page.evaluate(() => {
    let found = 0;
    for (const canvas of document.querySelectorAll("canvas")) {
      const ctx = canvas.getContext("2d");
      if (!ctx || canvas.width === 0 || canvas.height === 0) continue;
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 1; i < 20; i += 1) {
        for (let j = 1; j < 20; j += 1) {
          const x = Math.floor((canvas.width * i) / 20);
          const y = Math.floor((canvas.height * j) / 20);
          const at = (y * canvas.width + x) * 4;
          const [r, g, b] = [data[at]!, data[at + 1]!, data[at + 2]!];
          if (Math.abs(r - 230) < 25 && Math.abs(g - 220) < 25 && b > 150)
            found += 1;
        }
      }
    }
    return found;
  });
}

test("el máster sube un mapa, alinea la cuadrícula viéndola, la guarda y puede quitar el mapa", async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const sent: Record<string, unknown>[] = [];
  const received: Record<string, unknown>[] = [];
  page.on("websocket", (ws) => {
    ws.on("framesent", ({ payload }) =>
      sent.push(JSON.parse(String(payload)) as Record<string, unknown>),
    );
    ws.on("framereceived", ({ payload }) =>
      received.push(JSON.parse(String(payload)) as Record<string, unknown>),
    );
  });
  const updates = () => sent.filter((m) => m.type === "scene.update");

  // Sign in (once) and open the board of the room made by rooms.e2e.ts.
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("marta@example.com");
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Mis salas" })).toBeVisible();
  await page.getByRole("link", { name: "La cripta olvidada" }).click();
  await expect(
    page.getByRole("heading", { name: "La cripta olvidada" }),
  ).toBeVisible();
  const roomId = new URL(page.url()).pathname
    .split("/")
    .filter(Boolean)
    .at(-1)!;
  await page.goto(`/rooms/${roomId}/board`);
  await expect(page.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
  );

  // A new scene is an empty board: plain background and a grid, adjustable at once.
  await page.getByLabel("Nombre de la escena nueva").fill("Mazmorra");
  await page.getByRole("button", { name: "Nueva escena" }).click();
  await page.getByRole("tab", { name: "Mapa" }).click();
  await expect(
    page.getByRole("heading", { name: "Mapa y cuadrícula" }),
  ).toBeVisible();
  const stage = page.getByTestId("board-stage");
  await expect(stage).toHaveAttribute("data-map", "none");
  await expect(stage).toHaveAttribute("data-grid", "70,0,0");
  await expect(
    page.getByText("Esta escena no tiene mapa", { exact: false }),
  ).toBeVisible();

  // A format that is not accepted says so in Spanish and changes nothing.
  await page.getByLabel(/Subir imagen del mapa/).setInputFiles({
    name: "mapa.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  });
  await expect(page.getByRole("alert")).toContainText("Ese formato no vale");
  await expect(stage).toHaveAttribute("data-map", "none");
  expect(updates()).toHaveLength(0);

  // Upload an 800 x 600 map with a line every 100 px.
  await page.getByLabel(/Subir imagen del mapa/).setInputFiles({
    name: "mapa.png",
    mimeType: "image/png",
    buffer: gridPng(800, 600, 100),
  });
  await expect(page.getByText("Mapa guardado.")).toBeVisible();
  await expect(stage).toHaveAttribute("data-map", "loaded");
  expect(updates()).toHaveLength(1);
  expect(updates()[0]).toMatchObject({ mapAssetId: expect.any(String) });
  await expect.poll(() => sandPixels(page)).toBeGreaterThan(20);

  // Typing and keys only draw: nothing is sent until saved.
  await page.getByLabel("Tamaño de casilla", { exact: true }).fill("100");
  await page
    .getByLabel("Desplazamiento horizontal", { exact: true })
    .fill("13");
  await expect(stage).toHaveAttribute("data-grid", "100,13,0");
  await expect(page.getByText("Hay cambios sin guardar")).toBeVisible();
  // Shift+arrow moves 10, an arrow moves 1: 13 - 10 - 1 - 1 - 1 = 0.
  await page.getByLabel("Desplazamiento horizontal", { exact: true }).focus();
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(stage).toHaveAttribute("data-grid", "100,3,0");
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowLeft");
  await expect(stage).toHaveAttribute("data-grid", "100,0,0");
  expect(updates()).toHaveLength(1);

  await page.getByRole("button", { name: "Guardar cuadrícula" }).click();
  await expect(page.getByText("Cuadrícula guardada.").first()).toBeVisible();
  await expect.poll(() => updates().length).toBe(2);
  expect(updates()[1]).toMatchObject({ gridSize: 100 });
  expect(received.some((m) => m.type === "board.rejected")).toBe(false);

  // The server kept it: a fresh load gets map and grid from the stored scene.
  await page.reload();
  await expect(page.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
  );
  await page.getByRole("button", { name: /^Preparar «Mazmorra»/ }).click();
  await page.getByRole("tab", { name: "Mapa" }).click();
  const reloaded = page.getByTestId("board-stage");
  await expect(reloaded).toHaveAttribute("data-grid", "100,0,0");
  await expect(reloaded).toHaveAttribute("data-map", "loaded");
  const snapshot = received.findLast(
    (m) =>
      m.type === "scene.snapshot" &&
      (m.scene as { gridSize: number }).gridSize === 100,
  );
  expect(snapshot?.scene).toMatchObject({
    gridSize: 100,
    gridOffsetX: 0,
    gridOffsetY: 0,
    name: "Mazmorra",
  });
  expect((snapshot?.scene as { mapAssetId: unknown }).mapAssetId).toEqual(
    expect.any(String),
  );

  // A slider sends nothing while it is dragged, and one change when it is let go.
  const before = updates().length;
  const slider = page.getByLabel("Tamaño de casilla (deslizador)");
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + 4, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i += 1) {
    await page.mouse.move(box.x + (box.width * i) / 10, box.y + box.height / 2);
  }
  expect(updates()).toHaveLength(before);
  await expect
    .poll(async () => (await reloaded.getAttribute("data-grid"))?.split(",")[0])
    .not.toBe("100");
  await page.mouse.up();
  await expect.poll(() => updates().length).toBe(before + 1);

  // Taking the map away leaves a plain board with the grid.
  await page.getByRole("button", { name: "Quitar el mapa" }).click();
  await expect(page.getByText("Mapa quitado.")).toBeVisible();
  await expect(reloaded).toHaveAttribute("data-map", "none");
  expect(updates().at(-1)).toMatchObject({ mapAssetId: null });
  expect(received.some((m) => m.type === "board.rejected")).toBe(false);
  await context.close();
});
