import { expect, test, type Page } from "@playwright/test";

// Runs after z-map.e2e.ts and signs in with the account rooms.e2e.ts created (one sign-in for
// the game master). Pablo, the player of that room, signs in once more from another address,
// only to look at what the table is sent. Real server, real socket.
const PASSWORD = "correct-horse-battery";
const viewport = { width: 1280, height: 900 };
test.use({ viewport, extraHTTPHeaders: { "x-forwarded-for": "10.20.30.41" } });

/** Distance to the nearest grid line to the left or above (cells are 70 wide). */
const offGrid = (value: unknown) => Math.abs((value as number) % 70);

type Message = Record<string, unknown>;
type Token = {
  id: string;
  x: number;
  y: number;
  name: string;
  hidden?: boolean;
};

/** What the table is sent when it joins: the first board message a player's socket gets. */
async function tableSnapshot(page: Page, roomId: string): Promise<string> {
  return page.evaluate(
    (room) =>
      new Promise<string>((resolve, reject) => {
        const ws = new WebSocket(`ws://${location.host}/ws`);
        const timer = setTimeout(() => reject(new Error("no snapshot")), 8000);
        ws.onopen = () =>
          ws.send(JSON.stringify({ type: "room.subscribe", roomId: room }));
        ws.onmessage = (event) => {
          const text = String(event.data);
          const message = JSON.parse(text) as { type: string };
          if (
            message.type === "scene.snapshot" ||
            message.type === "board.empty"
          ) {
            clearTimeout(timer);
            ws.close();
            resolve(text);
          }
        };
      }),
    roomId,
  );
}

