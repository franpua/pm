# Gestor de proyectos

Requiere Docker con Docker Compose v2.1 o posterior.

- macOS/Linux: `scripts/start.sh` y `scripts/stop.sh`
- Windows: `scripts\start.bat` y `scripts\stop.bat`

La aplicación se sirve en `http://localhost:8000`; la ruta de salud de la API es `/api/health`.

Para habilitar OpenRouter, copia `.env.example` a `.env` y configura `OPENROUTER_API_KEY`. Tras iniciar sesión, el panel lateral permite conversar sobre el tablero y solicitar cambios; sin clave, el resto de la aplicación sigue disponible.

Privacidad: cada mensaje del chat envía a OpenRouter el tablero completo (títulos y detalles de todas las tarjetas) y hasta 20 mensajes previos de la conversación. No uses el chat con información que no quieras compartir con ese servicio y con el modelo gratuito que seleccione.

Inicia sesión con `usuario` / `contraseña`. El backend verifica las credenciales y mantiene la sesión en una cookie `HttpOnly`; esta cuenta es solo para uso local y no está diseñada como autenticación de producción.

El tablero se guarda en SQLite en `data/kanban.sqlite3`; los cambios sobreviven al reinicio del contenedor. El contenedor se ejecuta con un usuario sin privilegios (uid 1000); en Linux, `data/` debe poder escribirlo ese uid (los scripts de inicio crean la carpeta si no existe). Las sesiones activas de la API son en memoria y requieren volver a iniciar sesión después de reiniciar el servidor.

## Limitaciones de seguridad

La aplicación es un MVP para un solo usuario y escucha solo en `127.0.0.1`. En ese uso no hay riesgos relevantes, pero antes de exponerla en una red habría que resolver lo siguiente:

- El login responde más rápido si el usuario no existe (no calcula el hash), lo que permite averiguar nombres de usuario por tiempo de respuesta.
- No hay límite de intentos de login.
- Una página servida en otro puerto de `localhost` puede cerrar la sesión (`POST /api/auth/logout` no lleva cuerpo y `SameSite=Lax` trata los puertos de `localhost` como el mismo sitio). El resto de rutas no se puede falsificar desde otra página.
- No se envían cabeceras de seguridad (`Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`).
- La cookie de sesión no lleva `Secure`, como corresponde a `http://localhost`; detrás de HTTPS habría que activarlo.

## Desarrollo

Las instrucciones de desarrollo y pruebas están en `backend/AGENTS.md` y `frontend/AGENTS.md`. La integración continua (`.github/workflows/ci.yml`) ejecuta en GitHub Actions ruff y pytest en el backend; lint, tipos, pruebas unitarias y compilación en el frontend, y las pruebas E2E en el contenedor aislado.
