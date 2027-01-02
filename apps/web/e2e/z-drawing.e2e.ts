import {
  createScene,
  expectNoOverflow,
  prepareScene,
  showOnTv,
  tool as railTool,
} from "./board-helpers";
import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";
import { deflateSync } from "node:zlib";

// Drawing on the board (F4-9). The first test runs with the real server and the account that
// rooms.e2e.ts created: Marta (game master) signs in once, and Pablo (player) once more, from
// another address, only to look at what the table is sent. The second one plays the server's
// socket, like z-board.e2e.ts, to measure how smooth the board is with a big map, 40 tokens
// and 200 strokes. Playwright runs the files in alphabetical order, so this one comes before
// z-manual, z-map and z-tokens: it makes its own scene and needs nothing from them.
const PASSWORD = "correct-horse-battery";
const viewport = { width: 1280, height: 900 };
test.use({ viewport, extraHTTPHeaders: { "x-forwarded-for": "10.20.30.43" } });

type Message = Record<string, unknown>;
type Drawing = {
  id: string;
  color: string;
  thickness: number;
  hidden?: boolean;
  data: { kind: string; points?: unknown[] };
};

/** What the table is sent when it joins: the first board message a player's socket gets. */
async function tableSnapshot(page: Page, roomId: string) {
  const text = await page.evaluate(
    (room) =>
      new Promise<string>((resolve, reject) => {
        const ws = new WebSocket(`ws://${location.host}/ws`);
        const timer = setTimeout(() => reject(new Error("no snapshot")), 8000);
        ws.onopen = () =>
          ws.send(JSON.stringify({ type: "room.subscribe", roomId: room }));
        ws.onmessage = (event) => {
          const raw = String(event.data);
          const message = JSON.parse(raw) as { type: string };
          if (
            message.type === "scene.snapshot" ||
            message.type === "board.empty"
          ) {
            clearTimeout(timer);
            ws.close();
            resolve(raw);
          }
        };
      }),
    roomId,
  );
  const drawings = (
    (JSON.parse(text) as { scene?: { drawings: Drawing[] } }).scene?.drawings ??
    []
  )
    // The public view lists drawings by id, which is random: compare them by kind.
    .sort((a, b) => a.data.kind.localeCompare(b.data.kind));
  return { text, drawings };
}

