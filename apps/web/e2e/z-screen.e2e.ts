import {
  createScene,
  openPlainTokenForm,
  openScreenMenu,
  showOnTv,
  tool as railTool,
} from "./board-helpers";
import { expect, test, type Page } from "@playwright/test";

// The screen of the table (F4-12). Real server, real sockets, two browsers: the screen has
// no account and Marta (the account rooms.e2e.ts created) signs in once. Runs after
// z-displays.e2e.ts (Playwright orders files by name). It pairs its own screen, makes its
// own scene and leaves the screen paired: later files never look at displays.
const PASSWORD = "correct-horse-battery";
const masterViewport = { width: 1280, height: 900 };
// A screen whose proportions differ from the zone chosen, so the bars show.
const tvViewport = { width: 1000, height: 600 };

type Frame = Record<string, unknown>;

/** Replaces full screen and the wake lock, so a headed Chrome is not really made full screen. */
const fakeScreenApis = () => {
  const calls = { fullscreen: 0, wakeLock: 0 };
  Object.assign(window, { __screenCalls: calls });
  Element.prototype.requestFullscreen = () => {
    calls.fullscreen += 1;
    return Promise.resolve();
  };
  Object.defineProperty(navigator, "wakeLock", {
    configurable: true,
    value: {
      request: () => {
        calls.wakeLock += 1;
        return Promise.resolve({
          release: () => Promise.resolve(),
          addEventListener: () => undefined,
        });
      },
    },
  });
};

/** The stage transform of the canvas inside `scope`, as the board writes it. */
async function stageView(page: Page, scope: string) {
  const text = await page
    .locator(`${scope} [data-view]`)
    .first()
    .getAttribute("data-view");
  const [scale, x, y] = text!.split(",").map(Number) as [
    number,
    number,
    number,
  ];
  return { scale, x, y };
}

/**
 * Opaque pixels (alpha above 230) of every canvas in `scope`, each read once as a whole; the
 * grid is translucent, so only tokens count. `at` is a point of the first canvas to look at
 * in CSS pixels.
 */
async function opaque(page: Page, scope: string, at: { x: number; y: number }) {
  return page.evaluate(
    ({ scope, at }) => {
      let count = 0;
      let atPoint = false;
      for (const canvas of document.querySelectorAll<HTMLCanvasElement>(
        `${scope} canvas`,
      )) {
        const ctx = canvas.getContext("2d");
        if (!ctx || canvas.width === 0 || canvas.height === 0) continue;
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        for (let i = 3; i < data.length; i += 4) if (data[i]! > 230) count += 1;
        const px = Math.round((at.x * canvas.width) / canvas.clientWidth);
        const py = Math.round((at.y * canvas.height) / canvas.clientHeight);
        if (px >= 0 && py >= 0 && px < canvas.width && py < canvas.height) {
          if (data[(py * canvas.width + px) * 4 + 3]! > 230) atPoint = true;
        }
      }
      return { count, atPoint };
    },
    { scope, at },
  );
}

/** A second of red video, made by the browser itself: nothing to keep in the repository. */
async function recordVideo(): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 90;
  const context = canvas.getContext("2d")!;
  // Frames are pushed by hand: a page in the background may not composite on its own.
  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
  const parts: Blob[] = [];
  recorder.ondataavailable = (event) => parts.push(event.data);
  const done = new Promise((resolve) => (recorder.onstop = resolve));
  recorder.start();
  for (let frame = 0; frame < 25; frame++) {
    context.fillStyle = frame % 2 ? "#ff0000" : "#ee0000";
    context.fillRect(0, 0, 160, 90);
    track.requestFrame();
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  recorder.stop();
  await done;
  const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
  return btoa(String.fromCharCode(...bytes));
}

