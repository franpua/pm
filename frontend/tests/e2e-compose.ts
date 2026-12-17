import { execSync } from "node:child_process";
import path from "node:path";

// Proyecto Compose aislado de las pruebas E2E: nunca el de la aplicación real.
const compose =
  "docker compose -p pm-e2e -f compose.yaml -f compose.e2e.yaml";

export const runCompose = (command: string, quiet = false) =>
  execSync(`${compose} ${command}`, {
    cwd: path.resolve(__dirname, "../.."),
    stdio: quiet ? "pipe" : "inherit",
  });

// Borra la base efímera del contenedor E2E y vuelve a sembrar el tablero
// inicial. Las sesiones viven en memoria y el usuario de demostración tiene
// un id fijo, así que siguen siendo válidas. Se niega a actuar fuera de /tmp.
const resetScript = [
  "import os",
  "from pathlib import Path",
  "from app.database import initialize_database",
  "path = Path(os.environ['DATABASE_PATH'])",
  "assert path.parent == Path('/tmp'), f'Base no efímera: {path}'",
  "path.unlink(missing_ok=True)",
  "initialize_database(path)",
].join("; ");

export const resetE2EDatabase = () =>
  runCompose(
    `exec -T app uv run --no-sync python -c ${JSON.stringify(resetScript)}`,
    true
  );

// Con PLAYWRIGHT_BASE_URL se prueba un servidor existente: no se reinicia.
export const usesIsolatedContainer = !process.env.PLAYWRIGHT_BASE_URL;
