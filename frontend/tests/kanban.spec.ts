import { expect, test, type Page } from "@playwright/test";
import { resetE2EDatabase, usesIsolatedContainer } from "./e2e-compose";

// Cada prueba parte del tablero inicial, así no dependen del orden.
test.beforeEach(() => {
  if (usesIsolatedContainer) {
    resetE2EDatabase();
  }
});

const login = async (page: Page) => {
  await page.getByLabel("Usuario").fill("usuario");
  await page.getByLabel("Contraseña").fill("contraseña");
  await page.getByRole("button", { name: "Entrar" }).click();
};

// Antes de arrastrar: sin cambios guardándose (el arrastre está bloqueado
// mientras tanto) y dos fotogramas para que dnd-kit procese el último render.
const waitForBoardIdle = async (page: Page) => {
  await expect(page.getByText("Guardando cambios...")).toBeHidden();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );
};

const dragCardTo = async (
  page: Page,
  cardId: string,
  targetCardId: string,
  verticalPosition: "top" | "bottom",
  { waitForIdle = true } = {}
) => {
  if (waitForIdle) {
    await waitForBoardIdle(page);
  }
  const card = page.getByTestId(`card-${cardId}`);
  const target = page.getByTestId(`card-${targetCardId}`);
  await card.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  const cardBox = await card.boundingBox();
  const targetBox = await target.boundingBox();
  if (!cardBox || !targetBox) {
    throw new Error("Unable to resolve card drag coordinates.");
  }

  await page.mouse.move(
    cardBox.x + cardBox.width / 2,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    targetBox.x + targetBox.width / 2,
    verticalPosition === "top"
      ? targetBox.y + targetBox.height * 0.2
      : targetBox.y + targetBox.height * 0.8,
    { steps: 12 }
  );
  await page.mouse.up();
};

const dragCardToEmptyColumn = async (
  page: Page,
  cardId: string,
  columnId: string
) => {
  await waitForBoardIdle(page);
  const card = page.getByTestId(`card-${cardId}`);
  const column = page.getByTestId(`column-${columnId}`);
  await card.scrollIntoViewIfNeeded();
  await column.scrollIntoViewIfNeeded();
  const cardBox = await card.boundingBox();
  const columnBox = await column.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve empty-column drag coordinates.");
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
};

const expectColumnCards = async (
  page: Page,
  columnId: string,
  cardIds: string[]
) => {
  const cards = page
    .getByTestId(`column-${columnId}`)
    .locator('[data-testid^="card-"]');
  await expect(cards).toHaveCount(cardIds.length);
  for (const [index, cardId] of cardIds.entries()) {
    await expect(cards.nth(index)).toHaveAttribute("data-testid", `card-${cardId}`);
  }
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
  const sessionCookie = (await page.context().cookies()).find(
    ({ name }) => name === "pm_session"
  );
  expect(sessionCookie?.httpOnly).toBe(true);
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

test("persists card creation, editing, movement, and deletion", async ({ page }) => {
  await page.goto("/");
  await login(page);
  const firstColumn = page.locator('[data-testid^="column-"]').first();
  const title = `Tarea de prueba ${Date.now()}`;
  const updatedTitle = `${title} actualizada`;
  await firstColumn.getByRole("button", { name: /añadir una tarjeta/i }).click();
  await firstColumn.getByPlaceholder("Título de la tarjeta").fill(title);
  await firstColumn
    .getByPlaceholder("Detalles")
    .fill("Añadida mediante Playwright.");
  await firstColumn.getByRole("button", { name: /añadir tarjeta/i }).click();
  await expect(firstColumn.getByText(title)).toBeVisible();
  await page.reload();
  await expect(firstColumn.getByText(title)).toBeVisible();

  const card = page.locator('[data-testid^="card-"]').filter({ hasText: title });
  await card.getByRole("button", { name: `Editar ${title}` }).click();
  const titleEditor = page.getByRole("textbox", { name: `Título de ${title}` });
  await titleEditor.fill(updatedTitle);
  await titleEditor
    .locator("xpath=ancestor::article")
    .getByRole("button", { name: "Guardar" })
    .click();
  await expect(
    page.locator('[data-testid^="card-"]').filter({ hasText: updatedTitle })
  ).toBeVisible();
  await page.reload();

  const updatedCard = page
    .locator('[data-testid^="card-"]')
    .filter({ hasText: updatedTitle });
  await updatedCard.scrollIntoViewIfNeeded();
  const targetColumn = page.getByTestId("column-col-review");
  await targetColumn.scrollIntoViewIfNeeded();
  const cardBox = await updatedCard.boundingBox();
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
    columnBox.y + 100,
    { steps: 12 }
  );
  await page.mouse.up();
  await expect(targetColumn.getByText(updatedTitle)).toBeVisible();
  await page.reload();
  await expect(
    page.getByTestId("column-col-review").getByText(updatedTitle)
  ).toBeVisible();
  const movedCard = page
    .locator('[data-testid^="card-"]')
    .filter({ hasText: updatedTitle });
  const deleteButton = movedCard.getByRole("button", {
    name: `Eliminar ${updatedTitle}`,
  });
  await deleteButton.click();
  const dialog = page.getByRole("dialog", { name: "Eliminar tarjeta" });
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();
  await expect(deleteButton).toBeFocused();
  await deleteButton.click();
  await dialog.getByRole("button", { name: "Eliminar" }).click();
  await expect(movedCard).toHaveCount(0);
});

