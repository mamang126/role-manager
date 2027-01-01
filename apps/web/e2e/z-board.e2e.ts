import { expectNoOverflow, tool } from "./board-helpers";
import {
  expect,
  test,
  type Browser,
  type Page,
  type WebSocketRoute,
} from "@playwright/test";

// Runs after rooms.e2e.ts, like the other late files. The server has no way
// to create scenes yet (F4-7), so the socket is played by the test with `routeWebSocket`:
// the web gets real, valid messages and the canvas, the reducer and the reconnection are real.
const viewport = { width: 1280, height: 800 };
test.use({ viewport });

const ROOM = "e2e-room";
const SCENE = "e2e-scene";
const TOKENS = 40;
const STROKES = 200;

/**
 * A page that believes it is signed in: only `/api/me` is played. The server limits sign-in
 * attempts per address and the rest of the suite already uses them, so this file signs nobody in.
 */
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

/** The same layout as the F0-8 lab: 8 columns of tokens over a 4000 x 3000 area. */
function snapshot(audience: "gm" | "display", seq = 0) {
  const tokens = Array.from({ length: TOKENS }, (_, i) => ({
    id: `t${i}`,
    x: 400 + (i % 8) * 450,
    y: 400 + Math.floor(i / 8) * 500,
    width: 120,
    height: 120,
    name: `Ficha ${i + 1}`,
    color: "#c2410c",
    assetId: null,
    ...(audience === "gm" ? { hidden: false, characterId: null } : {}),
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
    ...(audience === "gm" ? { hidden: false } : {}),
  }));
  return {
    type: "scene.snapshot",
    roomId: ROOM,
    sceneId: SCENE,
    seq,
    scene: {
      ...(audience === "gm" ? { name: "Prueba", revision: 1 } : {}),
      mapAssetId: null,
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

interface Played {
  /** Every message the web sent. */
  received: Record<string, unknown>[];
  sockets: WebSocketRoute[];
}

async function playServer(
  page: Page,
  audience: "gm" | "display",
): Promise<Played> {
  const played: Played = { received: [], sockets: [] };
  await page.routeWebSocket(
    audience === "gm" ? /\/ws$/ : /\/ws\/display$/,
    (ws) => {
      played.sockets.push(ws);
      if (audience === "display") ws.send(JSON.stringify(snapshot("display")));
      ws.onMessage((raw) => {
        const message = JSON.parse(String(raw)) as Record<string, unknown>;
        played.received.push(message);
        if (message.type === "room.subscribe") {
          ws.send(JSON.stringify({ type: "room.subscribed", roomId: ROOM }));
          ws.send(JSON.stringify(snapshot("gm")));
        }
      });
    },
  );
  return played;
}

/** Frame times (ms) between animation frames while `during` runs. */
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

test("el máster ve la escena, y se mantiene fluida con 40 fichas y 200 trazos", async ({
  browser,
}, testInfo) => {
  const page = await signedIn(browser);
  const played = await playServer(page, "gm");
  await page.goto(`/rooms/${ROOM}/board`);

  await expect(page.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
  );
  await expect(page.getByTestId("board-canvas")).toHaveAttribute(
    "aria-label",
    `Tablero de juego: ${TOKENS} fichas y ${STROKES} dibujos.`,
  );
  expect(played.received[0]).toEqual({ type: "room.subscribe", roomId: ROOM });
  await expect(page.locator("canvas").first()).toBeVisible();

  const canvas = page.getByTestId("board-canvas");
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);

  // 1. A token dragged by someone else: 60 positions a second for 3 s (more than the
  //    server relays, which is 20 a second) while the web draws them.
  const socket = played.sockets[0]!;
  const dragging = await measureFrames(page, async () => {
    for (let i = 0; i < 180; i += 1) {
      socket.send(
        JSON.stringify({
          type: "token.dragged",
          roomId: ROOM,
          sceneId: SCENE,
          tokenId: "t0",
          x: 400 + i * 4,
          y: 400 + Math.sin(i / 10) * 200,
        }),
      );
      await page.waitForTimeout(16);
    }
  });

  // 2. The view: wheel zoom and a pan with the middle button, at full load.
  const viewing = await measureFrames(page, async () => {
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

  const report = { tokens: TOKENS, strokes: STROKES, dragging, viewing };
  console.log(`[F4-6 frames] ${JSON.stringify(report)}`);
  testInfo.annotations.push({
    type: "frames",
    description: JSON.stringify(report),
  });
  // Headless Chrome on a PC is not a tablet: this only catches a collapse, not a tablet's fps.
  expect(dragging.fps).toBeGreaterThan(30);
  expect(viewing.fps).toBeGreaterThan(30);
  await page.context().close();
});

test("el máster se reconecta y pide la escena entera si falta un número", async ({
  browser,
}) => {
  const page = await signedIn(browser);
  const played = await playServer(page, "gm");
  await page.goto(`/rooms/${ROOM}/board`);
  const status = page.getByRole("status", { name: "Conexión" });
  await expect(status).toHaveText(/Conectado/);

  // A number is missing: the web asks for the whole scene.
  played.received.length = 0;
  played.sockets[0]!.send(
    JSON.stringify({
      type: "token.removed",
      roomId: ROOM,
      sceneId: SCENE,
      seq: 5,
      tokenId: "t0",
    }),
  );
  await expect
    .poll(() => played.received.some((m) => m.type === "board.sync"))
    .toBe(true);

  // The connection drops: it says so, comes back by itself and subscribes again.
  played.sockets[0]!.close({ code: 1011 });
  await expect(status).toHaveText(/Reconectando…/);
  await expect(status).toHaveText(/Conectado/);
  expect(played.sockets).toHaveLength(2);
  // It subscribes again on the new socket (the list was emptied before the cut).
  expect(
    played.received.filter((m) => m.type === "room.subscribe"),
  ).toHaveLength(1);
  await page.context().close();
});

test("la pantalla muestra la escena pública sin controles", async ({
  browser,
}) => {
  const page = await signedIn(browser);
  await playServer(page, "display");
  // The server plays no part here, so the page is told this browser is a paired screen (F4-11).
  await page.route("**/api/displays/current", (route) =>
    route.fulfill({ json: { paired: true } }),
  );
  await page.goto("/display");
  await expect(page.getByTestId("board-canvas")).toHaveAttribute(
    "aria-label",
    `Tablero de juego: ${TOKENS} fichas y ${STROKES} dibujos.`,
  );
  await expect(page.getByRole("button", { name: "Acercar" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Ajustar a la pantalla" }),
  ).toHaveCount(0);
  await page.context().close();
});

test("el tablero del máster ocupa la pantalla y no desborda en móvil, tablet ni escritorio", async ({
  browser,
}) => {
  const page = await signedIn(browser);
  await playServer(page, "gm");
  await page.goto(`/rooms/${ROOM}/board`);
  await expect(page.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
  );

  const sizes = [
    { width: 1280, height: 800, wide: true },
    { width: 1024, height: 768, wide: true },
    { width: 768, height: 1024, wide: false },
    { width: 360, height: 740, wide: false },
  ];
  for (const { width, height, wide } of sizes) {
    await page.setViewportSize({ width, height });
    await expect(page.getByTestId("board-canvas")).toBeVisible();
    await expectNoOverflow(page);

    // The site header is gone, and the map takes what is left under the bar of the board.
    await expect(
      page.getByRole("navigation", { name: "Principal" }),
    ).toHaveCount(0);
    const canvas = (await page.getByTestId("board-canvas").boundingBox())!;
    const bar = (await page.locator("header").boundingBox())!;
    expect(canvas.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
    if (wide) expect(canvas.height).toBeGreaterThan(height - 140);
    else expect(canvas.height).toBeGreaterThan(height * 0.4);

    // Every tool is a 44 px target, with a word beside its icon.
    for (const name of ["Mover", "Fichas", "Dibujar"]) {
      const box = (await tool(page, name).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }

    // The trays and the panel stay inside the screen too.
    await tool(page, "Fichas").click();
    await expect(
      page.getByRole("heading", { name: "Fichas", exact: true }),
    ).toBeVisible();
    await expectNoOverflow(page);
    await tool(page, "Dibujar").click();
    await expect(
      page.getByRole("group", { name: "Herramienta", exact: true }),
    ).toBeVisible();
    await expectNoOverflow(page);
    if (!wide) {
      await page.getByRole("button", { name: "Panel", exact: true }).click();
      await expect(page.getByRole("tab", { name: "Mesa" })).toBeVisible();
      await expectNoOverflow(page);
      const sheet = (await page
        .getByRole("complementary", { name: "Panel del tablero" })
        .boundingBox())!;
      expect(sheet.x).toBeGreaterThanOrEqual(0);
      expect(sheet.x + sheet.width).toBeLessThanOrEqual(width);
    }
    await tool(page, "Mover").click();
  }
  await page.context().close();
});
