import { expect, test, type Page } from "@playwright/test";

// The `z-` prefix makes this file run after rooms.e2e.ts: the first account of the database is the
// administrator and that test expects to create it. This one then signs in as that account.
const PASSWORD = "correct-horse-battery";
// The manual is read on a phone (F2-12).
const viewport = { width: 360, height: 740 };
test.use({ viewport });

async function expectFitsScreen(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(viewport.width);
}

test.describe.configure({ mode: "serial" });

let page: Page;
test.beforeAll(async ({ browser }) => {
  // Sign in once: the sign-in form has a limit of attempts per address.
  page = await browser.newPage({ viewport });
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("marta@example.com");
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Mis salas" })).toBeVisible();
});
test.afterAll(() => page.close());

test("se llega a un conjuro en tres toques, se busca sin tildes y las tablas caben en el móvil", async () => {
  // Three taps: Manual, Conjuros, the spell.
  await page.getByRole("link", { name: "Manual", exact: true }).click();
  await page.getByRole("link", { name: /^Conjuros/ }).click();
  await page.getByRole("link", { name: /^Proyectil mágico/ }).click();
  await expect(
    page.getByRole("heading", { name: "Proyectil mágico", level: 1 }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/manual\/spell\/magic-missile$/);
  await expect(page.getByText("Evocación de nivel 1")).toBeVisible();
  await expectFitsScreen(page);

  // Search ignores accents; the box is on every manual page.
  await page.getByLabel("Buscar en el manual").fill("vision");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(
    page.getByRole("heading", { name: "Resultados para «vision»" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Visión en la oscuridad/ }).first(),
  ).toBeVisible();
  await expectFitsScreen(page);

  // A table scrolls inside its own box instead of widening the page.
  await page.goto("/manual/rule/crear-tu-personaje");
  await expect(
    page.getByRole("heading", { name: "Crear tu personaje", level: 1 }),
  ).toBeVisible();
  const table = page.getByRole("region", { name: "Resumen de las clases" });
  await expect(table).toBeVisible();
  await expect(table.getByRole("cell", { name: "Hechicero" })).toBeVisible();
  await expectFitsScreen(page);

  // Every entry has its own URL, and one that does not exist says so.
  await page.goto("/manual/spell/no-existe");
  await expect(
    page.getByText("Esta entrada no existe en el manual."),
  ).toBeVisible();
});

test("un término se explica en un panel con teclado, se encadena y devuelve el foco", async () => {
  await page.goto("/manual/rule/tiradas-de-salvacion");
  const term = page.getByRole("button", { name: "“Competencia”" }).first();
  await expect(term).toBeVisible();

  // Keyboard: focus the term and press Enter.
  await term.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "Competencia" });
  await expect(panel).toBeVisible();
  await expect(panel.getByText("Término del glosario")).toBeVisible();
  // We did not leave the page.
  await expect(page).toHaveURL(/\/manual\/rule\/tiradas-de-salvacion$/);
  await expectFitsScreen(page);

  // Escape closes it and the focus goes back to the term.
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(term).toBeFocused();

  // «Ver entrada completa» goes to the entry.
  await term.click();
  await page.getByRole("button", { name: "Ver entrada completa" }).click();
  await expect(page).toHaveURL(/\/manual\/term\/competencia$/);
});

test("la guía «Tu primera partida» se abre desde el manual y enlaza a las reglas", async () => {
  await page.getByRole("link", { name: "Manual", exact: true }).click();
  await page.getByRole("link", { name: /^Tu primera partida/ }).click();
  await expect(
    page.getByRole("heading", { name: "Tu primera partida", level: 1 }),
  ).toBeVisible();
  await expectFitsScreen(page);

  await page.getByRole("link", { name: "ventaja y la desventaja" }).click();
  await expect(page).toHaveURL(/\/manual\/rule\/ventaja-y-desventaja$/);
  await expect(
    page.getByRole("heading", { name: "Ventaja y desventaja", level: 1 }),
  ).toBeVisible();
});

test("las etiquetas del juego y los estados del texto también abren su explicación", async () => {
  // A label of the sheet of the spell: «Alcance» is a glossary term.
  await page.goto("/manual/spell/magic-missile");
  await page.getByRole("button", { name: "Alcance" }).click();
  await expect(page.getByRole("dialog", { name: "Alcance" })).toBeVisible();
  await page.keyboard.press("Escape");

  // A condition that the text names without quotes: «el estado de incapacitado».
  await page.goto("/manual/condition/paralyzed");
  await page.getByRole("button", { name: "incapacitado" }).first().click();
  await expect(
    page.getByRole("dialog", { name: "Incapacitado" }),
  ).toBeVisible();
});
