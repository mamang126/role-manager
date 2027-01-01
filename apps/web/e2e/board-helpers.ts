import { expect, type Locator, type Page } from "@playwright/test";

/*
 * How the game master's board is driven (R-3): a bar with the scenes and the screen, tools
 * on the left, and a panel on the right. Shared by the board tests.
 */

const sceneMenuButton = (page: Page) =>
  page.getByRole("button", { name: /^Escenas\. Ahora/ });

/** The menu of scenes, opened. */
export async function openSceneMenu(page: Page) {
  const button = sceneMenuButton(page);
  if ((await button.getAttribute("aria-expanded")) !== "true")
    await button.click();
}

/** The form of a new scene (an empty one, from an image or a generated map), opened. */
export async function openSceneForm(page: Page) {
  await openSceneMenu(page);
  const more = page.getByRole("button", { name: "Escena nueva, aparte" });
  if (
    (await more.count()) > 0 &&
    (await more.getAttribute("aria-expanded")) !== "true"
  )
    await more.click();
}

/** Waits for a scene to be the one being prepared. */
export async function expectPreparing(page: Page, name: string) {
  await expect(sceneMenuButton(page)).toHaveAccessibleName(
    `Escenas. Ahora: «${name}»`,
  );
}

/** The map and the grid of a kingdom or a dungeon, which are folded away under its own tab. */
export async function openMapDetails(page: Page) {
  const summary = page.getByText("Imagen y cuadrícula del mapa");
  if (!(await page.locator("details[open] > summary").count()))
    await summary.click();
}

/** Makes an empty scene with this name and waits for it to be the one being prepared. */
export async function createScene(page: Page, name: string) {
  await openSceneForm(page);
  await page.getByLabel("Nombre de la escena nueva").fill(name);
  await page.getByRole("button", { name: "Nueva escena" }).click();
  await expectPreparing(page, name);
}

/** Goes to the scene with this name, from the menu of scenes. */
export async function prepareScene(page: Page, name: string) {
  await openSceneMenu(page);
  await page.getByRole("button", { name: `Preparar «${name}»` }).click();
  await expectPreparing(page, name);
}

/** Puts the scene being prepared on the table, with the main button of the bar. */
export async function showOnTv(page: Page) {
  await page.getByRole("button", { name: "Mostrar en la tele" }).click();
  await expect(
    page.getByRole("button", { name: /^En la tele: esta escena/ }),
  ).toBeVisible();
}

/** What the table sees, opened: the part of the map it shows, and emptying it. */
export async function openScreenMenu(page: Page) {
  const button = page.getByRole("button", { name: /^En la tele:/ });
  if ((await button.getAttribute("aria-expanded")) !== "true")
    await button.click();
}

/** A tool of the rail at the side of the map. */
export const tool = (page: Page, name: string): Locator =>
  page
    .getByRole("group", { name: "Herramientas del tablero" })
    .getByRole("button", { name, exact: true });

/** The form of a plain token, which is folded away in the tray of «Fichas». */
export async function openPlainTokenForm(page: Page) {
  await tool(page, "Fichas").click();
  const toggle = page.getByRole("button", {
    name: "Otra, con nombre o imagen",
  });
  if ((await toggle.getAttribute("aria-expanded")) !== "true")
    await toggle.click();
}

/**
 * Where a point of the map is on the canvas, in pixels from its corner, for a click. Read from
 * the view the canvas reports, so it is right at any zoom.
 */
export async function mapToStage(
  page: Page,
  point: { x: number; y: number },
): Promise<{ x: number; y: number }> {
  const view = await page
    .getByTestId("board-stage")
    .evaluate(
      (host) =>
        host.querySelector<HTMLElement>(".konvajs-content")!.parentElement!
          .dataset.view!,
    );
  const [scale, left, top] = view.split(",").map(Number) as [
    number,
    number,
    number,
  ];
  return { x: left + point.x * scale, y: top + point.y * scale };
}

/** No horizontal scroll: nothing sticks out of the page. */
export async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    page:
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
    body: document.body.scrollWidth - document.body.clientWidth,
  }));
  expect(overflow.page).toBeLessThanOrEqual(0);
  expect(overflow.body).toBeLessThanOrEqual(0);
}
