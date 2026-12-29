import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const source = (name: string) =>
  readFileSync(
    new URL(`../../../packages/system-dnd5e/source/${name}`, import.meta.url),
    "utf8",
  ).trim();

test("la página de licencias se abre sin sesión y repite el aviso legal carácter a carácter", async ({
  page,
}) => {
  await page.goto("/licencias");
  await expect(page.getByRole("heading", { name: "Licencias" })).toBeVisible();

  expect(await page.getByTestId("attribution").textContent()).toBe(
    source("attribution.es.txt"),
  );
  const paragraphs = await page
    .getByTestId("legal-notice")
    .locator("p")
    .allTextContents();
  expect(paragraphs.join("\n")).toBe(source("legal-notice.es.txt"));
});

test("el pie de cualquier página enlaza a las licencias", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Licencias" }).click();
  await expect(page).toHaveURL(/\/licencias$/);
});
