import { execSync } from "node:child_process";
import path from "node:path";
import type { FullConfig } from "@playwright/test";

const compose =
  "docker compose -p pm-e2e -f compose.yaml -f compose.e2e.yaml";
const run = (command: string) =>
  execSync(`${compose} ${command}`, {
    cwd: path.resolve(__dirname, "../.."),
    stdio: "inherit",
  });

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
