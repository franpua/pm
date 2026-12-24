import { expect, test, type Page } from "@playwright/test";
import { login, resetBeforeEach } from "./support";

test.beforeEach(resetBeforeEach);

const goTo = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Principal" })
    .getByRole("button", { name, exact: true })
    .click();

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });

// Nombre único: con PLAYWRIGHT_BASE_URL la base no se reinicia.
const uniqueName = (prefix: string) => `${prefix}-${Date.now()}`;

const register = async (page: Page, username: string, password: string) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Crear una cuenta" }).click();
  await page.getByLabel("Usuario").fill(username);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByLabel("Repite la contraseña").fill(password);
  await page.getByRole("button", { name: "Registrarme" }).click();
  await expect(heading(page, "Mi tablero")).toBeVisible();
};

test("registers an isolated account and changes its password", async ({ page }) => {
  const username = uniqueName("ana");
  await register(page, username, "clave-segura");
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
  await expect(page.locator('[data-testid^="card-"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Usuarios" })).toHaveCount(0);
  // La API tampoco da acceso al tablero de otra cuenta.
  expect((await page.request.get("/api/boards/board-demo")).status()).toBe(404);
  expect((await page.request.get("/api/users")).status()).toBe(403);

  await goTo(page, "Mi cuenta");
  await page.getByLabel("Contraseña actual").fill("clave-segura");
  await page.getByLabel("Nueva contraseña", { exact: true }).fill("clave-nueva");
  await page.getByLabel("Repite la nueva contraseña").fill("clave-nueva");
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(page.getByText("Contraseña actualizada.")).toBeVisible();

  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await login(page, username, "clave-segura");
  await expect(page.locator('p[role="alert"]')).toHaveText(
    "El usuario o la contraseña no son correctos."
  );
  await page.getByLabel("Contraseña").fill("clave-nueva");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(heading(page, "Mi tablero")).toBeVisible();
});

test("creates, switches, renames, and deletes boards", async ({ page }) => {
  const name = uniqueName("Lanzamiento");
  await page.goto("/");
  await login(page);
  await goTo(page, "Tableros");
  await expect(page.getByText("2 de 8 tarjetas completadas")).toBeVisible();
  await page.getByLabel("Nombre del nuevo tablero").fill(name);
  await page.getByRole("button", { name: "Crear tablero" }).click();

  await expect(heading(page, name)).toBeVisible();
  const lastColumn = page.locator('[data-testid^="column-"]').last();
  await lastColumn.getByRole("button", { name: /añadir una tarjeta/i }).click();
  await lastColumn.getByLabel("Título de la nueva tarjeta").fill("Tarea propia");
  await lastColumn.getByRole("button", { name: "Añadir tarjeta" }).click();
  await expect(page.locator('[data-testid^="card-"]')).toHaveCount(1);
  // La recarga conserva el tablero abierto.
  await page.reload();
  await expect(heading(page, name)).toBeVisible();
  await expect(page.getByText("Tarea propia")).toBeVisible();

  await goTo(page, "Tableros");
  await expect(page.getByText("1 de 1 tarjeta completada")).toBeVisible();
  await page.getByRole("button", { name: `Renombrar ${name}` }).click();
  await page.getByLabel(`Nuevo nombre de ${name}`).fill(`${name} 2`);
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(heading(page, `${name} 2`)).toBeVisible();

  await page.getByRole("button", { name: "Abrir Tablero Kanban" }).click();
  await expect(page.getByText("Tarea propia")).toHaveCount(0);
  await expect(page.getByTestId("card-card-1")).toBeVisible();

  await goTo(page, "Tableros");
  await page.getByRole("button", { name: `Eliminar ${name} 2` }).click();
  await page
    .getByRole("dialog", { name: "Eliminar tablero" })
    .getByRole("button", { name: "Eliminar" })
    .click();
  await expect(heading(page, `${name} 2`)).toHaveCount(0);
  await expect(heading(page, "Tablero Kanban")).toBeVisible();
});

test("adds, moves, and deletes columns", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await login(page);
  const titles = page.getByLabel("Nombre de la columna");
  await expect(titles).toHaveCount(5);

  await page.getByRole("button", { name: "Editar columnas" }).click();
  const dialog = page.getByRole("dialog", { name: "Editar columnas" });
  await dialog.getByLabel("Nombre de la nueva columna").fill("Bloqueado");
  await dialog.getByRole("button", { name: "Añadir" }).click();
  await dialog.getByRole("button", { name: "Adelantar Bloqueado" }).click();
  await expect(titles.nth(4)).toHaveValue("Bloqueado");
  await expect(
    dialog.getByRole("button", { name: "Eliminar columna Hecho" })
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "Cerrar" }).click();

  await page.reload();
  await expect(titles).toHaveCount(6);
  await expect(titles.nth(4)).toHaveValue("Bloqueado");
  // Con más de cinco columnas se desplaza el tablero, no la página.
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(1280);
  await page.getByTestId("column-col-done").scrollIntoViewIfNeeded();
  await expect(page.getByTestId("column-col-done")).toBeInViewport();

  await page.getByRole("button", { name: "Editar columnas" }).click();
  await dialog.getByRole("button", { name: "Eliminar columna Bloqueado" }).click();
  await expect(titles).toHaveCount(5);
});

