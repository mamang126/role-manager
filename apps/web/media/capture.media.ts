// Plays a made-up game on a fresh server (a game master, three players and the TV) and
// takes the pictures of the README from it. Run it again when the interface changes.
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  expectPreparing,
  mapToStage,
  openSceneForm,
  showOnTv,
  tool,
} from "../e2e/board-helpers";
import { compose, gif, save, url } from "./compose";

const PASSWORD = "correct-horse-battery";
const ROOM = "La cripta olvidada";
const PHONE = { width: 390, height: 780 };
const DESKTOP = { width: 1440, height: 900 };
const TV = { width: 1280, height: 720 };
let address = 10;

async function device(
  browser: Browser,
  viewport: { width: number; height: number },
  scale = 2,
) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: scale,
    // Each device has its own address, so none of them meets the sign-in limit.
    extraHTTPHeaders: { "x-forwarded-for": `10.9.0.${address++}` },
  });
  const page = await context.newPage();
  // The same maps on every run.
  await page.addInitScript(() => {
    let seed = 20270101;
    Math.random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  });
  return page;
}

async function register(page: Page, name: string) {
  await page.getByLabel("Nombre").fill(name);
  await page
    .getByLabel("Correo electrónico")
    .fill(`${name.toLowerCase()}@example.com`);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
}

const settle = (page: Page) => page.waitForTimeout(700);

async function closeTokenCard(page: Page) {
  const close = page.getByRole("button", {
    name: "Cerrar las opciones de la ficha",
  });
  if (await close.isVisible()) await close.click();
}

