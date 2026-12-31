import { expect, test } from "@playwright/test";

// Presence (F4-13): who is connected to the room now. Runs after z-screen.e2e.ts, with the
// account rooms.e2e.ts created (Marta, game master) and Pablo, who joined by invitation. Two
// sign-ins in all: a second browser of Marta reuses her session instead of signing in again.
const PASSWORD = "correct-horse-battery";
const viewport = { width: 1000, height: 900 };

test("el máster ve quién está conectado, una persona con dos navegadores cuenta una vez y quien se va desaparece", async ({
  browser,
}) => {
  const masterContext = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": "10.20.30.49" },
  });
  const master = await masterContext.newPage();
  await master.goto("/login");
  await master.getByLabel("Correo electrónico").fill("marta@example.com");
  await master.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await master.getByRole("button", { name: "Entrar" }).click();
  await expect(
    master.getByRole("heading", { name: "Mis salas" }),
  ).toBeVisible();
  await master.getByRole("link", { name: "La cripta olvidada" }).click();
  const roomUrl = master.url();

  const online = master.getByRole("list", { name: "Conectados ahora" });
  await expect(online.getByRole("listitem")).toHaveCount(1);
  await expect(online.getByRole("listitem")).toContainText("Marta (tú)");
  await expect(online.getByRole("listitem")).toContainText("Máster");
  // The game master also has the block of screens (z-screen left one paired).
  await expect(
    master.getByRole("heading", { name: "Pantallas conectadas" }),
  ).toBeVisible();

  // A second browser of the same person: still one.
  const second = await browser.newContext({
    viewport,
    storageState: await masterContext.storageState(),
    extraHTTPHeaders: { "x-forwarded-for": "10.20.30.49" },
  });
  const otherTab = await second.newPage();
  await otherTab.goto(roomUrl);
  await expect(
    otherTab
      .getByRole("list", { name: "Conectados ahora" })
      .getByRole("listitem"),
  ).toHaveCount(1);
  // Give the server time to send what the second one caused, then look again.
  await otherTab.waitForTimeout(2500);
  await expect(online.getByRole("listitem")).toHaveCount(1);

  // A player connects: the game master sees them, with their role in words.
  const playerContext = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": "10.20.30.50" },
  });
  const player = await playerContext.newPage();
  await player.goto("/login");
  await player.getByLabel("Correo electrónico").fill("pablo@example.com");
  await player.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await player.getByRole("button", { name: "Entrar" }).click();
  await expect(
    player.getByRole("heading", { name: "Mis salas" }),
  ).toBeVisible();
  await player.getByRole("link", { name: "La cripta olvidada" }).click();
  await expect(online.getByRole("listitem")).toHaveCount(2, {
    timeout: 10_000,
  });
  await expect(online).toContainText("Pablo · Jugador");
  // The player sees the people, but not the screens.
  await expect(
    player.getByRole("list", { name: "Conectados ahora" }),
  ).toContainText("Marta · Máster");
  await expect(
    player.getByRole("heading", { name: "Pantallas conectadas" }),
  ).toHaveCount(0);

  // Marta's second browser closes: she stays. Pablo closes: he goes.
  await second.close();
  await master.waitForTimeout(2500);
  await expect(online.getByRole("listitem")).toHaveCount(2);
  await playerContext.close();
  await expect(online.getByRole("listitem")).toHaveCount(1, {
    timeout: 10_000,
  });
  await expect(online).not.toContainText("Pablo");
  await masterContext.close();
});
