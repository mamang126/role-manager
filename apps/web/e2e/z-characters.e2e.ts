import { expect, test, type Browser, type Page } from "@playwright/test";

// Runs after rooms.e2e.ts, like the manual one, and signs in with the account it created.
const PASSWORD = "correct-horse-battery";
const viewport = { width: 360, height: 740 };
test.use({ viewport });

async function expectFitsScreen(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(viewport.width);
}

async function signIn(browser: Browser) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("marta@example.com");
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Mis salas" })).toBeVisible();
  return page;
}

/**
 * A second device: a browser with nothing but the session cookie. Signing in again would use
 * up the attempts the server allows per address, which the whole suite shares.
 */
async function otherDevice(browser: Browser, from: Page) {
  const storageState = await from.context().storageState();
  const context = await browser.newContext({ viewport, storageState });
  const page = await context.newPage();
  await page.goto("/rooms");
  return page;
}

test("se empieza un personaje, se sigue en otro dispositivo y se abre su hoja", async ({
  browser,
}) => {
  const phone = await signIn(browser);
  await phone.getByRole("link", { name: "Personajes" }).click();
  await phone.getByRole("button", { name: "Crear personaje" }).click();
  await expect(
    phone.getByRole("heading", { name: "Clase", level: 2 }),
  ).toBeVisible();
  await expectFitsScreen(phone);

  await phone.getByRole("radio", { name: /^Mago/ }).check();
  await phone.getByRole("button", { name: "Siguiente" }).click();
  await expect(
    phone.getByRole("heading", { name: "Trasfondo", level: 2 }),
  ).toBeVisible();
  await phone.getByRole("radio", { name: /^Erudito/ }).check();
  await expect(phone.getByText("Guardado", { exact: true })).toBeVisible();
  // Another device continues where the first one was left.
  const tablet = await otherDevice(browser, phone);
  await phone.context().close();
  await tablet.getByRole("link", { name: "Personajes" }).click();
  await tablet.getByRole("link", { name: "Seguir creando" }).click();
  await expect(
    tablet.getByRole("heading", { name: "Trasfondo", level: 2 }),
  ).toBeVisible();
  await expect(tablet.getByRole("radio", { name: /^Erudito/ })).toBeChecked();

  // Changing an earlier choice says what is lost; saying no keeps it.
  await tablet.getByRole("button", { name: /^Clase/ }).click();
  await tablet
    .getByRole("button", { name: "Rellenar con lo recomendado" })
    .click();
  await expect(
    tablet.getByRole("heading", { name: "Detalles", level: 2 }),
  ).toBeVisible();
  await tablet.getByRole("button", { name: /^Clase/ }).click();
  let warning = "";
  tablet.once("dialog", (dialog) => {
    warning = dialog.message();
    void dialog.dismiss();
  });
  await tablet.getByRole("radio", { name: /^Bardo/ }).click();
  expect(warning).toContain("Trucos");
  await expect(tablet.getByRole("radio", { name: /^Mago/ })).toBeChecked();

  await tablet.getByRole("button", { name: /^Detalles/ }).click();
  await tablet.getByLabel("Nombre del personaje").fill("Elandra");
  await expectFitsScreen(tablet);
  await tablet.getByRole("button", { name: "Terminar personaje" }).click();

  // The sheet: numbers explain themselves and terms can be looked up.
  await expect(
    tablet.getByRole("heading", { name: "Elandra", level: 1 }),
  ).toBeVisible();
  await expectFitsScreen(tablet);
  await tablet.getByRole("button", { name: /^Clase de armadura: / }).click();
  const breakdown = tablet.getByRole("dialog", { name: "Clase de armadura" });
  await expect(breakdown.getByText("Modificador por Destreza")).toBeVisible();
  await breakdown.getByRole("button", { name: "Cerrar" }).click();

  await tablet.getByRole("button", { name: "Iniciativa", exact: true }).click();
  await expect(
    tablet.getByRole("dialog", { name: "Iniciativa" }),
  ).toContainText("Ver entrada completa");
  await tablet.keyboard.press("Escape");

  // A label the glossary does not have opens the passage of the rule that says it.
  await tablet.getByRole("tab", { name: "Conjuros" }).click();
  await tablet
    .getByRole("button", { name: "Espacios de conjuro", exact: true })
    .click();
  await expect(tablet.getByRole("dialog")).toContainText("espacio");
  await tablet.keyboard.press("Escape");
  await expectFitsScreen(tablet);
  await tablet.getByRole("tab", { name: "Habilidades" }).click();
  await tablet.getByRole("tab", { name: "Habilidades" }).click();
  // Nothing of the 3D dice is downloaded until one is thrown in motion.
  const scripts = () =>
    tablet.evaluate(() =>
      performance.getEntriesByType("resource").map((entry) => entry.name),
    );
  // Any number can be rolled, with the keyboard alone and with motion reduced.
  await tablet.emulateMedia({ reducedMotion: "reduce" });
  const stealth = tablet.getByRole("button", { name: "Tirar Sigilo" });
  await stealth.focus();
  await tablet.keyboard.press("Enter");
  const throwing = tablet.getByRole("dialog", { name: "Tirar Sigilo" });
  await expect(throwing.getByRole("button", { name: "Lanzar" })).toBeFocused();
  await tablet.keyboard.press("Enter");
  await expect(throwing.getByRole("status")).toContainText("(d20)");
  await expect(throwing.getByRole("status")).toContainText("=");
  await expectFitsScreen(tablet);
  await tablet.keyboard.press("Escape");
  await expect(stealth).toBeFocused();
  expect((await scripts()).filter((url) => /Stage3D/.test(url))).toEqual([]);
  await tablet.emulateMedia({ reducedMotion: null });

  // Damage is applied, shown and undone.
  await tablet.getByRole("tab", { name: "Combate" }).click();
  const health = tablet.getByRole("region", {
    name: "Puntos de golpe y descansos",
  });
  const before = await health.getByRole("status").first().textContent();
  await health.getByLabel("Cantidad").fill("3");
  await health.getByRole("button", { name: "Daño", exact: true }).click();
  await expect(health.getByRole("status").first()).not.toHaveText(before!);
  await health
    .getByRole("button", { name: "Deshacer el último cambio" })
    .click();
  await expect(health.getByRole("status").first()).toHaveText(before!);
  await expectFitsScreen(tablet);

  // The game master's room follows the sheet live.
  await tablet
    .getByLabel("Sala en la que juega")
    .selectOption({ label: "La cripta olvidada" });
  const gm = await otherDevice(browser, tablet);
  await gm.getByRole("link", { name: /La cripta olvidada/ }).click();
  const table = gm.getByRole("region", { name: "Personajes de la mesa" });
  await expect(table).toContainText("Sano");
  await health.getByLabel("Cantidad").fill("999");
  await health.getByRole("button", { name: "Daño", exact: true }).click();
  await expect(table).toContainText("Caído");

  // A roll made on one device shows up in the room on the other.
  await health
    .getByRole("button", { name: "Tirar Salvación contra muerte" })
    .click();
  const save = tablet.getByRole("dialog");
  // The colour of the dice is chosen on the device and kept.
  await save.getByText("Ajustes de los dados").click();
  await save.getByRole("radio", { name: "Rojo" }).check();
  // In motion, so this one goes through the 3D dice where the machine can draw them.
  await save.getByRole("button", { name: "Lanzar" }).click();
  await expect(save.getByRole("status")).toContainText("(d20)", {
    timeout: 30_000,
  });
  await save.getByRole("button", { name: "Cerrar" }).click();
  await health
    .getByRole("button", { name: "Tirar Salvación contra muerte" })
    .click();
  await save.getByText("Ajustes de los dados").click();
  await expect(save.getByRole("radio", { name: "Rojo" })).toBeChecked();
  const rolls = gm.getByRole("region", { name: "Tiradas de la sala" });
  await expect(rolls).toContainText("Salvación contra muerte");
  await save.getByRole("button", { name: "Cerrar" }).click();
  await expectFitsScreen(gm);
  await gm.context().close();
  await tablet.context().close();
});
