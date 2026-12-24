# Gestor de proyectos

Requiere Docker con Docker Compose v2.1 o posterior.

- macOS/Linux: `scripts/start.sh` y `scripts/stop.sh`
- Windows: `scripts\start.bat` y `scripts\stop.bat`

La aplicación se sirve en `http://localhost:8000`; la ruta de salud de la API es `/api/health`.

Para habilitar OpenRouter, copia `.env.example` a `.env` y configura `OPENROUTER_API_KEY`. Tras iniciar sesión, el panel lateral permite conversar sobre el tablero y solicitar cambios; sin clave, el resto de la aplicación sigue disponible.

Privacidad: cada mensaje del chat envía a OpenRouter el tablero abierto completo (títulos, detalles, prioridad, fechas, etiquetas, subtareas y responsables de todas las tarjetas, con su número de comentarios pero no su texto, y los nombres de usuario de quienes tienen acceso) y hasta 20 mensajes previos de la conversación. No uses el chat con información que no quieras compartir con ese servicio y con el modelo gratuito que seleccione.

Crea una cuenta desde la pantalla de acceso o entra con la de demostración, `usuario` / `contraseña`, que es administradora y puede gestionar el resto de usuarios. Sus credenciales son públicas: cambia la contraseña en "Mi cuenta" si otras personas usan la aplicación. Cada usuario puede tener varios tableros y compartirlos con otros desde el botón "Compartir"; quien tiene acceso puede cambiar tarjetas y columnas, pero solo el propietario puede renombrar, eliminar o compartir el tablero. Las tarjetas admiten etiquetas, subtareas y comentarios, y el botón "Actividad" muestra los últimos cambios del tablero y quién los hizo. "Mis tareas" reúne, por fecha límite, las tarjetas sin terminar de todos tus tableros; de los compartidos, solo las que tienes asignadas. La sesión se mantiene en una cookie `HttpOnly`.

Los datos se guardan en SQLite en `data/kanban.sqlite3`; los cambios sobreviven al reinicio del contenedor. El contenedor se ejecuta con un usuario sin privilegios (uid 1000); en Linux, `data/` debe poder escribirlo ese uid (los scripts de inicio crean la carpeta si no existe). Al arrancar, una base de una versión anterior se migra automáticamente conservando los datos; el cambio no es reversible, así que haz antes una copia del archivo si quieres poder volver a la versión anterior. Las sesiones activas de la API son en memoria y requieren volver a iniciar sesión después de reiniciar el servidor.

## Limitaciones de seguridad

La aplicación está pensada para uso local y escucha solo en `127.0.0.1`. Antes de exponerla en una red habría que resolver lo siguiente:

- El registro está abierto: cualquiera que acceda puede crear una cuenta sin privilegios.
- La cuenta de demostración es administradora y su contraseña inicial es pública.
- El login responde más rápido si el usuario no existe (no calcula el hash), lo que permite averiguar nombres de usuario por tiempo de respuesta.
- No hay límite de intentos de login.
- Una página servida en otro puerto de `localhost` puede cerrar la sesión (`POST /api/auth/logout` no lleva cuerpo y `SameSite=Lax` trata los puertos de `localhost` como el mismo sitio). El resto de rutas no se puede falsificar desde otra página.
- No se envían cabeceras de seguridad (`Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`).
- La cookie de sesión no lleva `Secure`, como corresponde a `http://localhost`; detrás de HTTPS habría que activarlo.

## Desarrollo

Las instrucciones de desarrollo y pruebas están en `backend/AGENTS.md` y `frontend/AGENTS.md`. La integración continua (`.github/workflows/ci.yml`) ejecuta en GitHub Actions ruff y pytest con cobertura en el backend; lint, tipos, pruebas unitarias con cobertura y compilación en el frontend, y las pruebas E2E en el contenedor aislado.
