import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "correct-horse-battery";
// The whole journey runs on a phone-sized screen (F1-9).
const viewport = { width: 360, height: 740 };
test.use({ viewport });

/** No horizontal scrolling: nothing is wider than the 360 px screen. */
async function expectFitsScreen(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(viewport.width);
}

async function fillAccount(page: Page, name: string, email: string) {
  await page.getByLabel("Nombre").fill(name);
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
}

test("un máster crea una sala, otra persona entra por la invitación y una tercera no la ve", async ({
  browser,
  page,
}) => {
  // 1. The first person to register becomes the administrator and creates a room.
  await page.goto("/register");
  await fillAccount(page, "Marta", "marta@example.com");
  await expect(page.getByRole("heading", { name: "Mis salas" })).toBeVisible();

  await page.getByRole("link", { name: "Nueva sala" }).click();
  await page.getByLabel("Nombre de la sala").fill("La cripta olvidada");
  await page.getByRole("button", { name: "Crear" }).click();
  await expect(
    page.getByRole("heading", { name: "La cripta olvidada" }),
  ).toBeVisible();
  const roomUrl = page.url();

  // 2. Invitation link and QR: «Invitar» leads to that step of «Preparar la mesa».
  await page.getByRole("link", { name: "Invitar" }).click();
  await expect(page).toHaveURL(/tab=preparar/);
  await expect(
    page.getByRole("tab", { name: "Preparar la mesa" }),
  ).toHaveAttribute("aria-selected", "true");
  await page
    .getByRole("button", { name: "Crear enlace de invitación" })
    .click();
  const link = page.getByLabel("Enlace de invitación");
  await expect(link).toHaveValue(/\/invite\/.+/);
  await expect(
    page.getByRole("img", { name: "Código QR de la invitación" }),
  ).toBeVisible();
  const inviteUrl = await link.inputValue();
  await expectFitsScreen(page);

  // 3. A person without an account opens the link, registers and appears in the room.
  const guestContext = await browser.newContext({ viewport });
  const guest = await guestContext.newPage();
  await guest.goto(inviteUrl);
  await expect(
    guest.getByText("Te han invitado a la sala «La cripta olvidada»"),
  ).toBeVisible();
  await guest
    .locator("#main")
    .getByRole("link", { name: "Crear cuenta" })
    .click();
  await fillAccount(guest, "Pablo", "pablo@example.com");
  await expect(
    guest.getByRole("heading", { name: "La cripta olvidada" }),
  ).toBeVisible();
  // The presence panel repeats the name (F4-13), so look only in the members list.
  await expect(
    guest.getByRole("region", { name: "Miembros" }).getByText("Pablo (tú)"),
  ).toBeVisible();

  // A player gets the table only: no tabs, nothing to invite or to set up.
  await expect(guest.getByRole("tab")).toHaveCount(0);
  await expect(guest.getByRole("link", { name: "Invitar" })).toHaveCount(0);
  await expectFitsScreen(guest);

  // The master sees the new member.
  await page.reload();
  await expect(
    page
      .getByRole("region", { name: "Miembros" })
      .getByRole("list")
      .filter({ hasText: "Pablo" }),
  ).toBeVisible();

  // 4. Registration is closed by default; the administrator opens it for a third person.
  await page.getByRole("button", { name: "Cuenta de Marta" }).click();
  await page.getByRole("link", { name: "Administración" }).click();
  await page.getByLabel("Registro de nuevas cuentas").selectOption({
    label: "Abierto: cualquiera con la dirección puede crear una cuenta",
  });
  await expect(page.getByText("Cambios guardados.")).toBeVisible();

  const strangerContext = await browser.newContext({ viewport });
  const stranger = await strangerContext.newPage();
  await stranger.goto("/register");
  await fillAccount(stranger, "Lucía", "lucia@example.com");
  await expect(
    stranger.getByRole("heading", { name: "Mis salas" }),
  ).toBeVisible();
  await expect(
    stranger.getByText("Todavía no estás en ninguna sala"),
  ).toBeVisible();
  await stranger.goto(roomUrl);
  await expect(
    stranger.getByText("No se ha encontrado lo que buscabas."),
  ).toBeVisible();
  await expect(stranger.getByText("La cripta olvidada")).toHaveCount(0);

  await guestContext.close();
  await strangerContext.close();
});

test("quien no ha entrado vuelve a la página que quería abrir", async ({
  page,
}) => {
  await page.goto("/rooms/new");
  await expect(page).toHaveURL(/\/login\?redirect=%2Frooms%2Fnew/);
  await page.getByLabel("Correo electrónico").fill("marta@example.com");
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(
    page.getByRole("heading", { name: "Crear una sala" }),
  ).toBeVisible();
});

test("una contraseña incorrecta muestra el error en español", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("marta@example.com");
  await page.getByLabel("Contraseña", { exact: true }).fill("no-es-la-clave");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Correo o contraseña incorrectos.",
  );
  await expect(page).toHaveURL(/\/login/);
});

test("la invitación no se pierde al pasar de entrar a crear cuenta", async ({
  browser,
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("marta@example.com");
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Mis salas" })).toBeVisible();
  await page.getByRole("link", { name: "La cripta olvidada" }).click();
  await page.getByRole("link", { name: "Invitar" }).click();
  await page
    .getByRole("button", { name: "Crear enlace de invitación" })
    .click();
  const inviteUrl = await page.getByLabel("Enlace de invitación").inputValue();
  // Registration is open from the first test; close it again so the invitation matters.
  await page.getByRole("button", { name: "Cuenta de Marta" }).click();
  await page.getByRole("link", { name: "Administración" }).click();
  await page
    .getByLabel("Registro de nuevas cuentas")
    .selectOption({ label: "Solo por invitación a una sala" });
  await expect(page.getByText("Cambios guardados.")).toBeVisible();

  const guest = await (await browser.newContext({ viewport })).newPage();
  await guest.goto(inviteUrl);
  await guest.getByRole("link", { name: "Ya tengo cuenta" }).click();
  await guest
    .getByRole("link", { name: "¿No tienes cuenta? Crea una" })
    .click();
  await expect(
    guest.getByText("Te han invitado a la sala «La cripta olvidada»"),
  ).toBeVisible();
  await fillAccount(guest, "Irene", "irene@example.com");
  await expect(
    guest.getByRole("heading", { name: "La cripta olvidada" }),
  ).toBeVisible();
  await guest.context().close();
});

test("un destino de otra web no se sigue tras entrar", async ({
  page,
  baseURL,
}) => {
  await page.goto("/login?redirect=https%3A%2F%2Fevil.example%2F");
  await page.getByLabel("Correo electrónico").fill("marta@example.com");
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Mis salas" })).toBeVisible();
  expect(new URL(page.url()).origin).toBe(baseURL!);
});
