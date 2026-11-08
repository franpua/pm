import { expect, test, type Page } from "@playwright/test";

const login = async (page: Page) => {
  await page.getByLabel("Usuario").fill("usuario");
  await page.getByLabel("Contraseña").fill("contraseña");
  await page.getByRole("button", { name: "Entrar" }).click();
};

test("requires login and rejects incorrect credentials", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(0);

  await page.getByLabel("Usuario").fill("usuario");
  await page.getByLabel("Contraseña").fill("incorrecta");
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page.locator('p[role="alert"]')).toHaveText(
    "El usuario o la contraseña no son correctos."
  );
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(0);
});

test("loads the kanban board", async ({ page }) => {
  await page.goto("/");
  await login(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByRole("heading", { name: "Tablero Kanban" })).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
  await expect(page.getByLabel("Nombre de la columna").nth(0)).toHaveValue(
    "Pendiente"
  );
  await expect(page.getByLabel("Nombre de la columna").nth(2)).toHaveValue(
    "En curso"
  );
  await page.reload();
  await expect(page.getByRole("heading", { name: "Tablero Kanban" })).toBeVisible();
});

test("serves Next.js JavaScript and CSS assets", async ({ page }) => {
  const assetResponses: { url: string; status: number }[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/_next/static/")) {
      assetResponses.push({ url: response.url(), status: response.status() });
    }
  });

  await page.goto("/");

  expect(assetResponses.some(({ url }) => url.endsWith(".js"))).toBe(true);
  expect(assetResponses.some(({ url }) => url.endsWith(".css"))).toBe(true);
  expect(assetResponses.filter(({ status }) => status >= 400)).toEqual([]);
});

test("adds a card to a column", async ({ page }) => {
  await page.goto("/");
  await login(page);
  const firstColumn = page.locator('[data-testid^="column-"]').first();
  await firstColumn.getByRole("button", { name: /añadir una tarjeta/i }).click();
  await firstColumn
    .getByPlaceholder("Título de la tarjeta")
    .fill("Tarjeta de prueba");
  await firstColumn.getByPlaceholder("Detalles").fill("Añadida mediante Playwright.");
  await firstColumn.getByRole("button", { name: /añadir tarjeta/i }).click();
  await expect(firstColumn.getByText("Tarjeta de prueba")).toBeVisible();
});

test("moves a card between columns", async ({ page }) => {
  await page.goto("/");
  await login(page);
  const card = page.getByTestId("card-card-1");
  const targetColumn = page.getByTestId("column-col-review");
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  await page.mouse.move(
    cardBox.x + cardBox.width / 2,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    columnBox.x + columnBox.width / 2,
    columnBox.y + 120,
    { steps: 12 }
  );
  await page.mouse.up();
  await expect(targetColumn.getByTestId("card-card-1")).toBeVisible();
});

test("logs out and keeps the board hidden after reload", async ({ page }) => {
  await page.goto("/");
  await login(page);
  await page.getByRole("button", { name: "Cerrar sesión" }).click();

  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(0);
});
