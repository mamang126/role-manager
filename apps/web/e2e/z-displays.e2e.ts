import { expect, test } from "@playwright/test";

// Pairing a screen (F4-11). Real server, real sockets, two browsers: the screen has no
// account; Marta (the account rooms.e2e.ts created) signs in once, from her own address.
// Playwright orders files by name, so this runs after rooms.e2e.ts and before z-drawing.e2e.ts:
// it ends with its screen revoked and nothing shown or changed on the board, so nothing
// of it reaches the next file.
const PASSWORD = "correct-horse-battery";
const viewport = { width: 1280, height: 900 };

test("la pantalla muestra un código, el máster lo confirma, la pantalla enseña el tablero y al revocarla vuelve a sin emparejar", async ({
  browser,
}) => {
  const master = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": "10.20.30.45" },
  });
  const screen = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": "10.20.30.46" },
  });
  const tv = await screen.newPage();
  const gm = await master.newPage();

  // The screen, with no session, asks for a code that expires.
  await tv.goto("/display");
  await expect(
    tv.getByRole("heading", { name: "Empareja esta pantalla" }),
  ).toBeVisible();
  const codeText = tv.getByLabel("Código de emparejamiento");
  await expect(codeText).toHaveText(/^\d{6}$/);
  const code = (await codeText.textContent())!;
  await expect(tv.getByText(/caduca en \d+ min/)).toBeVisible();
  await expect(
    tv.getByAltText("QR para emparejar esta pantalla"),
  ).toBeVisible();

  // The game master finds out which device it is, and confirms.
  await gm.goto("/login");
  await gm.getByLabel("Correo electrónico").fill("marta@example.com");
  await gm.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await gm.getByRole("button", { name: "Entrar" }).click();
  await expect(gm.getByRole("heading", { name: "Mis salas" })).toBeVisible();
  await gm.getByRole("link", { name: "La cripta olvidada" }).click();
  const roomUrl = gm.url();

  await gm.goto(`/pair?code=${code}`);
  await expect(gm.getByText(/Chrome en /)).toBeVisible();
  await gm.getByLabel("Sala").selectOption({ label: "La cripta olvidada" });
  await gm.getByLabel("Nombre de la pantalla").fill("Tele del salón");
  await gm.getByRole("button", { name: "Confirmar emparejamiento" }).click();
  await expect(gm.getByText(/Pantalla emparejada/)).toBeVisible();

  // The screen picks up its credential by itself and shows the board.
  await expect(tv.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
    { timeout: 20_000 },
  );
  await expect(
    tv.getByRole("heading", { name: "Empareja esta pantalla" }),
  ).toHaveCount(0);
  // After a reload it is still paired: the cookie is what counts.
  await tv.reload();
  await expect(tv.getByRole("status", { name: "Conexión" })).toHaveText(
    /Conectado/,
    { timeout: 20_000 },
  );

  // The game master sees it in the room, and revokes it.
  await gm.goto(`${roomUrl}?tab=preparar`);
  // The presence chips (F4-13) also list the label: look in the step of the screens.
  await expect(
    gm
      .getByRole("region", { name: "Conecta la tele" })
      .getByText("Tele del salón"),
  ).toBeVisible();
  await gm
    .getByRole("button", { name: "Revocar la pantalla «Tele del salón»" })
    .click();
  await expect(gm.getByText(/Tele del salón · Revocada/)).toBeVisible();

  // At once: the screen is cut and asks to be paired again, with a new code.
  await expect(
    tv.getByRole("heading", { name: "Empareja esta pantalla" }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(tv.getByLabel("Código de emparejamiento")).toHaveText(/^\d{6}$/);
  await tv.reload();
  await expect(
    tv.getByRole("heading", { name: "Empareja esta pantalla" }),
  ).toBeVisible();

  await master.close();
  await screen.close();
});