/** Creates a character with the assistant; `frames` collects its steps for a GIF. */
async function createCharacter(
  page: Page,
  klass: string,
  name: string,
  frames?: { image: Buffer; seconds: number }[],
) {
  const shoot = async (seconds: number) => {
    if (!frames) return;
    await settle(page);
    frames.push({ image: await page.screenshot(), seconds });
  };
  await page.goto("/rooms");
  await page.getByRole("link", { name: "Personajes" }).click();
  await page.getByRole("button", { name: "Crear personaje" }).click();
  await expect(
    page.getByRole("heading", { name: "Clase", level: 2 }),
  ).toBeVisible();
  await shoot(1.4);
  await page.getByRole("radio", { name: new RegExp(`^${klass}`) }).check();
  await shoot(1.4);
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(
    page.getByRole("heading", { name: "Trasfondo", level: 2 }),
  ).toBeVisible();
  await shoot(1.4);
  // Filling the rest is offered on the first step only.
  await page.getByRole("button", { name: /^Clase/ }).click();
  await page
    .getByRole("button", { name: "Rellenar con lo recomendado" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Detalles", level: 2 }),
  ).toBeVisible();
  await page.getByLabel("Nombre del personaje").fill(name);
  await shoot(1.4);
  await page.getByRole("button", { name: "Terminar personaje" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await shoot(2.5);
  await page.getByRole("tab", { name: "Más" }).click();
  await page.getByLabel("Sala en la que juega").selectOption({ label: ROOM });
  await page.getByRole("tab", { name: "Combate" }).click();
  await settle(page);
}

test("capturas del README", async ({ browser }) => {
  // The game master creates the room; three players join by invitation.
  const gm = await device(browser, DESKTOP, 1);
  await gm.goto("/register");
  await register(gm, "Marta");
  await expect(gm.getByRole("heading", { name: "Mis salas" })).toBeVisible();
  await gm.getByRole("link", { name: "Nueva sala" }).click();
  await gm.getByLabel("Nombre de la sala").fill(ROOM);
  await gm.getByRole("button", { name: "Crear" }).click();
  await expect(gm.getByRole("heading", { name: ROOM })).toBeVisible();
  const roomUrl = gm.url().split("?")[0]!;
  await gm.goto(`${roomUrl}?tab=preparar`);
  await gm.getByRole("button", { name: "Crear enlace de invitación" }).click();
  const invite = await gm.getByLabel("Enlace de invitación").inputValue();

  const players: Page[] = [];
  const wizard: { image: Buffer; seconds: number }[] = [];
  for (const [player, klass, character] of [
    ["Lucia", "Mago", "Elandra"],
    ["Pablo", "Guerrero", "Bruno"],
    ["Irene", "Clérigo", "Nerys"],
  ] as const) {
    const phone = await device(browser, PHONE);
    await phone.goto(invite);
    await phone
      .locator("#main")
      .getByRole("link", { name: "Crear cuenta" })
      .click();
    await register(phone, player);
    await expect(phone.getByRole("heading", { name: ROOM })).toBeVisible();
    await createCharacter(
      phone,
      klass,
      character,
      players.length === 0 ? wizard : undefined,
    );
    players.push(phone);
  }
  gif("personaje.gif", 360, wizard);
  const [elandra, bruno] = players as [Page, Page, Page];

  // The TV is paired with the room.
  const tv = await device(browser, TV, 1);
  await tv.goto("/display");
  const code = (await tv.getByLabel("Código de emparejamiento").textContent())!;
  await gm.goto(`/pair?code=${code}`);
  await gm.getByLabel("Sala").selectOption({ label: ROOM });
  await gm.getByLabel("Nombre de la pantalla").fill("La tele del salón");
  await gm.getByRole("button", { name: "Confirmar emparejamiento" }).click();
  await expect(gm.getByText(/Pantalla emparejada/)).toBeVisible();
  const added: { x: number; y: number; width: number; height: number }[] = [];
  gm.on("websocket", (socket) =>
    socket.on("framesent", ({ payload }) => {
      const message = JSON.parse(String(payload)) as (typeof added)[number] & {
        type: string;
      };
      if (message.type === "token.add") added.push(message);
    }),
  );
  await gm.goto(`${roomUrl}/board`);
  await expect(gm.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
  );

  // The map generators: a few maps of each kind for their GIF, and a scene of each.
  const generators: { image: Buffer; seconds: number }[] = [];
  const sample = async (testId: string, label: string) => {
    await settle(gm);
    const map = await gm.getByTestId(testId).screenshot();
    const picture = await compose(
      browser,
      900,
      640,
      `<div style="position:absolute;inset:20px 20px 64px;display:flex;align-items:center;justify-content:center">
         <img src="${url(map)}" style="width:auto;max-width:100%;max-height:100%;border-radius:8px">
       </div><div class="label brass" style="left:0;right:0;bottom:18px;font-size:28px">${label}</div>`,
    );
    generators.push({ image: picture, seconds: 1.3 });
  };
  const generate = async (
    scene: string,
    kind: string,
    dialogName: string,
    testId: string,
    label: string,
    another: string,
    use: string,
    options?: () => Promise<unknown>,
  ) => {
    await openSceneForm(gm);
    await gm.getByLabel("Nombre de la escena nueva").fill(scene);
    await gm.getByRole("button", { name: "Generar mapa" }).click();
    await gm.getByRole("button", { name: kind, exact: true }).click();
    const dialog = gm.getByRole("dialog", { name: dialogName });
    await expect(dialog.getByTestId(testId)).toBeVisible();
    await options?.();
    await sample(testId, label);
    await dialog.getByRole("button", { name: another }).click();
    await sample(testId, label);
    await dialog.getByRole("button", { name: use }).click();
    await expect(dialog).toBeHidden();
    await expectPreparing(gm, scene);
  };

  await generate(
    "Las Tierras del Alba",
    "Reino",
    "Generar un mapa de reino",
    "mapgen-preview",
    "Reinos",
    "Otro mapa",
    "Usar este mapa",
  );
  await generate(
    "Vallehondo",
    "Pueblo o ciudad",
    "Generar un pueblo o ciudad",
    "towngen-preview",
    "Pueblos y ciudades",
    "Otro pueblo",
    "Usar este mapa",
    async () => {
      const dialog = gm.getByRole("dialog", {
        name: "Generar un pueblo o ciudad",
      });
      await dialog
        .getByRole("combobox", { name: "Tamaño" })
        .selectOption("city");
      await dialog.getByText("Aspecto").click();
      await dialog.getByLabel("Estilo").selectOption("colour");
    },
  );
  await generate(
    "La cripta",
    "Mazmorra",
    "Generar una mazmorra",
    "dungeongen-preview",
    "Mazmorras",
    "Otra mazmorra",
    "Usar esta mazmorra",
  );
  gif("generadores.gif", 720, generators);

  // The dungeon goes on the TV and the party stands at its door.
  await showOnTv(gm);
  await expect(tv.getByTestId("board-stage")).toBeVisible({ timeout: 20_000 });
  const start = tv.getByRole("button", { name: "Empezar" });
  if (await start.count()) await start.click();
  await tool(gm, "Fichas").click();
  for (const name of ["Elandra", "Bruno", "Nerys"]) {
    await gm.getByRole("button", { name: `Añadir a ${name}` }).click();
    await settle(gm);
  }
  // Their colours follow random ids: fixed here so the three are told apart.
  for (const [name, colour] of [
    ["Elandra", "Morado"],
    ["Bruno", "Azul"],
    ["Nerys", "Rojo"],
  ] as const) {
    await gm
      .getByRole("list", { name: "Fichas de la escena" })
      .getByRole("button", { name })
      .click();
    const card = gm.getByRole("dialog", {
      name: `Opciones de la ficha «${name}»`,
    });
    await card.getByRole("button", { name: /^Color de la ficha/ }).click();
    await card.getByRole("button", { name: colour }).click();
    await settle(gm);
    await closeTokenCard(gm);
  }
  await tool(gm, "Mover").click();
  // Tokens are added in the middle of the view, which here is rock: they are dragged to the
  // rooms the party goes through. Places are map coordinates (cells of 50), fixed by the seed.
  const party = added.map(
    (token) =>
      [token.x + token.width / 2, token.y + token.height / 2] as [
        number,
        number,
      ],
  );
  expect(party).toHaveLength(3);
  const onPage = async ([x, y]: [number, number]) => {
    const box = (await gm.getByTestId("board-stage").boundingBox())!;
    const at = await mapToStage(gm, { x, y });
    return [box.x + at.x, box.y + at.y] as const;
  };
  /** Moves the three around the cell centred on (x, y). */
  const walk = async (x: number, y: number) => {
    const to: [number, number][] = [
      [x - 50, y],
      [x + 50, y],
      [x, y + 50],
    ];
    for (const [index, from] of party.entries()) {
      await gm.mouse.move(...(await onPage(from)));
      await gm.mouse.down();
      await gm.mouse.move(...(await onPage(to[index]!)), { steps: 6 });
      await gm.mouse.up();
      // A moved token is left chosen, with its card and tray in the way of the next one.
      await closeTokenCard(gm);
      await tool(gm, "Mover").click();
      await gm.waitForTimeout(500);
      party[index] = to[index]!;
    }
  };
  await walk(1025, 1425);

  // The fog lifts room by room, on the game master's board and on the TV.
  const fog: { image: Buffer; seconds: number }[] = [];
  const both = async (seconds: number) => {
    await gm.waitForTimeout(1500);
    const master = await gm.getByTestId("board-stage").screenshot();
    const table = await tv.screenshot();
    fog.push({
      seconds,
      image: await compose(
        browser,
        1200,
        470,
        `<div class="label" style="left:20px;width:570px;top:14px">Lo que ve el máster</div>
         <div class="label brass" style="left:610px;width:570px;top:14px">Lo que ve la mesa</div>
         <div style="position:absolute;left:20px;top:56px;width:570px;height:394px;overflow:hidden;border-radius:8px;background:#0b1210"><img src="${url(master)}" style="height:100%;object-fit:cover"></div>
         <div style="position:absolute;left:610px;top:56px;width:570px;height:394px;overflow:hidden;border-radius:8px;background:#0b1210"><img src="${url(table)}" style="height:100%;object-fit:contain"></div>`,
      ),
    });
  };
  await both(1.6);
  const area = gm.getByTestId("dungeon-area");
  await gm.getByRole("button", { name: /^Sala 1: / }).click();
  const door = area.getByRole("button", { name: /^Abrir: / }).first();
  if (await door.count()) {
    await door.click();
    await both(1.1);
  }
  const ways: [number, number][] = [
    [1675, 1425],
    [1975, 1425],
  ];
  for (let step = 0; step < 5; step++) {
    const hidden = gm.getByRole("button", { name: /^Sala \d+: .* Oculta$/ });
    if (!(await hidden.count())) break;
    await hidden.first().click();
    await area.getByRole("button", { name: "Descubrir" }).click();
    await both(1.1);
    const next = ways.shift();
    if (next) {
      await walk(...next);
      await both(1.1);
    }
  }
  fog.at(-1)!.seconds = 2.5;
  gif("niebla.gif", 900, fog);

  // A roll from a phone, which the TV announces.
  const dice = await device(browser, { width: 390, height: 780 });
  await dice.context().addCookies(await bruno.context().cookies());
  await dice.goto(bruno.url());
  await dice.getByRole("tab", { name: "Habilidades" }).click();
  await dice.getByRole("button", { name: "Tirar Atletismo" }).click();
  const dialog = dice.getByRole("dialog", { name: "Tirar Atletismo" });
  const frames: { image: Buffer; seconds: number }[] = [];
  frames.push({ image: await dice.screenshot(), seconds: 1 });
  await dialog.getByRole("button", { name: "Lanzar" }).click();
  const begin = Date.now();
  let last = begin;
  while (Date.now() - begin < 4000) {
    const image = await dice.screenshot();
    const now = Date.now();
    frames.push({ image, seconds: (now - last) / 1000 });
    last = now;
  }
  await expect(dialog.getByRole("status")).toContainText("(d20)");
  await expect(dice.getByTestId("stage-3d")).toBeVisible();
  await settle(dice);
  const rolled = await dice.screenshot();
  frames.push({ image: rolled, seconds: 2.5 });
  gif("dados.gif", 360, frames);

  // The still pictures: the TV with a roll on it and two phones.
  await settle(tv);
  const table = await tv.screenshot();
  const sheet = await elandra.screenshot();
  const devices = (scale: number, left: number, top: number) => `
    <div style="position:absolute;left:${left}px;top:${top}px;transform:scale(${scale});transform-origin:top left;width:1260px;height:480px">
      <div class="tv" style="left:250px;top:0;width:760px"><img src="${url(table)}"></div>
      <div class="foot" style="left:520px;top:450px;width:220px"></div>
      <div class="phone" style="left:0;top:20px;width:222px"><img src="${url(sheet)}"></div>
      <div class="phone" style="right:0;top:20px;width:222px"><img src="${url(rolled)}"></div>
    </div>`;
  save("portada.png", await compose(browser, 1320, 540, devices(1, 30, 35)));
  save(
    "social.png",
    await compose(
      browser,
      1280,
      640,
      `<div style="position:absolute;left:0;right:0;top:36px;text-align:center">
         <div style="font:700 76px/1 Georgia,serif">Tapete</div>
         <div class="brass" style="font-size:34px;margin-top:12px">Tu mesa de rol, en la tele</div>
       </div>${devices(0.9, 73, 176)}`,
    ),
  );
});