test("reorders cards vertically and inserts between cards in another column", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1200 });
  await page.goto("/");
  await login(page);

  await dragCardTo(page, "card-1", "card-2", "bottom");
  await expect(
    page.getByTestId("column-col-backlog").locator('[data-testid^="card-"]').nth(0)
  ).toHaveAttribute("data-testid", "card-card-2");
  await expect(
    page.getByTestId("column-col-backlog").locator('[data-testid^="card-"]').nth(1)
  ).toHaveAttribute("data-testid", "card-card-1");

  await dragCardTo(page, "card-3", "card-1", "bottom");
  const backlogCards = page
    .getByTestId("column-col-backlog")
    .locator('[data-testid^="card-"]');
  await expect(backlogCards.nth(0)).toHaveAttribute("data-testid", "card-card-2");
  await expect(backlogCards.nth(1)).toHaveAttribute("data-testid", "card-card-1");
  await expect(backlogCards.nth(2)).toHaveAttribute("data-testid", "card-card-3");

  await dragCardTo(page, "card-1", "card-2", "top");
  await expect(backlogCards.nth(0)).toHaveAttribute("data-testid", "card-card-1");
  await expect(backlogCards.nth(1)).toHaveAttribute("data-testid", "card-card-2");
  await page.reload();
  const persistedBacklogCards = page
    .getByTestId("column-col-backlog")
    .locator('[data-testid^="card-"]');
  await expect(persistedBacklogCards.nth(0)).toHaveAttribute(
    "data-testid",
    "card-card-1"
  );
  await expect(persistedBacklogCards.nth(1)).toHaveAttribute(
    "data-testid",
    "card-card-2"
  );
  await expect(persistedBacklogCards.nth(2)).toHaveAttribute(
    "data-testid",
    "card-card-3"
  );

  await dragCardToEmptyColumn(page, "card-3", "col-discovery");
  await expectColumnCards(page, "col-backlog", ["card-1", "card-2"]);
  await expectColumnCards(page, "col-discovery", ["card-3"]);
  await dragCardTo(page, "card-1", "card-2", "bottom");
  await expectColumnCards(page, "col-backlog", ["card-2", "card-1"]);
  await expectColumnCards(page, "col-discovery", ["card-3"]);
  await expectColumnCards(page, "col-progress", ["card-4", "card-5"]);
  await expectColumnCards(page, "col-done", ["card-7", "card-8"]);
});