test("saves priority and due date, filters cards, and drags while filtering", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1200 });
  await page.goto("/");
  await login(page);
  const card = page.getByTestId("card-card-2");
  await card.getByRole("button", { name: /^Editar/ }).click();
  await card.getByLabel(/^Prioridad de/).selectOption("high");
  await card.getByLabel(/^Fecha límite de/).fill("2020-02-03");
  await card.getByRole("button", { name: "Guardar" }).click();
  await expect(card.getByText("Prioridad alta")).toBeVisible();
  await expect(card.getByText("Venció el 3 feb 2020")).toBeVisible();
  await page.reload();
  await expect(card.getByText("Venció el 3 feb 2020")).toBeVisible();

  await page.getByLabel("Solo vencidas").check();
  await expect(page.getByText("1 de 8 tarjetas", { exact: true })).toBeVisible();
  await expect(page.locator('[data-testid^="card-"]')).toHaveCount(1);

  // Se mueve la única visible a una columna que solo tiene tarjetas ocultas.
  const target = (await page.getByTestId("column-col-done").boundingBox())!;
  const source = (await card.boundingBox())!;
  await page.mouse.move(source.x + source.width / 2, source.y + 20);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + 120, { steps: 12 });
  await page.mouse.up();
  // En la última columna deja de contar como vencida.
  await expect(page.locator('[data-testid^="card-"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Quitar filtros" }).click();
  const doneCards = page
    .getByTestId("column-col-done")
    .locator('[data-testid^="card-"]');
  await expect(doneCards).toHaveCount(3);
  await expect(doneCards.nth(2)).toHaveAttribute("data-testid", "card-card-2");
  await expect(page.locator('[data-testid^="card-"]')).toHaveCount(8);
});

test("admin manages users and closes their sessions", async ({ page, browser }) => {
  const username = uniqueName("eva");
  await page.goto("/");
  await login(page);
  await goTo(page, "Usuarios");
  await page.getByLabel("Nombre de usuario").fill(username);
  await page.getByLabel("Contraseña inicial").fill("clave-segura");
  await page.getByRole("button", { name: "Crear usuario" }).click();
  const row = page.getByRole("row", { name: username });
  await expect(row).toContainText("Miembro");
  await row.getByRole("button", { name: /^Hacer administrador/ }).click();
  await expect(row).toContainText("Administrador");

  const context = await browser.newContext();
  const other = await context.newPage();
  await other.goto(page.url());
  await login(other, username, "clave-segura");
  await expect(heading(other, "Mi tablero")).toBeVisible();
  await goTo(other, "Usuarios");
  await expect(other.getByRole("row", { name: username })).toContainText("Tu cuenta");

  await row.getByRole("button", { name: /^Eliminar a/ }).click();
  await page
    .getByRole("dialog", { name: "Eliminar usuario" })
    .getByRole("button", { name: "Eliminar" })
    .click();
  await expect(row).toHaveCount(0);

  await goTo(other, "Tableros");
  await expect(heading(other, "Iniciar sesión")).toBeVisible();
  await expect(other.getByRole("status")).toContainText("La sesión ha expirado");
  await context.close();
});

