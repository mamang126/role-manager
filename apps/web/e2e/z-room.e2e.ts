import { expect, test, type Browser, type Page } from "@playwright/test";

// The room page (R-5): a player sees only the table, the game master has two tabs that
// survive a reload, and on a phone a throw needs no scrolling. Runs with the account
// rooms.e2e.ts created (Marta, game master) and Pablo, who joined by invitation.
const PASSWORD = "correct-horse-battery";
const phone = { width: 360, height: 740 };

async function openRoom(
  browser: Browser,
  email: string,
  ip: string,
  viewport: { width: number; height: number },
): Promise<Page> {
  const context = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": ip },
  });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Mis salas" })).toBeVisible();
  await page.getByRole("link", { name: "La cripta olvidada" }).click();
  await expect(
    page.getByRole("heading", { name: "La cripta olvidada", level: 1 }),
  ).toBeVisible();
  return page;
}

async function expectFitsScreen(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
}

/** The throw button is in view without scrolling, and the page has not scrolled. */
async function expectRollButtonInView(page: Page, name: string | RegExp) {
  const button = page.getByRole("button", { name });
  await expect(button).toBeVisible();
  const box = (await button.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
}

test("un jugador no ve nada que solo sirva al máster", async ({ browser }) => {
  const player = await openRoom(browser, "pablo@example.com", "10.20.30.61", {
    width: 1440,
    height: 900,
  });
  for (const url of ["", "?tab=preparar"]) {
    await player.goto(`${player.url().split("?")[0]}${url}`);
    await expect(
      player.getByRole("heading", { name: "La cripta olvidada", level: 1 }),
    ).toBeVisible();
    await expect(player.getByRole("heading", { name: "Dados" })).toBeVisible();
    await expect(
      player.getByRole("region", { name: "Miembros" }),
    ).toBeVisible();
    await expect(player.getByRole("tab")).toHaveCount(0);
    await expect(player.getByRole("link", { name: "Invitar" })).toHaveCount(0);
    await expect(
      player.getByRole("link", { name: "Abrir el tablero" }),
    ).toHaveCount(0);
    await expect(player.getByText("Preparar la mesa")).toHaveCount(0);
    await expect(
      player.getByRole("heading", {
        name: /Conecta la tele|Invita a tu grupo/,
      }),
    ).toHaveCount(0);
    await expect(
      player.getByRole("heading", { name: "Ajustes de la sala" }),
    ).toHaveCount(0);
    await expect(
      player.getByRole("button", { name: "Crear enlace de invitación" }),
    ).toHaveCount(0);
    await expect(
      player.getByRole("heading", { name: "Pantallas conectadas" }),
    ).toHaveCount(0);
    // The hidden roll exists only for the game master.
    await expect(
      player.getByRole("button", { name: "Tirada oculta: solo la ves tú" }),
    ).toHaveCount(0);
  }
  await player.context().close();
});

test("las pestañas del máster sobreviven a recargar y al botón atrás, y se manejan con el teclado", async ({
  browser,
}) => {
  const gm = await openRoom(browser, "marta@example.com", "10.20.30.60", {
    width: 1440,
    height: 900,
  });
  const play = gm.getByRole("tab", { name: "Jugar" });
  const prepare = gm.getByRole("tab", { name: "Preparar la mesa" });
  await expect(play).toHaveAttribute("aria-selected", "true");
  await expect(gm.getByRole("link", { name: "Invitar" })).toBeVisible();
  await expect(
    gm.getByRole("link", { name: "Abrir el tablero" }),
  ).toBeVisible();

  await prepare.click();
  await expect(gm).toHaveURL(/tab=preparar/);
  await expect(prepare).toHaveAttribute("aria-selected", "true");
  for (const name of [
    "Invita a tu grupo",
    "Conecta la tele",
    "Prepara la primera escena",
    "Miembros",
    "Ajustes de la sala",
  ]) {
    await expect(gm.getByRole("region", { name })).toBeVisible();
  }

  await gm.reload();
  await expect(prepare).toHaveAttribute("aria-selected", "true");
  await expect(
    gm.getByRole("region", { name: "Ajustes de la sala" }),
  ).toBeVisible();

  await gm.goBack();
  await expect(play).toHaveAttribute("aria-selected", "true");
  await expect(gm.getByRole("heading", { name: "Dados" })).toBeVisible();

  // Arrow keys move between the tabs, and only the selected one is in the tab order.
  await play.focus();
  await gm.keyboard.press("ArrowRight");
  await expect(prepare).toBeFocused();
  await expect(prepare).toHaveAttribute("aria-selected", "true");
  await expect(play).toHaveAttribute("tabindex", "-1");
  await gm.keyboard.press("ArrowLeft");
  await expect(play).toBeFocused();
  await expect(play).toHaveAttribute("aria-selected", "true");

  // With the other tab open, a roll still reaches the list that keeps listening.
  await prepare.click();
  await play.click();
  await gm.getByRole("button", { name: "Añadir un d6" }).click();
  await expect(gm.getByRole("button", { name: "Tirar 1d6" })).toBeVisible();
  await gm.getByRole("button", { name: "Tirar 1d6" }).click();
  await expect(
    gm
      .getByRole("region", { name: "Tiradas de la sala" })
      .getByRole("listitem"),
  ).not.toHaveCount(0);
  await gm.context().close();
});

test("en el móvil los dados se tiran sin desplazarse y nada desborda", async ({
  browser,
}) => {
  for (const [email, ip, isGm] of [
    ["marta@example.com", "10.20.30.62", true],
    ["pablo@example.com", "10.20.30.63", false],
  ] as const) {
    const page = await openRoom(browser, email, ip, phone);
    await expectFitsScreen(page);
    await expectRollButtonInView(page, /^Tirar$/);
    await page.getByRole("button", { name: "Añadir un d6" }).click();
    await page.getByRole("button", { name: "Añadir un d6" }).click();
    await page.getByRole("button", { name: "Sumar 1 al modificador" }).click();
    await expectRollButtonInView(page, "Tirar 2d6 +1");
    // A d20 asks for advantage: that must not push the throw button away.
    await page.getByRole("button", { name: "Añadir un d20" }).click();
    await expectRollButtonInView(page, "Tirar 2d6 +1d20 +1");
    await page.getByRole("button", { name: "Tirar 2d6 +1d20 +1" }).click();
    await expect(
      page.getByRole("region", { name: "Tiradas de la sala" }),
    ).toContainText("2d6+1d20+1");
    if (isGm) {
      await page
        .getByRole("button", { name: "Tirada oculta: solo la ves tú" })
        .click();
      await expectRollButtonInView(page, /^Tirar /);
    }
    await expectFitsScreen(page);
    await page.context().close();
  }
});