test("keeps all cards when repeatedly moving them between columns", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1200 });
  await page.goto("/");
  await login(page);

  await dragCardTo(page, "card-1", "card-7", "bottom");
  await expectColumnCards(page, "col-backlog", ["card-2"]);
  await expectColumnCards(page, "col-done", ["card-7", "card-1", "card-8"]);

  await dragCardTo(page, "card-3", "card-5", "bottom");
  await expectColumnCards(page, "col-discovery", []);
  await expectColumnCards(page, "col-progress", [
    "card-4",
    "card-5",
    "card-3",
  ]);

  await dragCardTo(page, "card-2", "card-4", "top");
  await expectColumnCards(page, "col-backlog", []);
  await expectColumnCards(page, "col-progress", [
    "card-2",
    "card-4",
    "card-5",
    "card-3",
  ]);

  const boardCards = page.locator('[data-testid^="card-"]');
  await expect(boardCards).toHaveCount(8);
  await page.reload();
  await expectColumnCards(page, "col-backlog", []);
  await expectColumnCards(page, "col-discovery", []);
  await expectColumnCards(page, "col-progress", [
    "card-2",
    "card-4",
    "card-5",
    "card-3",
  ]);
  await expectColumnCards(page, "col-review", ["card-6"]);
  await expectColumnCards(page, "col-done", ["card-7", "card-1", "card-8"]);
  await expect(page.locator('[data-testid^="card-"]')).toHaveCount(8);

  await dragCardToEmptyColumn(page, "card-2", "col-backlog");
  await expectColumnCards(page, "col-backlog", ["card-2"]);
  await dragCardToEmptyColumn(page, "card-3", "col-discovery");
  await expectColumnCards(page, "col-discovery", ["card-3"]);
  await dragCardTo(page, "card-1", "card-2", "bottom");
  await expectColumnCards(page, "col-backlog", ["card-2", "card-1"]);
  await expectColumnCards(page, "col-discovery", ["card-3"]);
  await expectColumnCards(page, "col-progress", ["card-4", "card-5"]);
  await expectColumnCards(page, "col-review", ["card-6"]);
  await expectColumnCards(page, "col-done", ["card-7", "card-8"]);
});

test("persists and restores a renamed column", async ({ page }) => {
  await page.goto("/");
  await login(page);
  const titleInput = page.getByLabel("Nombre de la columna").first();
  const originalTitle = await titleInput.inputValue();
  const temporaryTitle = `Columna de prueba ${Date.now()}`;
  await titleInput.fill(temporaryTitle);
  await titleInput.press("Enter");
  await expect(titleInput).toHaveValue(temporaryTitle);
  await page.reload();
  await expect(page.getByLabel("Nombre de la columna").first()).toHaveValue(
    temporaryTitle
  );
  await page.getByLabel("Nombre de la columna").first().fill(originalTitle);
  await page.getByLabel("Nombre de la columna").first().press("Enter");
  await expect(page.getByLabel("Nombre de la columna").first()).toHaveValue(
    originalTitle
  );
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

test("sends chat messages, applies the returned board, and keeps context", async ({
  page,
}) => {
  type BoardSnapshot = {
    columns: { id: string; title: string; cardIds: string[] }[];
    cards: Record<string, { id: string; title: string; details: string }>;
  };
  let boardSnapshot: BoardSnapshot | null = null;
  const chatRequests: { message: string; history: unknown[] }[] = [];

  await page.route("**/api/board", async (route) => {
    if (boardSnapshot) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(boardSnapshot),
      });
      return;
    }
    await route.continue();
  });
  await page.route("**/api/chat", async (route) => {
    const request = route.request().postDataJSON() as {
      message: string;
      history: unknown[];
    };
    chatRequests.push(request);
    if (!boardSnapshot) {
      const response = await page.request.get("/api/board");
      if (!response.ok()) {
        throw new Error("Unable to load the board for the chat mock.");
      }
      boardSnapshot = (await response.json()) as BoardSnapshot;
    }

    let reply: string;
    if (request.message === "Crea una tarea desde el chat") {
      const cardId = "card-from-chat";
      boardSnapshot.cards[cardId] = {
        id: cardId,
        title: "Tarea creada desde el chat",
        details: "Persistida por la respuesta simulada.",
      };
      boardSnapshot.columns[0].cardIds.push(cardId);
      reply = "He creado la tarea.";
    } else {
      reply = "No hacen falta más cambios.";
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ reply, board: boardSnapshot }),
    });
  });

  await page.goto("/");
  await login(page);
  const chat = page.getByRole("complementary", { name: "Chat con IA" });
  await expect(chat).toBeVisible();
  const input = chat.getByRole("textbox", { name: "Tu mensaje" });
  await input.fill("Crea una tarea desde el chat");
  await chat.getByRole("button", { name: "Enviar mensaje" }).click();

  await expect(chat.getByText("He creado la tarea.")).toBeVisible();
  await expect(page.getByText("Tarea creada desde el chat")).toBeVisible();
  await expect(input).toHaveValue("");

  await input.fill("¿Qué acabas de hacer?");
  await input.press("Enter");
  await expect(chat.getByText("No hacen falta más cambios.")).toBeVisible();
  expect(chatRequests).toEqual([
    { message: "Crea una tarea desde el chat", history: [] },
    {
      message: "¿Qué acabas de hacer?",
      history: [
        { role: "user", content: "Crea una tarea desde el chat" },
        { role: "assistant", content: "He creado la tarea." },
      ],
    },
  ]);
  await expect(page.getByText("Tarea creada desde el chat")).toBeVisible();
});

