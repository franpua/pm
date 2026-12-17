# Revisión de código

Fecha: 15 de diciembre de 2026

Alcance: revisión exhaustiva de todo el repositorio en el commit `7779588` más los pasos 13 y 14 ya confirmados: backend FastAPI (`backend/app/`), frontend Next.js (`frontend/src/`), pruebas (pytest, Vitest y Playwright), Docker y Compose, scripts y documentación. Se excluyen `node_modules`, `.venv`, `frontend/out`, `frontend/.next` y demás artefactos generados.

Esta revisión sustituye a la del 19 de noviembre de 2026 (disponible en el historial de git). Sus 14 hallazgos están resueltos; el resumen está en la sección final.

## Estado general

El MVP está completo y en buen estado. La separación entre persistencia (`database.py`), validación del chat (`chat.py`), cliente de OpenRouter (`openrouter.py`) y rutas (`main.py`) es clara; todas las escrituras son atómicas; el servidor es la única fuente de verdad y las acciones de la IA se validan contra el tablero antes de aplicarse. La cobertura de pruebas es buena en las tres capas y todas pasan.

No hay fallos graves. Lo más relevante es una condición de carrera en las sesiones introducida al añadir su caducidad (hallazgo 1) y la versión de Next.js, con avisos de seguridad que, por la exportación estática, afectan sobre todo al entorno de desarrollo (hallazgo 2).

## Verificación ejecutada

| Comprobación | Resultado |
| --- | --- |
| `uv run pytest` (backend) | 32 pruebas correctas; 1 aviso de obsolescencia de Starlette (resuelto en el hallazgo 9) |
| `npm run lint` (frontend) | Sin errores ni avisos |
| `npx tsc --noEmit` (frontend) | Sin errores |
| `npm run test:unit` (frontend) | 21 pruebas correctas |
| `npm run build` (frontend) | Compilación y exportación estática correctas |
| `npm run test:e2e` (contenedor aislado) | 12 pruebas correctas |
| `uvx ruff check` (backend, reglas E, F, B, UP, SIM, ASYNC, S) | 3 avisos: contraseña de demostración (esperado), SQL construido con f-string (hallazgo 8) e import de `typing.Iterator` (hallazgo 13) |
| `npm audit --omit=dev` | 4 avisos: `next` (crítico), `postcss` y `sharp` (altos, dependencias de `next`), `baseline-browser-mapping` (moderado) |
| Petición con cuerpo JSON y `Content-Type: text/plain` | 422: FastAPI no acepta el cuerpo, así que las rutas JSON no son falsificables desde otro origen |
| Respuesta 422 de Pydantic | `detail` es una lista, no un texto (hallazgo 4) |

## Resumen de hallazgos

| # | Severidad | Área | Hallazgo |
| --- | --- | --- | --- |
| 1 | Media (resuelto) | Sesiones | Condición de carrera entre hilos al eliminar sesiones caducadas: puede producir un 500 (`KeyError` o `RuntimeError`). |
| 2 | Media (resuelto) | Dependencias | `next` 16.1.6 tiene avisos críticos y altos; hay corrección compatible (16.5.1). |
| 3 | Baja (resuelto) | Backend | `POST /api/chat` es asíncrona y ejecuta SQLite síncrono en el bucle de eventos. |
| 4 | Baja (resuelto) | Frontend | Los errores 422 de Pydantic se muestran como "[object Object]". |
| 5 | Baja (resuelto) | Accesibilidad | El campo del chat se deshabilita al enviar y pierde el foco. |
| 6 | Baja (resuelto) | Frontend | Las operaciones en cola tras cerrar sesión muestran "La sesión ha expirado". |
| 7 | Baja (resuelto) | UX | El arrastre queda bloqueado sin explicación mientras el chat espera respuesta (hasta 30 s). |
| 8 | Baja (resuelto) | Backend | `update_card` construye el SQL con los nombres de campo mediante f-string. |
| 9 | Baja (resuelto) | Entorno | Las pruebas locales usan Python 3.15 y el contenedor 3.13; `TestClient` avisa de una dependencia obsoleta. |
| 10 | Baja (resuelto) | Seguridad | Notas de seguridad para uso local: enumeración de usuarios por tiempo, sin límite de intentos, cierre de sesión falsificable desde otro puerto de `localhost`, sin cabeceras de seguridad. |
| 11 | Baja (resuelto) | Pruebas | Las pruebas E2E comparten estado en orden; un fallo intermedio provoca fallos en cascada. |
| 12 | Baja (resuelto) | Mantenimiento | `POST /api/ai/check` es un diagnóstico de la Parte 8 que la interfaz no usa. |
| 13 | Mínima (resuelto) | Mantenimiento | Sin linter de backend ni integración continua; detalles menores de estilo. |
| 14 | Mínima (resuelto) | Robustez | `verify_password` lanza un 500 si el hash almacenado está mal formado. |

