import { expect, test } from "@playwright/test";

test("la página de inicio muestra API y WebSocket en verde", async ({
  page,
}) => {
  await page.goto("/");

  const api = page.getByTestId("api-status");
  await expect(api).toHaveAttribute("data-tone", "ok");
  await expect(api).toContainText("Funciona");

  const ws = page.getByTestId("ws-status");
  await expect(ws).toHaveAttribute("data-tone", "ok");
  await expect(ws).toContainText("Conectado");
});