test("does not start a new drag while a move is still being saved", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1200 });
  await page.goto("/");
  await login(page);

  const backlogCards = page
    .getByTestId("column-col-backlog")
    .locator('[data-testid^="card-"]');
  await expect(backlogCards).toHaveCount(2);
  const first = (await backlogCards.nth(0).getAttribute("data-testid"))!.slice(5);
  const second = (await backlogCards.nth(1).getAttribute("data-testid"))!.slice(5);

  let releaseMove = () => {};
  const moveReleased = new Promise<void>((resolve) => {
    releaseMove = resolve;
  });
  const moveRequests: string[] = [];
  await page.route("**/api/cards/*/position", async (route) => {
    moveRequests.push(route.request().url());
    await moveReleased;
    await route.continue();
  });

  await dragCardTo(page, first, second, "bottom");
  await expect(page.getByText("Guardando cambios...")).toBeVisible();
  // Este arrastre ocurre a propósito mientras se guarda el anterior.
  await dragCardTo(page, second, first, "top", { waitForIdle: false });
  releaseMove();

  await expect(page.getByText("Guardando cambios...")).toBeHidden();
  expect(moveRequests).toHaveLength(1);
  await expectColumnCards(page, "col-backlog", [second, first]);
});

test("moves cards with the keyboard and labels the new card form", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1200 });
  await page.goto("/");
  await login(page);

  const columnCards = async (columnId: string) =>
    page
      .getByTestId(`column-${columnId}`)
      .locator('[data-testid^="card-"]')
      .evaluateAll((cards) =>
        cards.map((card) => card.getAttribute("data-testid")!.slice(5))
      );
  await expect(
    page.getByTestId("column-col-backlog").locator('[data-testid^="card-"]')
  ).toHaveCount(2);
  const [first, second] = await columnCards("col-backlog");
  const titleOf = (cardId: string) =>
    page.getByTestId(`card-${cardId}`).getByRole("heading").textContent();
  const firstTitle = await titleOf(first);
  const secondTitle = await titleOf(second);
  // Región en vivo de dnd-kit: soltar solo cuando ya ha registrado el destino.
  const announcement = page.locator('[id^="DndLiveRegion"]');
  // Tras levantar, dnd-kit mide las tarjetas en los fotogramas siguientes.
  const pickUp = async () => {
    await page.keyboard.press("Space");
    await expect(announcement).toContainText(`${firstTitle} sobre ${firstTitle}`);
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        )
    );
  };

  const handle = page.getByRole("button", { name: `Mover ${firstTitle}` });
  await handle.focus();
  await pickUp();
  await page.keyboard.press("ArrowDown");
  await expect(announcement).toContainText(`sobre ${secondTitle}`);
  await page.keyboard.press("Space");
  await expectColumnCards(page, "col-backlog", [second, first]);
  await expect(handle).toBeFocused();

  await pickUp();
  await page.keyboard.press("Escape");
  await expect(announcement).toContainText(`Movimiento de ${firstTitle} cancelado.`);
  await expectColumnCards(page, "col-backlog", [second, first]);

  const nextColumnBefore = await columnCards("col-discovery");
  await pickUp();
  await page.keyboard.press("ArrowRight");
  await expect(announcement).toContainText("en la columna Análisis");
  await page.keyboard.press("Space");
  await expect(page.getByTestId("column-col-discovery").getByTestId(`card-${first}`)).toBeVisible();
  expect(await columnCards("col-discovery")).toHaveLength(nextColumnBefore.length + 1);
  await expectColumnCards(page, "col-backlog", [second]);

  const backlog = page.getByTestId("column-col-backlog");
  await backlog.getByRole("button", { name: /añadir una tarjeta/i }).click();
  await expect(backlog.getByLabel("Título de la nueva tarjeta")).toBeVisible();
  await expect(backlog.getByLabel("Detalles de la nueva tarjeta")).toBeVisible();
});