test("el máster elige la zona, la pantalla emparejada muestra solo esa zona a pantalla completa, sin controles ni datos privados, y la guía es pública", async ({
  browser,
}) => {
  const master = await browser.newContext({
    viewport: masterViewport,
    extraHTTPHeaders: { "x-forwarded-for": "10.20.30.47" },
  });
  const screen = await browser.newContext({
    viewport: tvViewport,
    extraHTTPHeaders: { "x-forwarded-for": "10.20.30.48" },
  });
  const gm = await master.newPage();
  const tv = await screen.newPage();
  await tv.addInitScript(fakeScreenApis);

  const sent: Frame[] = [];
  const received: Frame[] = [];
  gm.on("websocket", (ws) => {
    ws.on("framesent", ({ payload }) =>
      sent.push(JSON.parse(String(payload)) as Frame),
    );
    ws.on("framereceived", ({ payload }) =>
      received.push(JSON.parse(String(payload)) as Frame),
    );
  });
  const tvFrames: string[] = [];
  tv.on("websocket", (ws) => {
    ws.on("framereceived", ({ payload }) => tvFrames.push(String(payload)));
  });
  const sentOfType = (type: string) => sent.filter((m) => m.type === type);

  // The screen, not paired yet, offers the guide (open without signing in).
  await tv.goto("/display");
  await expect(
    tv.getByRole("heading", { name: "Empareja esta pantalla" }),
  ).toBeVisible();
  const guideLink = tv.getByRole("link", {
    name: "Cómo preparar una tablet o una tele",
    exact: true,
  });
  await expect(guideLink).toHaveAttribute("href", "/ayuda/pantalla");
  const code = (await tv.getByLabel("Código de emparejamiento").textContent())!;
  expect(code).toMatch(/^\d{6}$/);

  // The guide, in another tab with no session: steps and the warning, in words.
  const guide = await screen.newPage();
  await guide.goto("/ayuda/pantalla");
  await expect(
    guide.getByRole("heading", {
      name: "Cómo preparar la pantalla de la mesa",
    }),
  ).toBeVisible();
  await expect(guide).toHaveURL(/\/ayuda\/pantalla$/);
  const warning = guide.getByTestId("screen-warning");
  await expect(warning).toBeVisible();
  await expect(warning).toContainText("Aviso importante");
  await expect(warning).toContainText(
    "No uses para la pantalla el mismo dispositivo con el que diriges la partida: lo que ves como máster se mostraría en la TV.",
  );
  await expect(
    guide.getByRole("heading", { name: "Con una tablet Android" }),
  ).toBeVisible();
  await expect(
    guide.getByRole("heading", { name: "Desde un ordenador" }),
  ).toBeVisible();
  await expect(
    guide.getByRole("heading", { name: "Desde un móvil o una tablet Android" }),
  ).toBeVisible();
  await expect(guide.getByText("Enviar pestaña")).toBeVisible();
  await guide.close();

  // The game master signs in (once), confirms the screen and opens the board.
  await gm.goto("/login");
  await gm.getByLabel("Correo electrónico").fill("marta@example.com");
  await gm.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await gm.getByRole("button", { name: "Entrar" }).click();
  await expect(gm.getByRole("heading", { name: "Mis salas" })).toBeVisible();
  await gm.getByRole("link", { name: "La cripta olvidada" }).click();
  await expect(
    gm.getByRole("heading", { name: "La cripta olvidada" }),
  ).toBeVisible();
  const roomId = new URL(gm.url()).pathname.split("/").filter(Boolean).at(-1)!;
  // The step of the screens, in «Preparar la mesa», links to the guide.
  await gm.getByRole("tab", { name: "Preparar la mesa" }).click();
  await expect(
    gm.getByRole("link", {
      name: "Cómo preparar una tablet o una tele para la pantalla",
      exact: true,
    }),
  ).toHaveAttribute("href", "/ayuda/pantalla");

  await gm.goto(`/pair?code=${code}`);
  await gm.getByLabel("Sala").selectOption({ label: "La cripta olvidada" });
  await gm.getByLabel("Nombre de la pantalla").fill("Tele de la zona");
  await gm.getByRole("button", { name: "Confirmar emparejamiento" }).click();
  await expect(gm.getByText(/Pantalla emparejada/)).toBeVisible();
  await expect(tv.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
    { timeout: 20_000 },
  );

  // A scene on the table with a visible token and a hidden one.
  await gm.goto(`/rooms/${roomId}/board`);
  await expect(gm.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
  );
  await createScene(gm, "Cripta con zona");
  await openScreenMenu(gm);
  await expect(
    gm.getByRole("heading", { name: "Zona visible en la pantalla" }),
  ).toBeVisible();
  await gm.keyboard.press("Escape");
  await expect(
    gm.getByRole("heading", { name: "Zona visible en la pantalla" }),
  ).toBeHidden();
  await showOnTv(gm);

  await openPlainTokenForm(gm);
  await gm.getByLabel("Nombre de la ficha").fill("Goblin");
  await gm.getByRole("button", { name: "Añadir ficha" }).click();
  const list = gm.getByRole("list", { name: "Fichas de la escena" });
  await expect(list.getByRole("button", { name: "Goblin" })).toBeVisible();
  await gm.getByLabel("Nombre de la ficha").fill("Dragón secreto");
  await gm.getByRole("button", { name: "Añadir ficha" }).click();
  await list.getByRole("button", { name: "Dragón secreto" }).click();
  await gm.getByRole("button", { name: "Ocultar a la mesa" }).click();
  await expect(
    list.getByRole("button", { name: "Dragón secreto (oculta a la mesa)" }),
  ).toBeVisible();
  await expect.poll(() => sentOfType("token.add").length).toBe(2);
  const goblin = sentOfType("token.add").find((m) => m.name === "Goblin")! as {
    x: number;
    y: number;
  };

  // The dragon was shown for an instant before it was hidden, so the screen starts over: from
  // here on, nothing it is sent may mention it.
  tvFrames.length = 0;
  await tv.reload();
  await expect(tv.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
    { timeout: 20_000 },
  );

  // With no zone chosen the screen shows the whole board: no zone box at all.
  await expect(tv.getByTestId("board-canvas")).toBeVisible();
  await expect(tv.getByTestId("display-zone")).toHaveCount(0);
  await expect(gm.getByTestId("zone-current")).toHaveText(
    "La pantalla muestra todo el mapa.",
  );

  // With the select tool, dragging over the empty board changes nothing in the zone.
  const canvas = gm.getByTestId("board-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await gm.mouse.move(box.x + 30, box.y + 30);
  await gm.mouse.down();
  await gm.mouse.move(box.x + 140, box.y + 110, { steps: 4 });
  await gm.mouse.up();
  await expect(gm.getByTestId("board-stage")).not.toHaveAttribute(
    "data-zone-preview",
    /.+/,
  );

  // Draw the zone with the mouse: it is marked while dragging and saved when let go.
  await openScreenMenu(gm);
  const pick = gm.getByRole("button", {
    name: "Elegir zona con el ratón o un dedo",
  });
  await pick.click();
  await expect(pick).toHaveAttribute("aria-pressed", "true");
  // The help line that appears moves the board down: measure it again.
  await expect(gm.getByText(/Dibuja la zona sobre el tablero/)).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  const picking = (await canvas.boundingBox())!;
  const view = await stageView(gm, '[data-testid="board-stage"]');
  // A drag around the goblin, from the screen position of its surroundings.
  const corner = {
    x: (goblin.x - 100) * view.scale + view.x,
    y: (goblin.y - 100) * view.scale + view.y,
  };
  await gm.mouse.move(picking.x + corner.x, picking.y + corner.y);
  await gm.mouse.down();
  await gm.mouse.move(
    picking.x + corner.x + 300 * view.scale,
    picking.y + corner.y + 200 * view.scale,
    { steps: 6 },
  );
  await expect(gm.getByTestId("board-stage")).toHaveAttribute(
    "data-zone-preview",
    /^-?\d+,-?\d+,\d+,\d+$/,
  );
  expect(sentOfType("display.view")).toHaveLength(0);
  await gm.mouse.up();
  await expect(pick).toHaveAttribute("aria-pressed", "false");
  await expect(gm.getByText("Zona guardada.")).toBeVisible();
  await expect.poll(() => sentOfType("display.view").length).toBe(1);
  expect(sentOfType("display.view")[0]).toMatchObject({ roomId });
  const zone = sentOfType("display.view")[0]!.rect as {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  // Within a pixel and a half of the screen, in map units at this zoom.
  const tolerance = Math.max(2, 1.5 / view.scale);
  expect(Math.abs(zone.width - 300)).toBeLessThan(tolerance);
  expect(Math.abs(zone.height - 200)).toBeLessThan(tolerance);
  expect(Math.abs(zone.x - (goblin.x - 100))).toBeLessThan(tolerance);
  expect(received.filter((m) => m.type === "board.rejected")).toHaveLength(0);

  // The screen shows only that zone: the canvas is the zone, as large as it fits and centred.
  // 300 x 200 on 1000 x 600: scale 3, canvas 900 x 600 with a bar of 50 on each side.
  const zoneBox = tv.getByTestId("display-zone");
  await expect(zoneBox).toHaveAttribute(
    "data-zone",
    `${zone.x},${zone.y},${zone.width},${zone.height}`,
  );
  const scale = Math.min(1000 / zone.width, 600 / zone.height);
  const rect = (await zoneBox.boundingBox())!;
  expect(rect.width).toBeCloseTo(zone.width * scale, -1);
  expect(rect.height).toBeCloseTo(zone.height * scale, -1);
  const tvView = await stageView(tv, '[data-testid="display-zone"]');
  expect(tvView.scale).toBeCloseTo(scale, 1);
  // The zone's corner is the canvas corner.
  expect(Math.abs(zone.x * tvView.scale + tvView.x)).toBeLessThan(2);
  expect(Math.abs(zone.y * tvView.scale + tvView.y)).toBeLessThan(2);
  // The goblin is drawn where the zone puts it (and nothing else is opaque).
  const at = {
    x: (goblin.x + 10) * tvView.scale + tvView.x,
    y: (goblin.y + 10) * tvView.scale + tvView.y,
  };
  await expect
    .poll(
      async () =>
        (await opaque(tv, '[data-testid="display-zone"]', at)).atPoint,
    )
    .toBe(true);
  const inside = await opaque(tv, '[data-testid="display-zone"]', at);
  const area = 70 * tvView.scale;
  expect(inside.count).toBeGreaterThan(area * area * 0.5);
  expect(inside.count).toBeLessThan(area * area * 1.3);

  // The tap that starts the screen: full screen and the device kept on; then no controls.
  const start = tv.getByRole("button", { name: "Empezar" });
  await expect(start).toBeVisible();
  await expect(tv.getByRole("link")).toHaveCount(0);
  await start.click();
  await expect(start).toHaveCount(0);
  const calls = await tv.evaluate(
    () =>
      (window as unknown as { __screenCalls: Record<string, number> })
        .__screenCalls,
  );
  expect(calls).toEqual({ fullscreen: 1, wakeLock: 1 });
  await expect(
    tv.locator(
      "a, button, input, select, textarea, summary, [role=button], [role=link], [tabindex]",
    ),
  ).toHaveCount(0);
  // Nothing private: not on the page, and not in anything the screen was sent.
  const body = await tv.locator("body").innerText();
  for (const secret of [
    "Dragón secreto",
    "Zona visible",
    "marta@example.com",
  ]) {
    expect(body).not.toContain(secret);
    expect(tvFrames.join("")).not.toContain(secret);
  }
  expect(body).not.toMatch(/undefined|debug/i);

  // A zone away from the goblin: zoom into a corner of the map and show what is seen.
  await canvas.scrollIntoViewIfNeeded();
  const now = (await canvas.boundingBox())!;
  await gm.mouse.move(now.x + now.width - 5, now.y + now.height - 5);
  await gm.mouse.wheel(0, -900);
  await openScreenMenu(gm);
  await gm.getByRole("button", { name: "Mostrar lo que veo" }).click();
  await expect.poll(() => sentOfType("display.view").length).toBe(2);
  const away = sentOfType("display.view")[1]!.rect as typeof zone;
  expect(away.x).toBeGreaterThan(goblin.x + 70);
  await expect(zoneBox).toHaveAttribute(
    "data-zone",
    `${away.x},${away.y},${away.width},${away.height}`,
  );
  await expect
    .poll(
      async () =>
        (await opaque(tv, '[data-testid="display-zone"]', { x: 0, y: 0 }))
          .count,
    )
    .toBe(0);

  // After a reload the screen still shows that zone (it comes from the server).
  await tv.reload();
  await expect(tv.getByTestId("display-zone")).toHaveAttribute(
    "data-zone",
    `${away.x},${away.y},${away.width},${away.height}`,
    { timeout: 20_000 },
  );

  // Back to the whole map.
  await openScreenMenu(gm);
  await gm.getByRole("button", { name: "Ver todo el mapa" }).click();
  await expect(
    gm.getByText("La pantalla vuelve a mostrar todo el mapa."),
  ).toBeVisible();
  await expect(tv.getByTestId("display-zone")).toHaveCount(0);
  await expect(gm.getByTestId("zone-current")).toHaveText(
    "La pantalla muestra todo el mapa.",
  );

  // From the board, without leaving it: a hidden roll and then an open one. The screen
  // shows only the open one.
  // The menu of the screen closes with Escape and gives the focus back to its button.
  await gm.keyboard.press("Escape");
  await expect(gm.getByRole("button", { name: /^En la tele:/ })).toBeFocused();
  await expect(
    gm.getByRole("heading", { name: "Qué ve la mesa" }),
  ).toBeHidden();
  await gm.getByRole("tab", { name: "Mesa" }).click();
  // The dice can be tapped; the notation is there for who wants to write it.
  await gm.getByRole("button", { name: "Añadir un d6" }).click();
  await gm.getByRole("button", { name: "Añadir un d6" }).click();
  await gm.getByRole("button", { name: "Sumar 1 al modificador" }).click();
  await expect(gm.getByText("2d6+1", { exact: true })).toBeVisible();
  await gm.getByRole("button", { name: "Borrar", exact: true }).click();
  await gm.getByText("Escribir la tirada a mano").click();
  const formula = gm.getByLabel("Tirada libre (por ejemplo, 2d6+3)");
  await formula.fill("1d4+200");
  await gm.getByLabel("Tirada oculta: solo la ves tú").check();
  await gm.getByRole("button", { name: "Tirar", exact: true }).click();
  await expect(gm.getByText("1d4+200").first()).toBeVisible();
  await gm.getByLabel("Tirada oculta: solo la ves tú").uncheck();
  await formula.fill("1d4+100");
  await gm.getByRole("button", { name: "Tirar", exact: true }).click();
  const table = tv.getByRole("list", { name: "Tiradas en la mesa" });
  await expect(table.getByRole("listitem")).toHaveCount(1);
  await expect(table).toContainText("1d4+100");
  await expect(table).not.toContainText("1d4+200");
  expect(tvFrames.join("")).not.toContain("1d4+200");
  await expect(
    gm.getByRole("heading", { name: "Personajes de la mesa" }),
  ).toBeVisible();

  // A GIF from GIPHY, faked here: found, put on the board, moved, and shown on the screen.
  const video = await gm.evaluate(recordVideo);
  const asked: string[] = [];
  const gif = {
    id: "abc123",
    title: "Hoguera",
    images: {
      fixed_width: { url: "https://media.giphy.com/abc123/200w.gif" },
      original: {
        mp4: `data:video/webm;base64,${video}`,
        width: "160",
        height: "90",
      },
    },
  };
  for (const page of [gm, tv]) {
    await page.route("https://api.giphy.com/**", (route) => {
      asked.push(route.request().url());
      return route.fulfill({
        json: { data: [gif] },
        headers: { "access-control-allow-origin": "*" },
      });
    });
  }
  await railTool(gm, "Dibujar").click();
  await gm.getByRole("button", { name: "GIF", exact: true }).click();
  await gm.getByRole("searchbox", { name: "Buscar en GIPHY" }).fill("fuego");
  await gm.getByRole("button", { name: "Buscar", exact: true }).click();
  await gm
    .getByRole("button", { name: "Poner en el tablero: Hoguera" })
    .click();
  await expect.poll(() => sentOfType("drawing.add").length).toBe(1);
  const placed = sentOfType("drawing.add")[0]!.data as Record<string, unknown>;
  expect(placed).toMatchObject({ kind: "gif", gifId: "abc123" });
  expect(JSON.stringify(placed)).not.toContain("giphy.com");
  const onTable = tv.getByRole("img", { name: "Powered By GIPHY" });
  await expect(onTable).toBeVisible();
  await expect
    .poll(() => asked.filter((url) => url.includes("ids=abc123")).length)
    .toBeGreaterThan(0);

  // Dragged with the select tool, the same GIF goes somewhere else.
  await canvas.scrollIntoViewIfNeeded();
  const onBoard = (await canvas.boundingBox())!;
  const onStage = await stageView(gm, '[data-testid="board-stage"]');
  const centre = {
    x:
      onBoard.x +
      (Number(placed.x) + Number(placed.width) / 2) * onStage.scale +
      onStage.x,
    y:
      onBoard.y +
      (Number(placed.y) + Number(placed.height) / 2) * onStage.scale +
      onStage.y,
  };
  await gm.mouse.move(centre.x, centre.y);
  await gm.mouse.down();
  await gm.mouse.move(centre.x + 250, centre.y + 150, { steps: 5 });
  await gm.mouse.up();
  await expect.poll(() => sentOfType("drawing.update").length).toBe(1);
  const moved = sentOfType("drawing.update")[0]!.data as typeof placed;
  expect(Number(moved.x)).toBeGreaterThan(Number(placed.x));
  await gm.getByRole("button", { name: "Más grande" }).click();
  await expect.poll(() => sentOfType("drawing.update").length).toBe(2);
  expect(received.filter((m) => m.type === "board.rejected")).toHaveLength(0);
  await master.close();
  await screen.close();
});