## Hallazgos detallados

### 1. Media: condición de carrera al eliminar sesiones caducadas (resuelto)

Archivos: `backend/app/main.py:117-118` y `backend/app/main.py:196-199`.

Causa raíz: FastAPI ejecuta las rutas y dependencias síncronas en un pool de hilos, así que `get_current_user_id` y `login` pueden ejecutarse a la vez sobre el mismo diccionario `app.state.sessions`. Introducido en la corrección de la caducidad de sesiones (revisión anterior, hallazgo 9):

- `get_current_user_id` comprueba la sesión y después hace `del sessions[session_id]`. Si dos peticiones simultáneas llegan con la misma cookie caducada (por ejemplo, un movimiento y un mensaje de chat), las dos ven la sesión, la primera la borra y la segunda lanza `KeyError`, que termina en 500 en lugar de 401.
- La limpieza de `login` recorre `sessions.items()` con una comprensión de lista. Si otro hilo inserta o borra una sesión durante el recorrido, Python lanza `RuntimeError: dictionary changed size during iteration`.

Ambos casos requieren peticiones concurrentes en una ventana pequeña, por lo que son poco frecuentes; no se han reproducido, se deducen del código.

Acciones:

- Sustituir `del request.app.state.sessions[session_id]` por `request.app.state.sessions.pop(session_id, None)`.
- En `login`, recorrer una copia (`list(sessions.items())`, que es atómica con el GIL) y eliminar con `sessions.pop(key, None)`.
- Alternativa más robusta: proteger el diccionario con un `threading.Lock`.

Resolución (16 de diciembre de 2026): aplicadas las dos primeras acciones. La prueba `test_expired_session_already_removed_by_concurrent_request_returns_401` reproduce de forma determinista el borrado concurrente (falla con el código anterior por `KeyError` y pasa con la corrección). El backend tiene ahora 33 pruebas.

### 2. Media: Next.js 16.1.6 con avisos de seguridad (resuelto)

Archivo: `frontend/package.json:20` y `:36`.

`npm audit` informa de 42 avisos en `next` 16.1.6 (4 críticos de ejecución remota de código, varios altos de SSRF, DoS y elusión de middleware) y de avisos altos en `postcss` y `sharp`, que dependen de `next`.

Impacto real: casi todos afectan al servidor de Next.js (Image Optimization, Server Actions, middleware, caché, runtime Edge). En producción la aplicación usa `output: "export"` y la sirve FastAPI, así que no se ejecuta ningún servidor de Next. Quedan expuestos `npm run dev` (hay avisos del servidor de desarrollo: CSRF en HMR y divulgación en el endpoint MCP) y la compilación.

Acción: actualizar `next` y `eslint-config-next` a 16.5.x (`npm audit fix` lo propone sin cambio de versión mayor), ejecutar `npm audit fix` para `baseline-browser-mapping` y repetir lint, pruebas y compilación.

Resolución (16 de diciembre de 2026): `next` y `eslint-config-next` actualizados a 16.5.2 (la más reciente de la rama 16, publicada después de la revisión) y `npm audit fix` aplicado a las dependencias indirectas (`js-yaml`, `minimatch`, `semver` y otras). `npm audit`, incluidas las dependencias de desarrollo, informa de 0 vulnerabilidades. La nueva configuración de ESLint activa la regla `react-hooks/set-state-in-effect`, que señalaba el reinicio del estado de sesión dentro del efecto de carga en `KanbanBoard.tsx`; ese reinicio se ha movido al botón "Reintentar" (el estado inicial ya era el mismo) y se ha añadido una prueba unitaria del reintento, que antes no estaba cubierto. Lint, tipos, compilación, 22 pruebas unitarias y 12 E2E correctas.