test("two people work on a shared board", async ({ page, browser }) => {
  const username = uniqueName("ana");
  const context = await browser.newContext();
  const other = await context.newPage();
  await other.goto(test.info().project.use.baseURL!);
  await register(other, username, "clave-segura");

  // Reloj controlado: adelanta la actualización periódica sin esperarla.
  await page.clock.install();
  await page.goto("/");
  await login(page);
  await page.getByRole("button", { name: "Compartir" }).click();
  const dialog = page.getByRole("dialog", { name: "Compartir tablero" });
  await dialog.getByLabel("Usuario con quien compartir").fill(username);
  await dialog.getByRole("button", { name: "Añadir" }).click();
  await expect(dialog.getByRole("button", { name: `Retirar a ${username}` })).toBeVisible();
  await dialog.getByRole("button", { name: "Cerrar" }).click();

  const card = page.getByTestId("card-card-1");
  await card.getByRole("button", { name: /^Editar/ }).click();
  await card.getByLabel(/^Responsable de/).selectOption({ label: username });
  await card.getByRole("button", { name: "Guardar" }).click();
  await expect(card.getByTitle(`Responsable: ${username}`)).toBeVisible();

  await goTo(other, "Tableros");
  await expect(other.getByText("Compartido por usuario")).toBeVisible();
  await other.getByRole("button", { name: "Abrir Tablero Kanban" }).click();
  await other.getByLabel("Filtrar por responsable").selectOption({ label: username });
  await expect(other.locator('[data-testid^="card-"]')).toHaveCount(1);
  await other.getByRole("button", { name: "Quitar filtros" }).click();
  const column = other.getByTestId("column-col-review");
  await column.getByRole("button", { name: /añadir una tarjeta/i }).click();
  await column.getByLabel("Título de la nueva tarjeta").fill("Tarea compartida");
  await column.getByRole("button", { name: "Añadir tarjeta" }).click();

  await expect(column.getByText("Tarea compartida")).toBeVisible();

  // El cambio llega a la otra persona sin recargar.
  await page.clock.fastForward(10_000);
  await expect(page.getByText("Tarea compartida")).toBeVisible();

  await goTo(other, "Tableros");
  await other.getByRole("button", { name: "Abandonar Tablero Kanban" }).click();
  await other
    .getByRole("dialog", { name: "Abandonar tablero" })
    .getByRole("button", { name: "Abandonar" })
    .click();
  await expect(other.getByText("Compartido por usuario")).toHaveCount(0);
  await page.clock.fastForward(10_000);
  await expect(card.getByTitle(`Responsable: ${username}`)).toHaveCount(0);
  await context.close();
});

