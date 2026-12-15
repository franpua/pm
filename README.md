# Gestor de proyectos

Requiere Docker con Docker Compose v2.1 o posterior.

- macOS/Linux: `scripts/start.sh` y `scripts/stop.sh`
- Windows: `scripts\start.bat` y `scripts\stop.bat`

La aplicación se sirve en `http://localhost:8000`; la ruta de salud de la API es `/api/health`.

Para habilitar OpenRouter, copia `.env.example` a `.env` y configura `OPENROUTER_API_KEY`. Tras iniciar sesión, el panel lateral permite conversar sobre el tablero y solicitar cambios; sin clave, el resto de la aplicación sigue disponible.

Privacidad: cada mensaje del chat envía a OpenRouter el tablero completo (títulos y detalles de todas las tarjetas) y hasta 20 mensajes previos de la conversación. No uses el chat con información que no quieras compartir con ese servicio y con el modelo gratuito que seleccione.

Inicia sesión con `usuario` / `contraseña`. El backend verifica las credenciales y mantiene la sesión en una cookie `HttpOnly`; esta cuenta es solo para uso local y no está diseñada como autenticación de producción.

El tablero se guarda en SQLite en `data/kanban.sqlite3`; los cambios sobreviven al reinicio del contenedor. El contenedor se ejecuta con un usuario sin privilegios (uid 1000); en Linux, `data/` debe poder escribirlo ese uid (los scripts de inicio crean la carpeta si no existe). Las sesiones activas de la API son en memoria y requieren volver a iniciar sesión después de reiniciar el servidor.