### 3. Baja: SQLite síncrono en el bucle de eventos del chat (resuelto)

Archivo: `backend/app/main.py:148-176`.

`chat` es `async` porque espera a OpenRouter, pero llama directamente a `load_board` y `apply_chat_actions`, que son síncronas. `apply_chat_actions` abre `BEGIN IMMEDIATE`; si otra escritura tiene el bloqueo, SQLite espera hasta 5 segundos (tiempo por defecto) y durante ese tiempo el bucle de eventos queda bloqueado para todas las peticiones. Las rutas síncronas no tienen el problema porque FastAPI las ejecuta en el pool de hilos.

Con un solo usuario y escrituras muy cortas el efecto es casi imperceptible. Acción: ejecutar esas dos llamadas con `await run_in_threadpool(...)` (de `starlette.concurrency`).

Resolución (16 de diciembre de 2026): aplicada la acción (la conexión ya usaba `check_same_thread=False`). La prueba `test_chat_runs_database_calls_outside_the_event_loop` comprueba que ninguna de las dos llamadas se ejecuta con un bucle de eventos activo (falla con el código anterior). Verificado también contra el contenedor con una llamada real a OpenRouter.

### 4. Baja: errores 422 de Pydantic mostrados como "[object Object]" (resuelto)

Archivo: `frontend/src/lib/api.ts:39-42`.

`request` toma `body.detail` como mensaje si existe. En los errores propios del backend es un texto, pero en los de validación de Pydantic es una lista de objetos (comprobado). `new ApiError(lista)` convierte la lista en "[object Object]", que es lo que vería el usuario.

Hoy es difícil de provocar desde la interfaz porque los campos tienen `maxLength`, pero cualquier validación nueva o un desajuste de límites lo haría visible.

Acción: usar `detail` solo si `typeof body.detail === "string"`; en otro caso, el mensaje genérico. Añadir una prueba en `api.test.ts`.

Resolución (16 de diciembre de 2026): aplicada la acción. Tres pruebas nuevas en `api.test.ts` cubren el detalle de texto, la lista de Pydantic (falla con el código anterior) y un cuerpo que no es JSON.

### 5. Baja: el campo del chat pierde el foco al enviar (resuelto)

Archivo: `frontend/src/components/ChatPanel.tsx:131`.

El `textarea` tiene `disabled={isSending}`. Un elemento con el foco que se deshabilita lo pierde, así que tras enviar con Enter el usuario de teclado tiene que volver a enfocar el campo para escribir el siguiente mensaje.

Acción: usar `readOnly={isSending}` (mantiene el foco e impide editar) o devolver el foco al campo cuando termina el envío. El botón de enviar ya impide el doble envío.

Resolución (16 de diciembre de 2026): el `textarea` usa `readOnly` y `aria-busy` mientras se envía. La prueba unitaria de envío comprueba que el campo conserva el foco, no admite cambios ni un segundo envío y vuelve a ser editable; la prueba E2E del chat enfoca el campo una sola vez y envía ocho mensajes solo con el teclado (falla con el código anterior en Chromium, porque jsdom no reproduce la pérdida de foco).

### 6. Baja: aviso de sesión caducada falso tras cerrar sesión (resuelto)

Archivo: `frontend/src/components/KanbanBoard.tsx:164` y cola de `runMutation` (`:136-162`).

`handleLogout` no espera a la cola de mutaciones. Si el usuario cierra sesión con un cambio pendiente, la operación en cola se ejecuta después sin sesión, recibe 401 y muestra "La sesión ha expirado. Inicia sesión de nuevo." en la pantalla de login, aunque el usuario cerró sesión a propósito. El cambio pendiente además se pierde sin aviso explícito.

Acción: en `handleLogout`, esperar a `mutationQueue.current` antes de llamar a `api.logout()` (o deshabilitar "Cerrar sesión" mientras `pendingMutations > 0`).

Resolución (16 de diciembre de 2026): `handleLogout` espera a `mutationQueue.current` antes de llamar a `api.logout()`. Mientras espera, el botón se deshabilita con el texto "Cerrando sesión..." y el estado muestra "Guardando cambios antes de cerrar la sesión...". Prueba unitaria nueva: con un renombrado pendiente, el cierre no llama a `logout` hasta que el cambio se guarda, el cambio persiste y no aparece el aviso de caducidad (falla sin la espera).