test("labels, comments, and activity of a shared board", async ({ page, browser }) => {
  const username = uniqueName("ana");
  const context = await browser.newContext();
  const other = await context.newPage();
  await other.goto(test.info().project.use.baseURL!);
  await register(other, username, "clave-segura");

  await page.clock.install();
  await page.goto("/");
  await login(page);
  await expect(heading(page, "Tablero Kanban")).toBeVisible();
  const shared = await page.request.post("/api/boards/board-demo/members", {
    data: { username },
  });
  expect(shared.status()).toBe(201);
  await page.reload();

  const card = page.getByTestId("card-card-1");
  await card.getByRole("button", { name: /^Editar/ }).click();
  await card.getByLabel(/^Etiquetas de/).fill("Web, Prioritario");
  await card.getByRole("button", { name: "Guardar" }).click();
  await expect(card.getByTitle("Etiqueta: prioritario")).toBeVisible();
  await page.getByLabel("Filtrar por etiqueta").selectOption("web");
  await expect(page.locator('[data-testid^="card-"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Quitar filtros" }).click();

  await card.getByRole("button", { name: /^Subtareas y comentarios de/ }).click();
  const dialog = page.getByRole("dialog", { name: "Subtareas y comentarios" });
  await dialog.getByLabel("Nuevo comentario").fill("¿Lo revisas?");
  await dialog.getByRole("button", { name: "Comentar" }).click();
  await expect(dialog.getByRole("listitem")).toHaveCount(1);

  await goTo(other, "Tableros");
  await other.getByRole("button", { name: "Abrir Tablero Kanban" }).click();
  const otherCard = other.getByTestId("card-card-1");
  await otherCard.getByRole("button", { name: /^Subtareas y comentarios de .* \(1\)$/ }).click();
  const otherDialog = other.getByRole("dialog", { name: "Subtareas y comentarios" });
  await expect(otherDialog.getByText("¿Lo revisas?")).toBeVisible();
  // Un miembro no puede eliminar los comentarios de los demás.
  await expect(otherDialog.getByRole("button", { name: /^Eliminar/ })).toHaveCount(0);
  await otherDialog.getByLabel("Nuevo comentario").fill("Hecho");
  await otherDialog.getByRole("button", { name: "Comentar" }).click();
  await expect(otherDialog.getByRole("listitem")).toHaveCount(2);

  // La respuesta llega al diálogo abierto sin recargar.
  await page.clock.fastForward(10_000);
  await expect(dialog.getByRole("listitem")).toHaveCount(2);
  await dialog
    .getByRole("button", { name: `Eliminar comentario de ${username}` })
    .click();
  await page
    .getByRole("dialog", { name: "Eliminar comentario" })
    .getByRole("button", { name: "Eliminar" })
    .click();
  await expect(dialog.getByRole("listitem")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Cerrar" }).click();

  await page.getByRole("button", { name: "Actividad" }).click();
  const entries = page.getByRole("dialog", { name: "Actividad" }).getByRole("listitem");
  await expect(entries.nth(0)).toContainText("usuario eliminó un comentario en");
  await expect(entries.nth(1)).toContainText(`${username} comentó en`);
  await expect(entries.nth(3)).toContainText("usuario cambió las etiquetas de");
  await context.close();
});

test("splits a card into subtasks and keeps their progress", async ({ page }) => {
  await page.goto("/");
  await login(page);
  const card = page.getByTestId("card-card-1");
  await card.getByRole("button", { name: /^Subtareas y comentarios de/ }).click();
  const dialog = page.getByRole("dialog", { name: "Subtareas y comentarios" });
  const input = dialog.getByLabel("Nueva subtarea");
  for (const [index, title] of ["Reunir datos", "Redactar"].entries()) {
    await input.fill(title);
    await input.press("Enter");
    await expect(dialog.getByRole("checkbox")).toHaveCount(index + 1);
    await expect(input).toHaveValue("");
  }
  // click y no check: la casilla se marca cuando responde el servidor.
  await dialog.getByRole("checkbox", { name: "Reunir datos" }).click();
  await expect(card.getByText("1 de 2 subtareas")).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: "Reunir datos" })).toBeChecked();

  await page.reload();
  await expect(card.getByText("1 de 2 subtareas")).toBeVisible();
  await card.getByRole("button", { name: /^Subtareas y comentarios de/ }).click();
  await dialog.getByRole("button", { name: "Eliminar subtarea Redactar" }).click();
  await expect(card.getByText("1 de 1 subtarea")).toBeVisible();

  // Con las listas llenas, los botones siguen a la vista en una pantalla baja.
  const url = "/api/boards/board-demo/cards/card-1";
  for (let index = 0; index < 8; index += 1) {
    await page.request.post(`${url}/subtasks`, { data: { title: `Paso ${index}` } });
    await page.request.post(`${url}/comments`, { data: { body: `Nota ${index}` } });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.reload();
  await card.getByRole("button", { name: /^Subtareas y comentarios de/ }).click();
  await expect(dialog.getByText("Nota 7")).toBeAttached();
  await expect(
    dialog.getByRole("button", { name: "Comentar", exact: true })
  ).toBeInViewport({ ratio: 1 });
});

test("gathers pending work from several boards and opens a card", async ({ page }) => {
  await page.goto("/");
  await login(page);
  await goTo(page, "Tableros");
  const boardName = uniqueName("Casa");
  await page.getByLabel("Nombre del nuevo tablero").fill(boardName);
  await page.getByRole("button", { name: "Crear tablero" }).click();
  await expect(heading(page, boardName)).toBeVisible();
  const column = page.locator('[data-testid^="column-"]').first();
  await column.getByRole("button", { name: /añadir una tarjeta/i }).click();
  await column.getByLabel("Título de la nueva tarjeta").fill("Pagar la luz");
  await column.getByLabel("Fecha límite de la nueva tarjeta").fill("2020-01-01");
  await column.getByRole("button", { name: "Añadir tarjeta" }).click();
  await expect(column.getByText("Pagar la luz")).toBeVisible();

  await goTo(page, "Mis tareas");
  await expect(page.getByRole("region", { name: "Vencidas" })).toContainText(boardName);
  // Seis de las ocho tarjetas de ejemplo están sin terminar.
  await expect(
    page.getByRole("region", { name: "Sin fecha" }).getByRole("listitem")
  ).toHaveCount(6);
  await page.getByRole("button", { name: "Abrir Pagar la luz" }).click();
  await expect(heading(page, boardName)).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "Subtareas y comentarios" });
  await expect(dialog).toContainText("Pagar la luz");
  await dialog.getByRole("button", { name: "Cerrar" }).click();

  await column.getByRole("button", { name: /^Eliminar Pagar/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Eliminar" }).click();
  await expect(column.getByText("Pagar la luz")).toHaveCount(0);
  await goTo(page, "Mis tareas");
  await expect(page.getByRole("region", { name: "Sin fecha" })).toBeVisible();
  await expect(page.getByText("Pagar la luz")).toHaveCount(0);
});
