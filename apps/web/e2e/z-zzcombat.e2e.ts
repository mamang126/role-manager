import { createScene, showOnTv, tool } from "./board-helpers";
import { expect, test, type Browser, type Page } from "@playwright/test";

// A combat (F5-4). Real server, real sockets, three browsers: Marta (the game master) and
// Pablo, both from rooms.e2e.ts, and a screen with no account. It runs last: it leaves a
// character and a screen behind.
const PASSWORD = "correct-horse-battery";
const desktop = { width: 1280, height: 900 };
const phoneSize = { width: 360, height: 740 };

async function open(browser: Browser, address: string, size = desktop) {
  const context = await browser.newContext({
    viewport: size,
    extraHTTPHeaders: { "x-forwarded-for": address },
    reducedMotion: "reduce",
  });
  return context.newPage();
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Mis salas" })).toBeVisible();
  await page.getByRole("link", { name: "La cripta olvidada" }).click();
  await expect(
    page.getByRole("heading", { name: "La cripta olvidada" }),
  ).toBeVisible();
}

async function expectNoSideScroll(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("un combate: el máster añade, cada quien tira su iniciativa, la tele enseña los turnos y el daño se aplica en dos toques", async ({
  browser,
}) => {
  const gm = await open(browser, "10.20.30.60");
  const phone = await open(browser, "10.20.30.61", phoneSize);
  const tv = await open(browser, "10.20.30.62", { width: 1280, height: 720 });

  await signIn(gm, "marta@example.com");
  const roomId = new URL(gm.url()).pathname.split("/").filter(Boolean).at(-1)!;
  await signIn(phone, "pablo@example.com");
  // Pablo brings a ready-made fighter to the room.
  const characterId = await phone.evaluate(async (roomId) => {
    const response = await fetch("/api/characters/pregenerated/fighter", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roomId }),
    });
    return ((await response.json()) as { id: string }).id;
  }, roomId);

  await tv.goto("/display");
  const code = (await tv.getByLabel("Código de emparejamiento").textContent())!;
  await gm.goto(`/pair?code=${code}`);
  await gm.getByLabel("Sala").selectOption({ label: "La cripta olvidada" });
  await gm.getByLabel("Nombre de la pantalla").fill("Tele del combate");
  await gm.getByRole("button", { name: "Confirmar emparejamiento" }).click();
  await expect(gm.getByText(/Pantalla emparejada/)).toBeVisible();
  await expect(tv.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
    { timeout: 20_000 },
  );

  // The game master puts a map on the television, then two goblins, a hidden wolf and the
  // characters into a combat. The enemies come with their tokens.
  await gm.goto(`/rooms/${roomId}/board`);
  await createScene(gm, "Emboscada");
  await showOnTv(gm);
  await gm.getByRole("tab", { name: "Combate" }).click();
  const panel = gm.getByRole("tabpanel", { name: "Combate" });
  await panel.getByLabel("Buscar criatura").fill("guerrero goblin");
  await panel.getByLabel("Cuántos").fill("2");
  await panel.getByRole("button", { name: "Añadir Guerrero goblin" }).click();
  const order = panel.getByRole("list", { name: "Orden de turnos" });
  await expect(order.getByRole("listitem")).toHaveCount(2);
  await panel.getByLabel("Buscar criatura").fill("lobo");
  await panel.getByLabel("Cuántos").fill("1");
  await panel.getByLabel("Ocultos a la mesa").check();
  await panel.getByRole("button", { name: "Añadir Lobo", exact: true }).click();
  await expect(order.getByRole("listitem")).toHaveCount(3);
  const board = tv.getByRole("img", { name: /^Tablero de juego/ });
  await expect(board).toHaveAccessibleName(/2 fichas/);
  await panel.getByRole("button", { name: "Añadir a los personajes" }).click();
  await expect(
    panel.getByRole("button", { name: "Añadir a los personajes" }),
  ).toBeDisabled();
  await panel
    .getByRole("button", { name: "Tirar iniciativa de los enemigos" })
    .click();
  const start = panel.getByRole("button", { name: "Empezar el combate" });
  await expect(start).toBeDisabled();
  // The wolf goes last, so the table sees the round from its first turn.
  const wolf = order.getByRole("listitem").filter({ hasText: "Lobo" });
  await wolf.getByRole("button", { name: "Abrir Lobo (A)" }).click();
  await wolf.getByLabel("Iniciativa de Lobo (A)").fill("-5");
  await wolf.getByRole("button", { name: "Guardar" }).click();
  await wolf.getByRole("button", { name: "Cerrar Lobo (A)" }).click();

  // The screen shows the order while it is being prepared, without the hidden one.
  const turns = tv.getByRole("region", { name: "Preparando el combate" });
  await expect(turns).toContainText("Guerrero goblin 1");
  await expect(turns).not.toContainText("Lobo");

  // The player is told to roll, and rolls from their own sheet.
  await expect(
    phone.getByRole("link", { name: /tira tu iniciativa en la hoja/ }),
  ).toBeVisible();
  await expectNoSideScroll(phone);
  await phone.goto(`/characters/${characterId}`);
  await phone
    .getByRole("button", { name: /^Tirar Iniciativa [+-]?\d+$/ })
    .click();
  const dialog = phone.getByRole("dialog", { name: "Tirar Iniciativa" });
  await dialog.getByRole("button", { name: "Lanzar" }).click();
  await expect(dialog.getByRole("status")).toContainText("=");
  await phone.keyboard.press("Escape");
  await expect(
    phone.getByText("Empieza un combate: tira tu iniciativa"),
  ).toHaveCount(0);

  // The player wants the help of their turn to open by itself.
  const help = phone.getByRole("dialog", { name: "Tu turno" });
  await phone
    .getByRole("button", { name: "¿Qué puedo hacer en mi turno?" })
    .click();
  await help.getByLabel("Abrir sola cuando me toque").check();
  await help.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(help).toHaveCount(0);

  // Characters of the room without a player at the table are rolled by the game master.
  const rest = panel.getByRole("button", {
    name: "Tirar la de todos los que faltan",
  });
  await expect(async () => {
    if (await rest.isVisible()) await rest.click();
    await expect(start).toBeEnabled({ timeout: 1000 });
  }).toPass();
  await start.click();
  await expect(panel.getByRole("heading", { name: "Asalto 1" })).toBeVisible();
  const running = tv.getByRole("region", { name: /^Turnos · Asalto/ });
  await expect(running).toBeVisible();

  // One tap per turn, until it is the player's.
  const current = order.locator("li[aria-current=true]");
  const banner = phone.getByRole("status").filter({
    hasText: /¡Te toca!|Eres el siguiente/,
  });
  for (let i = 0; i < 12; i++) {
    const text = await current.innerText();
    if (text.includes("Aldo")) break;
    await panel.getByRole("button", { name: "Pasar turno" }).click();
    await expect(current).not.toHaveText(text, { useInnerText: true });
  }
  await expect(current).toContainText("Aldo");

  // Their turn: the help is there, and an attack is chosen and thrown without leaving it.
  await expect(help).toBeVisible();
  await expectNoSideScroll(phone);
  await help
    .getByRole("button", { name: /^Tirar .* [+-]\d+$/ })
    .first()
    .click();
  const thrown = phone.getByRole("dialog", { name: /^Tirar / });
  await thrown.getByRole("button", { name: "Lanzar" }).click();
  await expect(thrown.getByRole("status")).toContainText("=");
  await thrown.getByRole("button", { name: "Cerrar", exact: true }).click();
  await help.getByLabel("Acción gastada", { exact: true }).check();
  await expect(help).toContainText("Ya la has gastado");
  // A use spent from the help is spent on the sheet.
  await help
    .getByRole("button", { name: "Gastar un uso (quedan 2)" })
    .first()
    .click();
  await expect(
    help.getByRole("button", { name: "Gastar un uso (quedan 1)" }),
  ).toBeVisible();
  await expect(help.getByLabel("Acción adicional gastada")).toBeChecked();
  await help.getByLabel("Abrir sola cuando me toque").uncheck();
  await help.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(banner).toContainText("¡Te toca!");
  await expect(running.locator("li[aria-current=true]")).toContainText("Aldo");

  // Damage: one tap to open the creature, type, one tap to apply.
  const goblin = order
    .getByRole("listitem")
    .filter({ hasText: "Guerrero goblin 1" });
  await goblin.getByRole("button", { name: "Abrir Guerrero goblin 1" }).click();
  const amount = goblin.getByLabel("Puntos de daño o curación");
  await expect(amount).toBeFocused();
  await amount.fill("3");
  await goblin.getByRole("button", { name: "Daño", exact: true }).click();
  await expect(goblin).toContainText("PG 7/10");
  await expect(
    running.getByRole("listitem").filter({ hasText: "Guerrero goblin 1" }),
  ).toContainText("herido");
  await expect(running).not.toContainText("PG");
  await expect(running).not.toContainText("Lobo");

  // One attack from start to end: whom, whether it hits, and the damage in one tap.
  await goblin
    .getByRole("button", { name: /: Atacar \+4$/ })
    .first()
    .click();
  const attack = goblin.getByRole("group", { name: /^Atacar con / });
  const applyIt = attack.getByRole("button", {
    name: /^Aplicar \d+ de daño a Aldo$/,
  });
  await expect(async () => {
    await attack.getByRole("button", { name: /^Aldo/ }).click();
    await expect(applyIt).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(attack).toContainText(/acierta/i);
  await expectNoSideScroll(gm);
  await gm.setViewportSize(phoneSize);
  await expectNoSideScroll(gm);
  await gm.setViewportSize(desktop);
  await applyIt.click();
  await expect(attack).toContainText(/Aplicado\. Aldo: PG \d+\/\d+/);

  // A crowded combat does not fit the screen: whose turn it is stays in sight.
  await panel.getByLabel("Buscar criatura").fill("guerrero goblin");
  await panel.getByLabel("Cuántos").fill("10");
  await panel.getByLabel("Ocultos a la mesa").uncheck();
  await panel.getByRole("button", { name: "Añadir Guerrero goblin" }).click();
  await panel
    .getByRole("button", { name: "Tirar iniciativa de los enemigos" })
    .click();
  await expect(running.getByRole("listitem")).toHaveCount(14);
  const shown = running.locator("li[aria-current=true]");
  // The wolf's turn is not seen by the table, so 16 turns go past every visible one.
  for (let i = 0; i < 16; i++) {
    const before = await current.innerText();
    await panel.getByRole("button", { name: "Pasar turno" }).click();
    await expect(current).not.toHaveText(before, { useInnerText: true });
    await expect(shown).toBeInViewport({ ratio: 1 });
  }

  // The map shows whose turn it is.
  const tvStage = tv.getByTestId("board-stage");
  for (let i = 0; i < 20; i++) {
    const before = await current.innerText();
    if (before.includes("Guerrero goblin 1")) break;
    await panel.getByRole("button", { name: "Pasar turno" }).click();
    await expect(current).not.toHaveText(before, { useInnerText: true });
  }
  await expect(tvStage).toHaveAttribute("data-turn", /.+/);
  await expect(gm.getByTestId("board-stage")).toHaveAttribute(
    "data-turn",
    (await tvStage.getAttribute("data-turn"))!,
  );

  // The card of a token is the creature of the combat: damage right there.
  await tool(gm, "Fichas").click();
  await gm
    .getByRole("list", { name: "Fichas de la escena" })
    .getByRole("button", { name: "Guerrero goblin 2", exact: true })
    .click();
  const card = gm.getByTestId("token-card");
  await card.getByLabel("Puntos de daño o curación").fill("10");
  await card.getByRole("button", { name: "Daño", exact: true }).click();
  await expect(card).toContainText("PG 0/10");
  await expect(tvStage).toHaveAttribute("data-down", /.+/);
  await card.getByRole("button", { name: "Estados y ataques" }).click();
  await expect(
    order.getByRole("button", { name: "Cerrar Guerrero goblin 2" }),
  ).toBeVisible();

  // Hiding the token takes the creature out of the turns of the table.
  await card.getByRole("button", { name: "Ocultar a la mesa" }).click();
  await expect(running).not.toContainText("Guerrero goblin 2");
  await expect(board).toHaveAccessibleName(/1 ficha/);
  await card.getByRole("button", { name: "Mostrar a la mesa" }).click();
  await expect(running).toContainText("Guerrero goblin 2");
  await tool(gm, "Mover").click();

  // Ending it clears the screen and the player's notice.
  await panel.getByRole("button", { name: "Terminar combate" }).click();
  await panel.getByRole("button", { name: "Sí, terminar" }).click();
  await expect(order).toHaveCount(0);
  await expect(running).toHaveCount(0);
  await expect(banner).toHaveCount(0);
  // The tokens of the enemies went with it.
  await expect(board).toHaveAccessibleName(/0 fichas/);

  // An encounter left ready: its tokens, hidden, and no combat yet.
  await panel.getByLabel("Solo prepararlos en este mapa").check();
  await panel.getByLabel("Buscar criatura").fill("guerrero goblin");
  await panel.getByLabel("Cuántos").fill("2");
  await panel.getByRole("button", { name: "Preparar Guerrero goblin" }).click();
  const ambush = panel.getByRole("button", {
    name: "Empezar combate con los 2 marcados",
  });
  await expect(ambush).toBeVisible();
  // One can be left out, or the table shown them beforehand.
  const ready = panel.getByRole("list", { name: "Enemigos preparados" });
  await ready
    .getByRole("button", { name: "Elegir uno a uno: Guerrero goblin ×2" })
    .click();
  await ready.getByLabel(/^Guerrero goblin \(B\)/).uncheck();
  await expect(
    panel.getByRole("button", { name: "Empezar combate con el marcado" }),
  ).toBeVisible();
  await ready.getByLabel(/^Guerrero goblin \(B\)/).check();
  await ready.getByRole("button", { name: /^Mostrar a la mesa: / }).click();
  await expect(board).toHaveAccessibleName(/2 fichas/);
  await ready.getByRole("button", { name: /^Ocultar a la mesa: / }).click();
  await expect(order).toHaveCount(0);
  await expect(board).toHaveAccessibleName(/0 fichas/);
  // One tap: they and the characters are in, and the table sees them.
  await ambush.click();
  await expect(order).toContainText("Guerrero goblin 2");
  await expect(order).toContainText("Aldo");
  await expect(ambush).toHaveCount(0);
  await expect(board).toHaveAccessibleName(/2 fichas/);

  await Promise.all([gm, phone, tv].map((page) => page.context().close()));
});