### 7. Baja: arrastre bloqueado sin explicación durante el chat (resuelto)

Archivo: `frontend/src/components/KanbanBoard.tsx:243` y `:384`.

`handleChat` incrementa `pendingMutations`, que deshabilita el arrastre (`dragDisabled`). Es correcto para no calcular posiciones sobre un tablero que la IA va a cambiar, pero la petición puede tardar hasta 30 s y la única señal es "Guardando cambios...", que no explica por qué no se pueden mover tarjetas.

Acción: mantener el bloqueo y mostrar un texto específico mientras el chat está pendiente (por ejemplo, "Esperando la respuesta del asistente..."), o documentar el comportamiento.

Resolución (16 de diciembre de 2026): se mantiene el bloqueo y, mientras el chat está pendiente, el estado muestra "Esperando la respuesta del asistente; podrás mover tarjetas cuando termine.". La prueba unitaria de envío del chat comprueba el texto.

### 8. Baja: SQL construido con los nombres de campo (resuelto)

Archivo: `backend/app/database.py:269-279`.

`update_card` interpola las claves de `changes` en la sentencia `UPDATE`. Hoy es seguro porque las claves solo pueden ser `title` y `details` (`CardUpdate` tiene `extra="forbid"` y `chat.py` construye el diccionario), pero la seguridad depende de los llamadores, no de la función. Ruff lo marca como S608.

Acción: validar dentro de la función que las claves pertenecen a `{"title", "details"}` y lanzar `ValueError` si no.

Resolución (16 de diciembre de 2026): `update_card` valida las claves contra `EDITABLE_CARD_FIELDS` y rechaza también un diccionario vacío (que generaría SQL inválido); la línea interpolada lleva `noqa: S608` justificado. La prueba `test_update_card_only_accepts_known_fields` pasa un campo `column_id`: con el código anterior la función lo aceptaba e intentaba mover la tarjeta en SQL. El backend tiene ahora 35 pruebas.

### 9. Baja: versiones de Python distintas y dependencia de pruebas obsoleta (resuelto)

Archivos: `backend/pyproject.toml` (`requires-python = ">=3.12"`), `Dockerfile:9` (imagen `python3.13`).

- El entorno local (`backend/.venv`) usa Python 3.15.2 y el contenedor Python 3.13. Las pruebas no validan el intérprete de producción.
- `fastapi.testclient` emite `StarletteDeprecationWarning`: Starlette pide `httpx2` en lugar de `httpx` para `TestClient`. Romperá las pruebas en una versión futura.

Acciones: fijar la versión local con `backend/.python-version` (3.13) o subir la imagen a la misma versión; añadir `httpx2` al grupo `dev` cuando sea compatible con el resto de dependencias.

Resolución (16 de diciembre de 2026): `backend/.python-version` fija 3.13; el entorno local se ha recreado con Python 3.13.18 (el contenedor usa 3.13.11, misma versión menor). `httpx2` (>=2.18,<3) añadido al grupo `dev`: `TestClient` lo usa y el aviso de obsolescencia desaparece (las pruebas pasan con `-W error::DeprecationWarning`). La aplicación sigue usando `httpx` en producción. Nota en `backend/AGENTS.md` para mantener alineadas ambas versiones.

### 10. Baja: notas de seguridad para uso local (resuelto)

Ninguna es explotable de forma relevante en el uso previsto (un usuario, aplicación en `127.0.0.1`), pero conviene conocerlas antes de exponer la aplicación:

- Enumeración de usuarios por tiempo (`backend/app/main.py:189`): si el usuario no existe no se calcula scrypt y la respuesta es mucho más rápida. Mitigación: calcular siempre un hash de referencia.
- Sin límite de intentos de login: permite fuerza bruta contra la contraseña.
- `POST /api/auth/logout` no tiene cuerpo, así que es una petición simple. Una página servida en otro puerto de `localhost` es del mismo sitio para `SameSite=Lax`, así que puede cerrar la sesión. El resto de rutas no es falsificable: las JSON rechazan `text/plain` (comprobado) y `PATCH`, `PUT` y `DELETE` requieren preflight CORS.
- Sin cabeceras de seguridad (`Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`).
- La cookie usa `secure=False`, correcto para `http://localhost`, pero habría que activarlo detrás de HTTPS.