/** A drag with the mouse, in pixels from the top-left corner of the board's canvas. */
async function dragOnBoard(
  page: Page,
  from: [number, number],
  to: [number, number],
) {
  const canvas = page.getByTestId("board-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 12 });
  await page.mouse.up();
}

async function tapOnBoard(page: Page, at: [number, number]) {
  const canvas = page.getByTestId("board-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + at[0], box.y + at[1]);
}

test("el máster dibuja una línea y un rectángulo, cambia un color, borra con la goma, oculta, y lo deshace", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": "10.20.30.43" },
  });
  const page = await context.newPage();
  const sent: Message[] = [];
  const received: Message[] = [];
  page.on("websocket", (ws) => {
    ws.on("framesent", ({ payload }) =>
      sent.push(JSON.parse(String(payload)) as Message),
    );
    ws.on("framereceived", ({ payload }) =>
      received.push(JSON.parse(String(payload)) as Message),
    );
  });
  const ofType = (list: Message[], type: string) =>
    list.filter((m) => m.type === type);
  const accepted = () => ofType(received, "board.accepted").length;

  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("marta@example.com");
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Mis salas" })).toBeVisible();
  await page.getByRole("link", { name: "La cripta olvidada" }).click();
  const roomId = new URL(page.url()).pathname
    .split("/")
    .filter(Boolean)
    .at(-1)!;
  await page.goto(`/rooms/${roomId}/board`);
  await expect(page.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
  );

  // A scene on the table, empty: what the player gets can then be read from its snapshot.
  await createScene(page, "Mural");
  await expect(
    page.getByRole("heading", { name: "Mapa y cuadrícula" }),
  ).toBeVisible();
  await showOnTv(page);

  const pabloContext = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": "10.20.30.44" },
  });
  const pablo = await pabloContext.newPage();
  await pablo.goto("/login");
  await pablo.getByLabel("Correo electrónico").fill("pablo@example.com");
  await pablo.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await pablo.getByRole("button", { name: "Entrar" }).click();
  await expect(pablo.getByRole("heading", { name: "Mis salas" })).toBeVisible();
  expect((await tableSnapshot(pablo, roomId)).drawings).toHaveLength(0);

  await railTool(page, "Dibujar").click();
  const tools = page.getByRole("group", { name: "Herramienta", exact: true });
  const tool = (name: string): Locator =>
    tools.getByRole("button", { name, exact: true });
  const list = page.getByRole("list", { name: "Dibujos de la escena" });
  const item = (name: string | RegExp): Locator =>
    list.getByRole("button", { name });

  // The tool selector says what each one is in words, and starts on «Seleccionar».
  await expect(tool("Seleccionar")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("board-stage")).toHaveAttribute(
    "data-tool",
    "select",
  );

  // 1. A line: it shows at once and the server saves it. Nothing leaves while dragging.
  await tool("Línea").click();
  await expect(tool("Línea")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("board-stage")).toHaveAttribute(
    "data-tool",
    "line",
  );
  const canvas = page.getByTestId("board-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  // The bar and the list of the tool float over the top left of the map: draw below and to
  // the right of them.
  await page.mouse.move(box.x + 450, box.y + 320);
  await page.mouse.down();
  await page.mouse.move(box.x + 750, box.y + 320, { steps: 12 });
  expect(ofType(sent, "drawing.add")).toHaveLength(0);
  await page.mouse.up();
  await expect(item("Línea 1")).toBeVisible();
  await expect.poll(accepted).toBeGreaterThan(1);
  const addedLine = ofType(sent, "drawing.add").at(-1)!;
  expect(addedLine).toMatchObject({
    data: { kind: "line" },
    color: "#dc2626",
    thickness: 10,
  });
  const { from, to } = addedLine.data as {
    from: [number, number];
    to: [number, number];
  };
  expect(to[0] - from[0]).toBeGreaterThan(300);
  expect(to[1]).toBe(from[1]);

  // 2. A rectangle.
  await tool("Rectángulo").click();
  await dragOnBoard(page, [450, 460], [750, 560]);
  await expect(item("Rectángulo 2")).toBeVisible();
  await expect.poll(accepted).toBeGreaterThan(2);
  expect(ofType(sent, "drawing.add").at(-1)).toMatchObject({
    data: { kind: "rectangle" },
    thickness: 10,
  });
  expect(ofType(received, "board.rejected")).toHaveLength(0);

  // The server keeps both, and the table gets both.
  const atTable = await tableSnapshot(pablo, roomId);
  expect(atTable.drawings.map((d) => d.data.kind)).toEqual([
    "line",
    "rectangle",
  ]);
  expect(atTable.text).not.toContain('"hidden"');
  const lineId = (ofType(received, "drawing.created")[0]!.drawing as Drawing)
    .id;

  // 3. Change the colour of the line, from the panel.
  await item("Línea 1").click();
  await expect(
    page.getByRole("heading", { name: "Dibujo elegido: Línea 1" }),
  ).toBeVisible();
  await page
    .getByRole("group", { name: "Color (Dibujo elegido: Línea 1)" })
    .getByRole("button", { name: "Azul" })
    .click();
  await expect
    .poll(() => ofType(sent, "drawing.update").length)
    .toBeGreaterThan(0);
  expect(ofType(sent, "drawing.update").at(-1)).toMatchObject({
    drawingId: lineId,
    color: "#2563eb",
  });
  await expect
    .poll(
      async () =>
        (await tableSnapshot(pablo, roomId)).drawings.find(
          (d) => d.id === lineId,
        )?.color,
    )
    .toBe("#2563eb");

  // 4. The eraser: a tap on the line deletes it.
  await tool("Goma").click();
  await tapOnBoard(page, [600, 320]);
  await expect(item(/^Línea/)).toHaveCount(0);
  await expect
    .poll(() => ofType(sent, "drawing.remove").length)
    .toBeGreaterThan(0);
  expect(ofType(sent, "drawing.remove").at(-1)).toMatchObject({
    drawingId: lineId,
  });
  await expect
    .poll(async () =>
      (await tableSnapshot(pablo, roomId)).drawings.map((d) => d.data.kind),
    )
    .toEqual(["rectangle"]);
  // The rectangle was not touched by it.
  await expect(item("Rectángulo 1")).toBeVisible();

  // 5. Hide the rectangle: the table has nothing of it, not even that it exists.
  await item("Rectángulo 1").click();
  await page.getByRole("button", { name: "Ocultar a la mesa" }).click();
  await expect(item("Rectángulo 1 (oculto a la mesa)")).toBeVisible();
  await expect(
    page.getByText("Oculto: los jugadores y la pantalla"),
  ).toBeVisible();
  const secret = await tableSnapshot(pablo, roomId);
  expect(secret.drawings).toHaveLength(0);
  expect(secret.text).not.toContain("rectangle");
  expect(secret.text).not.toContain('"hidden"');
  expect(ofType(received, "board.rejected")).toHaveLength(0);

  // 6. Undo, last in first out. The button first: the rectangle is shown again.
  await page.getByRole("button", { name: "Deshacer dibujo" }).click();
  await expect(item("Rectángulo 1")).toBeVisible();
  await expect
    .poll(async () =>
      (await tableSnapshot(pablo, roomId)).drawings.map((d) => d.data.kind),
    )
    .toEqual(["rectangle"]);
  // Then Ctrl+Z (the eraser is the tool, so it undoes drawings): the line is back, blue,
  // under a new id.
  const createdBefore = ofType(received, "drawing.created").length;
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+Z");
  await expect(item(/^Línea/)).toHaveCount(1);
  await expect
    .poll(() => ofType(received, "drawing.created").length)
    .toBe(createdBefore + 1);
  const back = ofType(received, "drawing.created").at(-1)!.drawing as Drawing;
  expect(back.id).not.toBe(lineId);
  expect(back.color).toBe("#2563eb");
  await expect
    .poll(async () =>
      (await tableSnapshot(pablo, roomId)).drawings.map((d) => d.data.kind),
    )
    .toEqual(["line", "rectangle"]);
  // One more: the colour change goes back too, and it finds the line under its new id.
  await page.keyboard.press("Control+Z");
  await expect
    .poll(() => ofType(sent, "drawing.update").at(-1)?.color)
    .toBe("#dc2626");
  expect(ofType(sent, "drawing.update").at(-1)!.drawingId).toBe(back.id);
  await expect
    .poll(
      async () =>
        (await tableSnapshot(pablo, roomId)).drawings.find(
          (d) => d.id === back.id,
        )?.color,
    )
    .toBe("#dc2626");
  expect(ofType(received, "board.rejected")).toHaveLength(0);

  // What the server saved, read from the database when the game master comes back (the view
  // fits to the drawings now, which is why this is the last thing the test does).
  await page.reload();
  await expect(page.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
  );
  await prepareScene(page, "Mural");
  await railTool(page, "Dibujar").click();
  await expect(item("Rectángulo 1")).toBeVisible();
  await expect(item("Línea 2")).toBeVisible();
  const stored = (
    received.findLast(
      (m) =>
        m.type === "scene.snapshot" &&
        (m.scene as { name?: string }).name === "Mural",
    )!.scene as { drawings: Drawing[] }
  ).drawings;
  expect(stored.map((d) => [d.data.kind, d.color, d.hidden])).toEqual([
    ["rectangle", "#dc2626", false],
    ["line", "#dc2626", false],
  ]);

  // A folded phone: the list folds away behind a button, and so does the panel that was open
  // beside the map. Undo and zoom stay in reach under the bar of tools.
  await page.setViewportSize({ width: 344, height: 882 });
  await expect(list).toBeHidden();
  await expect(
    page.getByRole("complementary", { name: "Panel del tablero" }),
  ).toBeHidden();
  await page
    .getByRole("button", { name: "Acercar", exact: true })
    .click({ trial: true });
  const fold = page.getByRole("button", { name: "Dibujos (2)" });
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await fold.click();
  await expect(item("Rectángulo 1")).toBeVisible();
  await item("Rectángulo 1").click();
  await expect(
    page.getByRole("button", { name: "Editar dibujo" }),
  ).toHaveAttribute("aria-expanded", "true");
  // Taking up a tool folds it again, to draw on the map.
  await tool("Mano alzada").click();
  await expect(list).toBeHidden();
  await expectNoOverflow(page);

  await pabloContext.close();
  await context.close();
});

