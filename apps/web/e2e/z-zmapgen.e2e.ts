import {
  expectPreparing,
  openMapDetails,
  openSceneForm,
  openSceneMenu,
  prepareScene,
  showOnTv,
  tool as railTool,
} from "./board-helpers";
import { expect, test, type Page } from "@playwright/test";

// Runs last: it adds a scene to the room made by rooms.e2e.ts and signs in with its account.
const PASSWORD = "correct-horse-battery";
test.use({
  viewport: { width: 1280, height: 900 },
  extraHTTPHeaders: { "x-forwarded-for": "10.20.30.99" },
});

async function openBoard(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("marta@example.com");
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("link", { name: "La cripta olvidada" }).click();
  await page.waitForURL(/\/rooms\//);
  await page.goto(`${page.url().replace(/\/$/, "")}/board`);
  await expect(page.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
  );
}

test("el máster genera un mapa de reino y crea una escena con él", async ({
  page,
}) => {
  await openBoard(page);

  await openSceneForm(page);
  await page.getByLabel("Nombre de la escena nueva").fill("El reino");
  await page.getByRole("button", { name: "Generar mapa" }).click();
  await page.getByRole("button", { name: "Reino", exact: true }).click();
  const dialog = page.getByRole("dialog", {
    name: "Generar un mapa de reino",
  });
  const preview = dialog.getByTestId("mapgen-preview");
  await expect(preview).toHaveAttribute("data-ready", "true");
  const drawn = () =>
    preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  const before = await drawn();
  // The name typed for the scene is already the kingdom's.
  await expect(dialog.getByLabel("Nombre del reino")).toHaveValue("El reino");
  await dialog.getByLabel("Terreno").selectOption("coast");
  await dialog.getByLabel("Pueblos").fill("10");
  await dialog.getByLabel("Estilo").selectOption("atlas");
  await expect(preview).toHaveAttribute("data-ready", "true");
  expect(await drawn()).not.toBe(before);

  await dialog.getByRole("button", { name: "Usar este mapa" }).click();
  await expect(dialog).toBeHidden();
  await expectPreparing(page, "El reino");
  const stage = page.getByTestId("board-stage");
  await expect(stage).toHaveAttribute("data-grid", "75,0,0");
  await expect(stage).not.toHaveAttribute("data-map", "none");

  // A kingdom starts with no grid; the game master can bring it back and hide it again.
  await expect(stage).toHaveAttribute("data-grid-visible", "false");
  await openMapDetails(page);
  const grid = page.getByRole("checkbox", { name: "Mostrar la cuadrícula" });
  await expect(grid).not.toBeChecked();
  // The box follows the server: it changes when the answer arrives.
  await grid.click();
  await expect(grid).toBeChecked();
  await expect(stage).toHaveAttribute("data-grid-visible", "true");
  await grid.click();
  await expect(grid).not.toBeChecked();
  await expect(stage).toHaveAttribute("data-grid-visible", "false");
});

test("desde un lugar del reino se genera su ciudad o su mazmorra, y se vuelve", async ({
  page,
}) => {
  await openBoard(page);
  await prepareScene(page, "El reino");
  const stage = page.getByTestId("board-stage");
  await expect(stage).toHaveAttribute("data-map", "loaded");
  await expect(stage).toHaveAttribute("data-places", /\d+,\d+/);

  // A tap on a marker opens its place: the first one is the capital.
  await stage.scrollIntoViewIfNeeded();
  const [x, y] = (await stage.getAttribute("data-places"))!
    .split(";")[0]!
    .split(",")
    .map(Number) as [number, number];
  const [scale, left, top] = (await stage.evaluate(
    (host) =>
      host.querySelector<HTMLElement>(".konvajs-content")!.parentElement!
        .dataset.view!,
  ))!
    .split(",")
    .map(Number) as [number, number, number];
  await stage.click({
    position: { x: left + x * scale, y: top + y * scale },
  });
  const detail = page.getByTestId("place-detail");
  await expect(detail).toContainText("Capital");
  const capital = (await detail.getByRole("heading").textContent())!;

  await detail.getByRole("button", { name: "Generar esta ciudad" }).click();
  const town = page.getByRole("dialog", { name: "Generar un pueblo o ciudad" });
  await expect(town.getByLabel("Nombre de la población")).toHaveValue(capital);
  await expect(town.getByRole("combobox", { name: "Tamaño" })).toHaveValue(
    "city",
  );
  await expect(town.getByLabel("Castillo")).toBeChecked();
  const where = (await detail.textContent())!;
  await expect(town.getByLabel("Costa")).toBeChecked({
    checked: where.includes("en la costa"),
  });
  await expect(town.getByLabel("Río")).toBeChecked({
    checked: where.includes("junto a un río"),
  });
  await town.getByRole("button", { name: "Usar este mapa" }).click();
  await expect(town).toBeHidden();
  await expectPreparing(page, capital);

  // Back to the kingdom, where the place now leads to its map.
  await page.getByRole("button", { name: "Volver a «El reino»" }).click();
  await page.getByRole("tab", { name: "Lugares" }).click();
  const places = page.getByRole("list", { name: "Lugares" });
  await places.getByRole("button", { name: new RegExp(capital) }).click();
  await expect(
    detail.getByRole("button", { name: `Ir a «${capital}»` }),
  ).toBeVisible();
  // The card names the place, says what it is and is next to its marker, inside the map.
  await expect(detail).toHaveAccessibleName(`Lugar: ${capital}`);
  const cardBox = (await detail.boundingBox())!;
  const mapBox = (await stage.boundingBox())!;
  expect(cardBox.x).toBeGreaterThanOrEqual(mapBox.x);
  expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(
    mapBox.x + mapBox.width,
  );
  // «Entrar»: the button goes to the map of the place, and back.
  await detail.getByRole("button", { name: `Ir a «${capital}»` }).click();
  await expectPreparing(page, capital);
  await page.getByRole("button", { name: "Volver a «El reino»" }).click();
  await expectPreparing(page, "El reino");
  await page.getByRole("tab", { name: "Lugares" }).click();
  await places.getByRole("button", { name: new RegExp(capital) }).click();
  await expect(detail).toBeVisible();
  // Escape closes the card.
  await page.keyboard.press("Escape");
  await expect(detail).toHaveCount(0);
  await places.getByRole("button", { name: new RegExp(capital) }).click();
  await expect(detail).toBeVisible();

  // A ruin makes a crypt.
  await places
    .getByRole("button", { name: /Ruinas$/ })
    .first()
    .click();
  const ruins = (await detail.getByRole("heading").textContent())!;
  await detail.getByRole("button", { name: "Generar esta mazmorra" }).click();
  const dungeon = page.getByRole("dialog", { name: "Generar una mazmorra" });
  await expect(dungeon.getByLabel("Nombre de la mazmorra")).toHaveValue(ruins);
  await expect(dungeon.getByLabel("Tipo")).toHaveValue("crypt");
  await dungeon.getByRole("button", { name: "Usar esta mazmorra" }).click();
  await expect(dungeon).toBeHidden();
  await expectPreparing(page, ruins);
  await page.getByRole("button", { name: "Volver a «El reino»" }).click();

  // The list of scenes is a tree, and a map can be made inside any of them.
  await openSceneMenu(page);
  const inside = page.getByRole("list", { name: "Dentro de «El reino»" });
  await expect(inside.getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: `Preparar «${capital}»` }).click();
  await openSceneMenu(page);
  await page.getByRole("button", { name: "Generar un mapa dentro" }).click();
  await page.getByRole("button", { name: "Mazmorra", exact: true }).click();
  await dungeon
    .getByLabel("Nombre de la mazmorra")
    .fill("La cripta del templo");
  await dungeon.getByRole("button", { name: "Usar esta mazmorra" }).click();
  await openSceneMenu(page);
  await expect(
    page
      .getByRole("list", { name: `Dentro de «${capital}»` })
      .getByRole("button", { name: "Preparar «La cripta del templo»" }),
  ).toHaveAttribute("aria-current", "true");
  await expect(
    page.getByRole("button", { name: `Volver a «${capital}»` }),
  ).toBeVisible();
});

