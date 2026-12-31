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
  await dialog.getByLabel("Terreno").selectOption("coast");
  await dialog.getByLabel("Pueblos").fill("10");
  await dialog.getByLabel("Estilo").selectOption("atlas");
  await expect(preview).toHaveAttribute("data-ready", "true");
  expect(await drawn()).not.toBe(before);

  await dialog.getByRole("button", { name: "Usar este mapa" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Preparar «El reino»" }),
  ).toHaveAttribute("aria-current", "true");
  const stage = page.getByTestId("board-stage");
  await expect(stage).toHaveAttribute("data-grid", "75,0,0");
  await expect(stage).not.toHaveAttribute("data-map", "none");

  // A kingdom starts with no grid; the game master can bring it back and hide it again.
  await expect(stage).toHaveAttribute("data-grid-visible", "false");
  await page.getByRole("tab", { name: "Mapa" }).click();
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

test("el máster genera un pueblo, lo retoca y crea una escena con él", async ({
  page,
}) => {
  await openBoard(page);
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
  await redraws(async () => {
    await dialog.getByRole("button", { name: "Marcar un lugar" }).click();
    await preview.click({ position: { x: 200, y: 200 } });
  });
  await expect(dialog.getByLabel("Nombre del lugar 1")).toHaveValue("Lugar");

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
  await expect(
    page.getByRole("button", { name: "Preparar «El pueblo»" }),
  ).toHaveAttribute("aria-current", "true");
  const stage = page.getByTestId("board-stage");
  await expect(stage).toHaveAttribute("data-grid-visible", "false");
  await expect(stage).not.toHaveAttribute("data-map", "none");
});