// ---------------------------------------------------------------------------
// Smoothness with the load of F4-6 plus a real map of 4000 x 3000
// ---------------------------------------------------------------------------

const ROOM = "e2e-room";
const SCENE = "e2e-scene";
const TOKENS = 40;
const STROKES = 200;
const MAP = { width: 4000, height: 3000 };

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

/** A grey PNG of the given size (8-bit greyscale, no filter): a map the browser must decode. */
function greyPng(width: number, height: number): Buffer {
  const rows = Buffer.alloc((1 + width) * height);
  for (let y = 0; y < height; y += 1) {
    rows.fill(40 + (y % 64), y * (1 + width) + 1, (y + 1) * (1 + width));
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 0, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function signedIn(browser: Browser) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.route("**/api/me", (route) =>
    route.fulfill({
      json: {
        id: "u1",
        name: "Marta",
        email: "marta@example.com",
        role: "user",
      },
    }),
  );
  return page;
}

function snapshot() {
  const tokens = Array.from({ length: TOKENS }, (_, i) => ({
    id: `t${i}`,
    x: 400 + (i % 8) * 450,
    y: 400 + Math.floor(i / 8) * 500,
    width: 120,
    height: 120,
    name: `Ficha ${i + 1}`,
    color: "#c2410c",
    assetId: null,
    hidden: false,
    characterId: null,
  }));
  const drawings = Array.from({ length: STROKES }, (_, i) => ({
    id: `d${i}`,
    data: {
      kind: "stroke" as const,
      points: Array.from({ length: 20 }, (_, p) => [
        100 + (i % 20) * 190 + p * 8,
        100 + Math.floor(i / 20) * 280 + Math.sin(p / 2) * 40,
      ]),
    },
    color: "#facc15",
    thickness: 6,
    hidden: false,
  }));
  return {
    type: "scene.snapshot",
    roomId: ROOM,
    sceneId: SCENE,
    seq: 0,
    scene: {
      name: "Prueba",
      revision: 1,
      mapAssetId: "e2e-map",
      viewRect: null,
      gridSize: 200,
      gridOffsetX: 0,
      gridOffsetY: 0,
      gridVisible: true,
      tokens,
      drawings,
    },
  };
}

/** Frame times (ms) between animation frames while `during` runs: same method as z-board. */
async function measureFrames(page: Page, during: () => Promise<void>) {
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __run: boolean };
    w.__frames = [];
    w.__run = true;
    let last = performance.now();
    const loop = (now: number) => {
      w.__frames.push(now - last);
      last = now;
      if (w.__run) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await during();
  const frames = await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __run: boolean };
    w.__run = false;
    return w.__frames.slice(1);
  });
  const sorted = [...frames].sort((a, b) => a - b);
  const total = frames.reduce((a, b) => a + b, 0);
  return {
    frames: frames.length,
    fps: Math.round((frames.length * 1000) / total),
    medianMs: Number(sorted[Math.floor(sorted.length / 2)]?.toFixed(1)),
    p95Ms: Number(sorted[Math.floor(sorted.length * 0.95)]?.toFixed(1)),
    maxMs: Number(sorted.at(-1)?.toFixed(1)),
    over33ms: frames.filter((f) => f > 33.4).length,
  };
}