Acción: dejarlo documentado en el README como limitación del MVP; aplicar las mitigaciones solo si la aplicación deja de ser local.

Resolución (16 de diciembre de 2026): documentado en la sección "Limitaciones de seguridad" del README. No se ha aplicado ninguna mitigación, según la acción propuesta.

### 11. Baja: pruebas E2E dependientes del orden (resuelto)

Archivo: `frontend/tests/kanban.spec.ts`.

Las 12 pruebas comparten la base del contenedor aislado y cada una parte del estado que dejó la anterior (está documentado en `CLAUDE.md`). La base se recrea en cada ejecución, así que no hay contaminación entre ejecuciones, pero un fallo intermedio provoca fallos en cascada en las siguientes y no se puede ejecutar una prueba suelta con garantías.

Acción: añadir un reinicio del tablero entre pruebas (por ejemplo, una ruta de prueba habilitada solo en `compose.e2e.yaml`, o recrear el contenedor por archivo) o, como mínimo, que cada prueba localice las tarjetas por su estado actual en lugar de asumir el inicial.

Resolución (16 de diciembre de 2026): `tests/e2e-compose.ts` reinicia la base antes de cada prueba con `docker compose exec` en el proyecto `pm-e2e`: borra la base efímera y vuelve a sembrarla con `initialize_database` (se niega a actuar fuera de `/tmp`). No se añade ninguna ruta de prueba al backend. Con `PLAYWRIGHT_BASE_URL` no se reinicia. Playwright usa `workers: 1` porque todas las pruebas comparten el contenedor. Al aislarlas apareció una inestabilidad previa: los helpers de arrastre podían empezar antes de que dnd-kit procesara el último render y el arrastre no se activaba (1 de cada 5 ejecuciones); ahora esperan a que no haya cambios guardándose y a dos fotogramas, salvo en la prueba que arrastra a propósito durante un guardado. Verificado con `--repeat-each=3` (36 de 36).

### 12. Baja: endpoint de diagnóstico sin uso (resuelto)

Archivo: `backend/app/main.py:131-145`.

`POST /api/ai/check` (la pregunta "2+2" de la Parte 8) está documentado y probado, pero la interfaz no lo usa y cada llamada consume cuota de OpenRouter. Acción: mantenerlo como diagnóstico documentado o eliminarlo junto con sus 6 pruebas.

Resolución (16 de diciembre de 2026): se mantiene como diagnóstico manual; `backend/AGENTS.md` indica que la interfaz no lo usa y que cada llamada consume cuota.

### 13. Mínima: herramientas y estilo (resuelto)

- El backend no tiene linter ni comprobación de tipos configurados. `uvx ruff check` solo encuentra el import de `Iterator` desde `typing` en lugar de `collections.abc` (`backend/app/main.py:7`). Acción: añadir `ruff` al grupo `dev` con una configuración mínima.
- No hay integración continua. Acción: un flujo de GitHub Actions que ejecute pytest, lint, tipos, pruebas unitarias y compilación (las E2E requieren Docker y pueden ir en un trabajo aparte).
- El límite de 20 mensajes del historial se aplica dos veces (`ChatPanel.tsx:34` y `api.ts:97`). Acción: dejarlo en un solo sitio.
- `ChatPanel` envía con Enter aunque haya una composición de IME en curso. Acción: ignorar la tecla si `event.nativeEvent.isComposing`.

Resolución (16 de diciembre de 2026): `ruff` en el grupo `dev` con las reglas E4, E7, E9, F, B, UP, SIM, ASYNC y S (`S101` ignorada en las pruebas; la contraseña de demostración y el SQL validado llevan `noqa` justificado); `ruff check` pasa sin avisos. Flujo `.github/workflows/ci.yml` con trabajos de backend, frontend y E2E (este último sube las trazas si falla); no se ha ejecutado todavía en GitHub. El límite del historial queda solo en `api.ts` (`MAX_CHAT_HISTORY`). Enter ignora las composiciones IME, con prueba unitaria que falla sin la comprobación.

### 14. Mínima: hash de contraseña mal formado (resuelto)

Archivo: `backend/app/security.py:23`.

Si `password_hash` no tiene tres partes separadas por `$` o no es hexadecimal, `split` o `bytes.fromhex` lanzan `ValueError` y el login devuelve 500. Solo ocurriría con datos corruptos en la base. Acción: capturar `ValueError` y devolver `False`.

