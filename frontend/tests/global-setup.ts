import type { FullConfig } from "@playwright/test";
import { runCompose as run } from "./e2e-compose";

export default async function globalSetup(config: FullConfig) {
  if (process.env.PLAYWRIGHT_BASE_URL) {
    const baseURL = config.projects[0].use.baseURL;
    const response = await fetch(new URL("/api/health", baseURL)).catch(
      () => null
    );
    if (!response?.ok) {
      throw new Error(`No hay backend en ${baseURL}.`);
    }
    return;
  }

  // Cada ejecución usa un contenedor nuevo con una base vacía.
  run("down");
  run("up --build -d --wait");
  return () => run("down");
}