test("en un reino, un botón pone o quita una sola ficha para todo el grupo, y se deshace", async ({
  page,
}) => {
  const sent: Record<string, unknown>[] = [];
  page.on("websocket", (ws) =>
    ws.on("framesent", ({ payload }) =>
      sent.push(JSON.parse(String(payload)) as Record<string, unknown>),
    ),
  );
  const count = (type: string) => sent.filter((m) => m.type === type).length;
  await openBoard(page);
  await prepareScene(page, "El reino");
  await expect(page.getByTestId("board-stage")).toHaveAttribute(
    "data-map",
    "loaded",
  );
  await railTool(page, "Fichas").click();
  const list = page.getByRole("list", { name: "Fichas de la escena" });

  // A double press makes one token, not two.
  await page
    .getByRole("button", { name: "Poner al grupo en el mapa" })
    .dblclick();
  await expect(list.getByRole("button", { name: "El grupo" })).toHaveCount(1);
  await expect.poll(() => count("token.add")).toBe(1);
  expect(sent.find((m) => m.type === "token.add")).toMatchObject({
    name: "El grupo",
    characterId: null,
  });
  expect(count("token.remove")).toBe(0);

  // The same button takes it away.
  await page.getByRole("button", { name: "Quitar al grupo del mapa" }).click();
  await expect(list.getByRole("button", { name: "El grupo" })).toHaveCount(0);
  await expect.poll(() => count("token.remove")).toBe(1);

  // Undo puts it back (the undo of a removal is an add).
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(list.getByRole("button", { name: "El grupo" })).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Quitar al grupo del mapa" }),
  ).toBeVisible();

  // Renamed, a token is no longer the group's: the button puts a new one and, when it takes
  // it away, the renamed one stays.
  await list.getByRole("button", { name: "El grupo" }).click();
  const card = page.getByRole("dialog", {
    name: "Opciones de la ficha «El grupo»",
  });
  await card.getByRole("button", { name: "Más opciones de la ficha" }).click();
  await card.getByLabel("Nombre", { exact: true }).fill("La compañía");
  await card.getByLabel("Nombre", { exact: true }).press("Enter");
  await expect(list.getByRole("button", { name: "La compañía" })).toBeVisible();
  await page.getByRole("button", { name: "Poner al grupo en el mapa" }).click();
  await expect(list.getByRole("button", { name: "El grupo" })).toHaveCount(1);
  await page.getByRole("button", { name: "Quitar al grupo del mapa" }).click();
  await expect(list.getByRole("button", { name: "El grupo" })).toHaveCount(0);
  await expect(list.getByRole("button", { name: "La compañía" })).toBeVisible();

  // On a phone the bar works like tabs: one button marked, and each opens and closes its own.
  await page.setViewportSize({ width: 344, height: 882 });
  const bar = page.getByRole("group", { name: "Herramientas del tablero" });
  const sheet = page.getByRole("complementary", { name: "Panel del tablero" });
  const press = async (name: string, marked: string, open: boolean) => {
    await railTool(page, name).click();
    await expect(bar.locator('[aria-pressed="true"]')).toHaveText(marked);
    await expect(sheet).toBeVisible({ visible: open });
  };
  await press("Mover", "Mover", false);
  await press("Lugares", "Lugares", true);
  await press("Lugares", "Mover", false);
  await press("Lugares", "Lugares", true);
  await press("Panel", "Panel", true);
  await expect(page.getByRole("tab", { name: "Mesa" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await press("Panel", "Mover", false);
  await press("Panel", "Panel", true);
  await press("Mover", "Mover", false);
  await press("Fichas", "Fichas", false);
  await press("Fichas", "Mover", false);
  await press("Lugares", "Lugares", true);
  await page.getByRole("button", { name: "Cerrar el panel" }).click();
  await expect(bar.locator('[aria-pressed="true"]')).toHaveText("Mover");
});

test("el máster genera un pueblo, lo retoca y crea una escena con él", async ({
  page,
}) => {
  await openBoard(page);
  await openSceneForm(page);
  await page.getByLabel("Nombre de la escena nueva").fill("El pueblo");
  await page.getByRole("button", { name: "Generar mapa" }).click();
  await page
    .getByRole("button", { name: "Pueblo o ciudad", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Generar un pueblo o ciudad",
  });
  const preview = dialog.getByTestId("towngen-preview");
  await expect(preview).toBeVisible();
  const drawn = () =>
    preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  /** Runs an action and waits for the map to change with it. */
  const redraws = async (action: () => Promise<unknown>) => {
    const before = await drawn();
    await action();
    await expect.poll(async () => (await drawn()) !== before).toBe(true);
  };

  await redraws(() =>
    dialog.getByRole("combobox", { name: "Tamaño" }).selectOption("city"),
  );
  await redraws(() => dialog.getByLabel("Costa").check());
  await dialog.getByText("Aspecto").click();
  await redraws(() => dialog.getByLabel("Estilo").selectOption("colour"));

  await dialog.getByText("Nombres y lugares").click();
  await redraws(() =>
    dialog.getByLabel("Nombre de la población").fill("Villaprueba"),
  );
  // The town already has its places: nothing has to be asked for.
  await expect(dialog.getByLabel("Nombre del lugar 1")).toHaveValue(
    /^Taberna /,
  );
  await redraws(async () => {
    await dialog.getByRole("button", { name: "Marcar un lugar" }).click();
    await preview.click({ position: { x: 200, y: 200 } });
  });
  await expect(dialog.getByLabel("Nombre del lugar 7")).toHaveValue("Lugar");

  await dialog.getByText("Retocar el mapa").click();
  await dialog.getByRole("button", { name: "Deformar arrastrando" }).click();
  await redraws(async () => {
    const box = (await preview.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 30, { steps: 4 });
    await page.mouse.up();
  });
  await redraws(() => dialog.getByRole("button", { name: "Deshacer" }).click());

  await dialog.getByRole("button", { name: "Usar este mapa" }).click();
  await expect(dialog).toBeHidden();
  await expectPreparing(page, "Villaprueba");
  const stage = page.getByTestId("board-stage");
  await expect(stage).toHaveAttribute("data-grid-visible", "false");
  await expect(stage).not.toHaveAttribute("data-map", "none");
});

test("el máster genera una mazmorra y la pantalla solo recibe lo descubierto", async ({
  page: gm,
  browser,
}) => {
  const screen = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    extraHTTPHeaders: { "x-forwarded-for": "10.20.30.98" },
  });
  const tv = await screen.newPage();
  const tvFrames: string[] = [];
  tv.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => tvFrames.push(String(payload))),
  );
  await tv.goto("/display");
  const code = (await tv.getByLabel("Código de emparejamiento").textContent())!;

  await openBoard(gm);
  const boardUrl = gm.url();
  await gm.goto(`/pair?code=${code}`);
  await gm.getByLabel("Sala").selectOption({ label: "La cripta olvidada" });
  await gm.getByLabel("Nombre de la pantalla").fill("Tele de la mazmorra");
  await gm.getByRole("button", { name: "Confirmar emparejamiento" }).click();
  await expect(gm.getByText(/Pantalla emparejada/)).toBeVisible();
  await gm.goto(boardUrl);
  await expect(gm.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
  );

  await openSceneForm(gm);
  await gm.getByLabel("Nombre de la escena nueva").fill("La mazmorra");
  await gm.getByRole("button", { name: "Generar mapa" }).click();
  // Always the same dungeon: in a few random ones the way in has no door to open.
  await gm.evaluate(() => {
    const random = Math.random;
    Object.assign(window, { restoreRandom: () => (Math.random = random) });
    Math.random = () => 0.5;
  });
  await gm.getByRole("button", { name: "Mazmorra", exact: true }).click();
  const dialog = gm.getByRole("dialog", { name: "Generar una mazmorra" });
  const preview = dialog.getByTestId("dungeongen-preview");
  await expect(preview).toBeVisible();
  await gm.evaluate(() =>
    (window as unknown as { restoreRandom(): void }).restoreRandom(),
  );
  const drawn = () =>
    preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  const before = await drawn();
  await dialog.getByLabel("Tipo").selectOption("fortress");
  await dialog.getByLabel("Nombre de la mazmorra").fill("El Fuerte Hundido");
  await expect.poll(async () => (await drawn()) !== before).toBe(true);
  await dialog.getByRole("button", { name: "Usar esta mazmorra" }).click();
  await expect(dialog).toBeHidden();
  await expectPreparing(gm, "El Fuerte Hundido");

  // It starts with its grid and only the way in uncovered.
  const stage = gm.getByTestId("board-stage");
  await expect(stage).toHaveAttribute("data-grid-visible", "true");
  await expect(stage).toHaveAttribute("data-grid", "50,0,0");
  await expect(stage).toHaveAttribute("data-dungeon", /^[1-9]\d*$/);
  const lit = async (where: typeof stage) =>
    Number(await where.getAttribute("data-dungeon"));
  const entrance = await lit(stage);

  await showOnTv(gm);
  const onTv = tv.getByTestId("board-stage");
  await expect(onTv).toHaveAttribute("data-dungeon", String(entrance), {
    timeout: 20_000,
  });

  await expect(gm.getByRole("tab", { name: "Mazmorra" })).toBeVisible();
  const area = gm.getByTestId("dungeon-area");
  await gm.getByRole("button", { name: /^Sala 1: Entrada/ }).click();
  await expect(area).toContainText("Descubierta");
  await area
    .getByRole("button", { name: /^Abrir: Puerta/ })
    .first()
    .click();
  await expect.poll(() => lit(stage)).toBeGreaterThan(entrance);
  await expect.poll(() => lit(onTv)).toBe(await lit(stage));
  const opened = await lit(stage);

  // Another room, uncovered from its list and covered again.
  await gm
    .getByRole("button", { name: /^Sala \d+: .* Oculta$/ })
    .last()
    .click();
  await area.getByRole("button", { name: "Descubrir" }).click();
  await expect.poll(() => lit(stage)).toBeGreaterThan(opened);
  await area.getByRole("button", { name: "Tapar" }).click();
  await expect.poll(() => lit(stage)).toBe(opened);
  await expect.poll(() => lit(onTv)).toBe(opened);

  // The fog is a tool of the map: its tray has the buttons for everything at once.
  await railTool(gm, "Niebla").click();
  await gm.getByRole("button", { name: "Descubrir todo" }).click();
  await expect.poll(() => lit(stage)).toBeGreaterThan(opened);
  await expect.poll(() => lit(onTv)).toBeGreaterThan(opened);
  await tv.getByRole("button", { name: "Empezar" }).click();

  // Covering everything asks first; then a tap on the map uncovers what is under it.
  gm.once("dialog", (confirm) => void confirm.accept());
  await gm.getByRole("button", { name: "Tapar todo" }).click();
  await expect.poll(() => lit(onTv)).toBe(0);
  // The way in is near the middle, five cells above the bottom of a medium dungeon.
  await stage.scrollIntoViewIfNeeded();
  for (let column = 20; column <= 28 && (await lit(stage)) === 0; column += 2) {
    const view = await stage.evaluate(
      (host) =>
        host.querySelector<HTMLElement>(".konvajs-content")!.parentElement!
          .dataset.view!,
    );
    const [scale, x, y] = view.split(",").map(Number) as [
      number,
      number,
      number,
    ];
    await stage.click({
      position: {
        x: x + (column + 0.5) * 50 * scale,
        y: y + 29.5 * 50 * scale,
      },
    });
    await gm.waitForTimeout(300);
  }
  await expect.poll(() => lit(stage)).toBeGreaterThan(0);
  await expect.poll(() => lit(onTv)).toBe(await lit(stage));

  // Nothing the game master alone knows ever travelled to the screen.
  const heard = tvFrames.join("");
  for (const secret of ["El Fuerte Hundido", "Entrada", "note", "secret"]) {
    expect(heard).not.toContain(secret);
  }

  await screen.close();
});