Resolución (16 de diciembre de 2026): aplicada la acción. Pruebas nuevas para seis hashes mal formados y para un login con hash corrupto (401); fallan con el código anterior. El backend tiene ahora 42 pruebas.

## Plan de acción

Por prioridad:

1. Hecho: corregir la carrera de sesiones (hallazgo 1).
2. Hecho: actualizar `next` (16.5.2) y ejecutar `npm audit fix` (hallazgo 2).
3. Hecho: corregir el mensaje de los errores 422 (hallazgo 4) y el foco del chat (hallazgo 5).
4. Hecho: esperar a la cola antes de cerrar sesión (hallazgo 6) y aclarar el bloqueo del arrastre durante el chat (hallazgo 7).
5. Hecho: mover las llamadas SQLite del chat al pool de hilos (hallazgo 3) y validar las claves de `update_card` (hallazgo 8).
6. Hecho: alinear la versión de Python local con la del contenedor (hallazgo 9).
7. Hecho: notas de seguridad en el README (hallazgo 10), aislamiento de las pruebas E2E (hallazgo 11), decidir sobre `/api/ai/check` (hallazgo 12), ruff e integración continua (hallazgo 13) y robustez de `verify_password` (hallazgo 14).

## Aspectos positivos

- Las acciones de la IA se validan contra el tablero actual dentro de la misma transacción en la que se aplican; una respuesta inválida no deja cambios parciales.
- Todas las escrituras usan `BEGIN IMMEDIATE` con rollback; la normalización de posiciones evita conflictos con las restricciones `UNIQUE`.
- Contraseñas con scrypt y comparación en tiempo constante; cookie `HttpOnly` y `SameSite=Lax`; el frontend no guarda nada en `localStorage`.
- Errores de base de datos y de tablero inexistente con respuestas JSON explícitas y registro en el log.
- La cola de mutaciones del frontend evita respuestas fuera de orden y el servidor sigue siendo la fuente de verdad.
- Accesibilidad cuidada: arrastre con teclado, anuncios en español, etiquetas en todos los campos y contraste suficiente.
- Las pruebas no dependen de la red: OpenRouter se simula en el backend y `/api/chat` se intercepta en Playwright; las E2E usan un contenedor aislado con base efímera.
- Contenedor sin privilegios de root, una sola imagen y scripts de inicio que no duplican la configuración.

## Revisión anterior (19 de noviembre de 2026)

Los 14 hallazgos quedaron resueltos entre los commits `9fb9b5c` y `7779588` y los pasos 13 y 14:

| # | Hallazgo | Resolución |
| --- | --- | --- |
| 1 | Límite del historial distinto del de la respuesta | Ambos usan `MAX_REPLY_LENGTH` (4000) |
| 2 | Suite E2E no funcionaba por defecto | Contenedor aislado en `compose.e2e.yaml` levantado por `global-setup.ts` |
| 3 | E2E sobre la base real | Base efímera sin volumen |
| 4 | Arrastres rápidos con tablero obsoleto | Arrastre deshabilitado mientras hay cambios pendientes |
| 5 | 500 genéricos en el backend | 404 sin tablero, 503/500 JSON para SQLite, 502 para movimientos de la IA |
| 6 | Accesibilidad | Asa "Mover" con `KeyboardSensor`, anuncios en español, etiquetas, foco visible, gris `#6b6b6b` |
| 7 | Límites no reflejados en el cliente | `maxLength` en todos los campos |
| 8 | Código sin usar en `kanban.ts` | `computeDropPosition` extraída y probada; datos de prueba en `src/test/board.ts` |
| 9 | Sesiones sin caducidad | Caducan a las 12 horas y se limpian en cada login (ver hallazgo 1 de esta revisión) |
| 10 | Documentación desactualizada | Actualizada |
| 11 | Detalles inventados | Se envían vacíos y no se muestra párrafo |
| 12 | Scroll del chat y cancelación del arrastre | Panel limitado a la ventana con scroll automático, `onDragCancel` y confirmación al eliminar |
| 13 | Artefactos de Playwright versionados | Ignorados y retirados del índice |
| 14 | Contenedor como root y privacidad | Usuario `app` (uid 1000) y nota de privacidad en el README |