test("el máster añade una ficha, la mueve con flechas y con el ratón, la oculta, la borra y lo deshace", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": "10.20.30.41" },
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

  // A scene that is on the table, so that what the player gets can be checked.
  await page.getByLabel("Nombre de la escena nueva").fill("Salón");
  await page.getByRole("button", { name: "Nueva escena" }).click();
  await page.getByRole("tab", { name: "Mapa" }).click();
  await expect(
    page.getByRole("heading", { name: "Mapa y cuadrícula" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Escenas" }).click();
  await page.getByRole("button", { name: "Mostrar en pantalla" }).click();
  await expect(page.getByText("En pantalla").first()).toBeVisible();

  // Pablo, the player, watches the table.
  const pabloContext = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": "10.20.30.42" },
  });
  const pablo = await pabloContext.newPage();
  await pablo.goto("/login");
  await pablo.getByLabel("Correo electrónico").fill("pablo@example.com");
  await pablo.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await pablo.getByRole("button", { name: "Entrar" }).click();
  await expect(pablo.getByRole("heading", { name: "Mis salas" })).toBeVisible();

  // Add a plain token: it appears at once in the middle of what is seen, on the grid.
  await page.getByRole("tab", { name: "Fichas" }).click();
  await page.getByLabel("Nombre de la ficha").fill("Goblin");
  await page.getByRole("button", { name: "Añadir ficha" }).click();
  const list = page.getByRole("list", { name: "Fichas de la escena" });
  const goblin = list.getByRole("button", { name: "Goblin" });
  await expect(goblin).toBeVisible();
  await expect
    .poll(() => ofType(received, "board.accepted").length)
    .toBeGreaterThan(1);
  const added = ofType(sent, "token.add").at(-1)!;
  expect(added).toMatchObject({
    name: "Goblin",
    width: 70,
    height: 70,
    hidden: false,
  });
  expect(offGrid(added.x)).toBe(0);
  expect(offGrid(added.y)).toBe(0);
  expect(ofType(received, "board.rejected")).toHaveLength(0);
  expect(await tableSnapshot(pablo, roomId)).toContain("Goblin");

  // Ready-made names: one tap each, numbered and not on top of one another.
  const orc = page.getByRole("button", { name: "Añadir Orco" });
  await orc.click();
  await orc.click();
  await expect(list.getByRole("button", { name: "Orco 2" })).toBeVisible();
  await expect.poll(() => ofType(sent, "token.add").length).toBe(3);
  const [first, second] = ofType(sent, "token.add").slice(-2);
  expect([second!.x, second!.y]).not.toEqual([first!.x, first!.y]);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(list.getByRole("button", { name: /^Orco/ })).toHaveCount(0);

  const moves = () => ofType(sent, "token.move");
  // Mouse: press on the middle of the canvas (the new token covers it) and drag to the right.
  const canvas = page.getByTestId("board-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const movesBeforeMouse = moves().length;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 10; i += 1)
    await page.mouse.move(cx + i * 30, cy, { steps: 2 });
  await page.mouse.up();
  await expect.poll(() => moves().length).toBe(movesBeforeMouse + 1);
  const dropped = moves().at(-1)!;
  expect(offGrid(dropped.x)).toBe(0);
  expect(offGrid(dropped.y)).toBe(0);
  expect(dropped.x).not.toBe(added.x);
  expect(ofType(sent, "token.drag").length).toBeGreaterThan(0);
  expect(ofType(received, "board.rejected")).toHaveLength(0);

  // Keys: choose it in the list; three quick arrows make one move.
  // The press on the canvas already chose it; the list button takes the keyboard focus.
  await expect(goblin).toHaveAttribute("aria-pressed", "true");
  await goblin.focus();
  const afterMouse = dropped;
  const before = moves().length;
  const dragsBefore = ofType(sent, "token.drag").length;
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => moves().length).toBe(before + 1);
  const keyed = moves().at(-1)!;
  expect(keyed).toMatchObject({
    x: (afterMouse.x as number) + 140,
    y: (afterMouse.y as number) + 70,
  });
  // Keys send a move, never a drag.
  expect(ofType(sent, "token.drag")).toHaveLength(dragsBefore);
  await expect
    .poll(() => ofType(received, "board.accepted").length)
    .toBeGreaterThan(2);

  // The server kept it snapped: reload and read the stored scene.
  await page.reload();
  await expect(page.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
  );
  await page.getByRole("button", { name: /^Preparar «Salón»/ }).click();
  await page.getByRole("tab", { name: "Fichas" }).click();
  await expect(
    page
      .getByRole("list", { name: "Fichas de la escena" })
      .getByRole("button", { name: "Goblin" }),
  ).toBeVisible();
  const stored = (
    received.findLast(
      (m) =>
        m.type === "scene.snapshot" &&
        (m.scene as { name?: string }).name === "Salón",
    )!.scene as { tokens: Token[] }
  ).tokens;
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ x: keyed.x, y: keyed.y });

  // Hide it: the player's table has nothing of it.
  const goblin2 = page
    .getByRole("list", { name: "Fichas de la escena" })
    .getByRole("button", { name: "Goblin" });
  await goblin2.click();
  await page.getByRole("button", { name: "Ocultar a la mesa" }).click();
  await expect(
    page.getByRole("button", { name: "Goblin (oculta a la mesa)" }),
  ).toBeVisible();
  await expect(
    page.getByText("Oculta: los jugadores y la pantalla no la ven"),
  ).toBeVisible();
  const secret = await tableSnapshot(pablo, roomId);
  expect(secret).not.toContain("Goblin");
  expect(secret).not.toContain('"hidden"');
  expect(ofType(received, "board.rejected")).toHaveLength(0);

  // Delete it with an in-line confirmation; cancelling first changes nothing.
  await page.getByRole("button", { name: "Borrar ficha" }).click();
  await expect(page.getByText("¿Borrar «Goblin»?")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByText("¿Borrar «Goblin»?")).toHaveCount(0);
  await page.getByRole("button", { name: "Borrar ficha" }).click();
  await page.getByRole("button", { name: "Sí, borrar" }).click();
  await expect(
    page.getByText("Esta escena todavía no tiene fichas."),
  ).toBeVisible();

  // Undo the deletion: the token is back, still hidden, under a new id.
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Goblin (oculta a la mesa)" }),
  ).toBeVisible();
  // Undo again with Ctrl+Z: it is shown again, and the player gets it.
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+Z");
  await expect(
    page.getByRole("button", { name: "Goblin", exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () => tableSnapshot(pablo, roomId))
    .toContain("Goblin");
  expect(ofType(received, "board.rejected")).toHaveLength(0);
  const finalIds = ofType(sent, "token.remove").map((m) => m.tokenId);
  // The one deleted by hand, and the two quick ones that were undone.
  expect(finalIds).toHaveLength(3);

  await pabloContext.close();
  await context.close();
});