test("keeps the chat panel within the viewport and scrolls to the last message", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.route("**/api/chat", async (route) => {
    const board = await (await page.request.get("/api/board")).json();
    await route.fulfill({
      json: { reply: "Respuesta larga del asistente. ".repeat(20), board },
    });
  });
  await page.goto("/");
  await login(page);

  const chat = page.getByRole("complementary", { name: "Chat con IA" });
  const input = chat.getByRole("textbox", { name: "Tu mensaje" });
  // Se enfoca una sola vez: el campo debe conservar el foco tras cada envío.
  await input.focus();
  for (let index = 0; index < 8; index += 1) {
    await page.keyboard.type(`Mensaje ${index}`);
    await page.keyboard.press("Enter");
    await expect(chat.getByText(`Mensaje ${index}`, { exact: true })).toBeVisible();
    await expect(input).toBeFocused();
    await expect(input).toBeEditable();
    await expect(input).toHaveValue("");
  }

  const chatBox = await chat.boundingBox();
  expect(chatBox!.height).toBeLessThanOrEqual(1000);
  const log = chat.getByRole("log");
  await expect
    .poll(() =>
      log.evaluate((element) =>
        Math.round(element.scrollHeight - element.clientHeight - element.scrollTop)
      )
    )
    .toBeLessThanOrEqual(1);
  expect(await log.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
});

for (const { width, height } of [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`shows all columns and the chat side by side at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await login(page);

    await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
    for (const column of await page.locator('[data-testid^="column-"]').all()) {
      await expect(column).toBeInViewport();
    }
    const lastColumn = (await page.getByTestId("column-col-done").boundingBox())!;
    const chat = (await page
      .getByRole("complementary", { name: "Chat con IA" })
      .boundingBox())!;
    expect(chat.x).toBeGreaterThanOrEqual(lastColumn.x + lastColumn.width);
    expect(chat.x + chat.width).toBeLessThanOrEqual(width);
    expect(chat.y + chat.height).toBeLessThanOrEqual(height);
  });
}

test("scrolls the columns, not the page, on a phone in landscape", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  await login(page);

  const lastColumn = page.getByTestId("column-col-done");
  await expect(lastColumn).not.toBeInViewport();
  await lastColumn.scrollIntoViewIfNeeded();
  await expect(lastColumn).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(844);
});

test("shows browser-provided messages in Spanish", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar" }).click();
  const username = page.getByLabel("Usuario");
  const validationMessage = () =>
    username.evaluate((input: HTMLInputElement) => input.validationMessage);
  expect(await validationMessage()).toBe("Completa este campo.");
  await username.fill("usuario");
  expect(await validationMessage()).toBe("");

  await page.goto("/no-existe");
  await expect(
    page.getByRole("heading", { name: "Página no encontrada" })
  ).toBeVisible();
});
