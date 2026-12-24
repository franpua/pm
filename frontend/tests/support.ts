import type { Page } from "@playwright/test";
import { resetE2EDatabase, usesIsolatedContainer } from "./e2e-compose";

// Cada prueba parte del tablero inicial, así no dependen del orden.
export const resetBeforeEach = () => {
  if (usesIsolatedContainer) {
    resetE2EDatabase();
  }
};

export const login = async (
  page: Page,
  username = "usuario",
  password = "contraseña"
) => {
  await page.getByLabel("Usuario").fill(username);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
};