test("el tablero sigue fluido con un mapa de 4000x3000, 40 fichas y 200 trazos: arrastrar una ficha, dibujar y mover la vista", async ({
  browser,
}, testInfo) => {
  test.setTimeout(90_000);
  const page = await signedIn(browser);
  const png = greyPng(MAP.width, MAP.height);
  await page.route("**/api/assets/e2e-map", (route) =>
    route.fulfill({ body: png, contentType: "image/png" }),
  );
  const received: Message[] = [];
  await page.routeWebSocket(/\/ws$/, (ws) => {
    // A server that accepts every change, so that one change does not wait for the next.
    let seq = 0;
    let revision = 1;
    const answer = (message: Message) => {
      seq += 1;
      revision += 1;
      if (message.type === "token.move") {
        const token = snapshot().scene.tokens.find(
          (t) => t.id === message.tokenId,
        );
        ws.send(
          JSON.stringify({
            type: "token.updated",
            roomId: ROOM,
            sceneId: SCENE,
            seq,
            token: { ...token, x: message.x, y: message.y },
          }),
        );
      } else if (message.type === "drawing.add") {
        ws.send(
          JSON.stringify({
            type: "drawing.created",
            roomId: ROOM,
            sceneId: SCENE,
            seq,
            drawing: {
              id: `new${seq}`,
              data: message.data,
              color: message.color,
              thickness: message.thickness,
              hidden: false,
            },
          }),
        );
      }
      ws.send(
        JSON.stringify({
          type: "board.accepted",
          roomId: ROOM,
          sceneId: SCENE,
          requestId: message.requestId,
          revision,
        }),
      );
    };
    ws.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as Message;
      received.push(message);
      if (message.type === "room.subscribe") {
        ws.send(JSON.stringify({ type: "room.subscribed", roomId: ROOM }));
        ws.send(JSON.stringify(snapshot()));
      } else if (
        message.type === "token.move" ||
        message.type === "drawing.add"
      ) {
        answer(message);
      }
    });
  });
  await page.goto(`/rooms/${ROOM}/board`);
  await expect(page.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
  );
  await expect(page.getByTestId("board-canvas")).toHaveAttribute(
    "aria-label",
    `Tablero de juego: ${TOKENS} fichas y ${STROKES} dibujos.`,
  );
  await expect(page.getByTestId("board-stage")).toHaveAttribute(
    "data-map",
    "loaded",
    { timeout: 30_000 },
  );

  const canvas = page.getByTestId("board-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  // Where the map really is: fitting it leaves room for what floats over it.
  const [scale, left, top] = (await canvas
    .locator("[data-view]")
    .first()
    .getAttribute("data-view"))!
    .split(",")
    .map(Number) as [number, number, number];
  const screen = (x: number, y: number) => ({
    x: box.x + left + x * scale,
    y: box.y + top + y * scale,
  });
  const ofType = (type: string) => received.filter((m) => m.type === type);

  // 1. Drag a token with the mouse (the select tool): 90 moves, one every 16 ms.
  const token = screen(460, 460);
  const tokenDrag = await measureFrames(page, async () => {
    await page.mouse.move(token.x, token.y);
    await page.mouse.down();
    for (let i = 1; i <= 90; i += 1) {
      await page.mouse.move(token.x + i * 4, token.y + Math.sin(i / 8) * 40);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
  });
  expect(ofType("token.drag").length).toBeGreaterThan(0);
  expect(ofType("token.move")).toHaveLength(1);

  // 2. Draw a freehand stroke: 120 moves. Nothing is sent until the finger lifts.
  await railTool(page, "Dibujar").click();
  await page
    .getByRole("group", { name: "Herramienta", exact: true })
    .getByRole("button", { name: "Mano alzada", exact: true })
    .click();
  await canvas.scrollIntoViewIfNeeded();
  const where = (await canvas.boundingBox())!;
  // The tray of the tool floats over the left of the map: draw to the right of it.
  const start = { x: where.x + 440, y: where.y + 300 };
  let sentWhileDrawing = -1;
  const drawing = await measureFrames(page, async () => {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    for (let i = 1; i <= 120; i += 1) {
      await page.mouse.move(
        start.x + i * 3,
        start.y + Math.sin(i / 6) * 90 + (i % 3),
      );
      await page.waitForTimeout(16);
    }
    sentWhileDrawing = ofType("drawing.add").length;
    await page.mouse.up();
  });
  expect(sentWhileDrawing).toBe(0);
  await expect.poll(() => ofType("drawing.add").length).toBe(1);
  const stroke = ofType("drawing.add")[0]!;
  const points = (stroke.data as { points: unknown[] }).points;
  expect(points.length).toBeGreaterThanOrEqual(2);
  // 120 raw points become fewer: the stroke was simplified before it left.
  expect(points.length).toBeLessThan(121);
  expect(stroke).toMatchObject({ roomId: ROOM, sceneId: SCENE, hidden: false });
  await expect(
    page
      .getByRole("list", { name: "Dibujos de la escena" })
      .getByRole("button", { name: `Trazo ${STROKES + 1}` }),
  ).toBeVisible();

  // 3. The view, at full load: wheel zoom and a pan with the middle button (as in F4-6).
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const viewing = await measureFrames(page, async () => {
    await page.mouse.move(cx, cy);
    for (let i = 0; i < 30; i += 1) {
      await page.mouse.wheel(0, i % 2 === 0 ? -120 : 120);
      await page.waitForTimeout(16);
    }
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: "middle" });
    for (let i = 0; i < 90; i += 1) {
      await page.mouse.move(cx + i * 3, cy + Math.sin(i / 8) * 80);
      await page.waitForTimeout(16);
    }
    await page.mouse.up({ button: "middle" });
  });

  const report = {
    map: `${MAP.width}x${MAP.height}`,
    tokens: TOKENS,
    strokes: STROKES,
    tokenDrag,
    drawing,
    viewing,
    strokePoints: `${points.length} of 120`,
  };
  console.log(`[F4-9 frames] ${JSON.stringify(report)}`);
  testInfo.annotations.push({
    type: "frames",
    description: JSON.stringify(report),
  });
  // Headless Chrome on a PC is not a tablet: this only catches a collapse, not a tablet's fps.
  expect(tokenDrag.fps).toBeGreaterThan(30);
  expect(drawing.fps).toBeGreaterThan(30);
  expect(viewing.fps).toBeGreaterThan(30);
  await page.context().close();
});
