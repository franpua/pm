# Revisión de código

Fecha: 19 de noviembre de 2026

Alcance: revisión de todo el proyecto (backend FastAPI, frontend Next.js, Docker, scripts, pruebas y documentación). Se excluyen `node_modules`, `.venv`, `frontend/out` y demás artefactos generados.

Estado general: el MVP está bien estructurado y cumple el alcance funcional del plan. La separación entre validación del chat, persistencia SQLite y cliente de OpenRouter es clara, las operaciones del tablero son atómicas y la cobertura de pruebas es razonable. Los hallazgos siguientes son en su mayoría de robustez, accesibilidad y mantenimiento; solo el primero es un fallo funcional comprobado.

## Verificación ejecutada

| Comprobación | Resultado |
| --- | --- |
| `uv run pytest` (backend) | 26 pruebas correctas |
| `npm run lint` (frontend) | Sin errores |
| `npm run test:unit` (frontend) | 15 pruebas correctas |
| `npm run build` (frontend) | Compilación y exportación estática correctas |
| `npx playwright test tests/kanban.spec.ts -g "rejects incorrect credentials"` con la configuración por defecto | Falla: la pantalla de login nunca aparece porque no hay backend en `:3000` |
| Petición manual a `/api/chat` con un mensaje de asistente de 2500 caracteres en el historial | HTTP 422 (`String should have at most 2000 characters`) |

No se ejecutó la suite E2E completa contra el contenedor para no modificar la base de datos local. Los tests E2E mutan el tablero persistente, como se explica más abajo.

## Resumen de hallazgos

| # | Severidad | Área | Hallazgo |
| --- | --- | --- | --- |
| 1 | Alta | Chat / validación | El historial admite 2000 caracteres por mensaje, pero la respuesta del asistente admite 4000. Una respuesta larga rompe la conversación con 422 en el siguiente envío. |
| 2 | Alta | Pruebas E2E | `npm run test:e2e` no funciona con la configuración por defecto: Playwright arranca `next dev` sin backend. |
| 3 | Media | Pruebas E2E | Los tests E2E usan la base de datos persistente real, no se aíslan y dependen del orden y de los IDs iniciales. |
| 4 | Media | Arrastrar y soltar | Con arrastres rápidos, el cálculo de posición usa un tablero obsoleto; el segundo movimiento puede ignorarse o aplicarse en un orden incorrecto. |
| 5 | Media | Errores backend | Varias rutas pueden devolver 500 genérico (`LookupError`, `ValueError`, `sqlite3.Error`) en lugar de una respuesta explícita. |
| 6 | Media | Accesibilidad | Las tarjetas son un `role="button"` con botones y formularios anidados, pero no hay `KeyboardSensor`; el formulario de nueva tarjeta no tiene etiquetas. |
| 7 | Baja | Validación cliente | Los límites del servidor (título de columna 100, título de tarjeta 200, detalles 5000) no se reflejan en los `maxLength` de los inputs. |
| 8 | Baja | Mantenimiento | `moveCard` y `createId` de `src/lib/kanban.ts` no se usan en producción; las pruebas unitarias validan ese código muerto y no la lógica real del arrastre. |
| 9 | Baja | Sesiones | La cookie caduca a las 12 horas, pero la sesión en memoria no tiene caducidad ni límite de tamaño. |
| 10 | Baja | Documentación | Hay afirmaciones obsoletas en `docs/base-de-datos.md`, `docs/PLAN.md`, el `AGENTS.md` raíz y el README del frontend. |
| 11 | Baja | Producto | Al crear una tarjeta sin detalles, el frontend inventa el texto "Sin detalles todavía." aunque el backend admite detalles vacíos. |
| 12 | Baja | UX | El chat no hace scroll automático al último mensaje y no se maneja `onDragCancel`. |
| 13 | Baja | Repositorio | `frontend/test-results/.last-run.json` está versionado y faltan entradas de `.gitignore` para artefactos de Playwright. |
| 14 | Baja | Contenedor | El proceso corre como root y escribe la base en un bind mount; en Linux los archivos quedan propiedad de root. |

## Hallazgos detallados

### 1. Alta: el límite del historial y el de la respuesta del asistente no coinciden

Archivos: `backend/app/schemas.py:36` y `backend/app/schemas.py:88`; consumo en `frontend/src/components/ChatPanel.tsx:26` y `frontend/src/lib/api.ts:97`.

Causa raíz: `ChatMessage.content` limita a 2000 caracteres, mientras que `ChatCompletionOutput.reply` permite 4000. `ChatPanel` guarda la respuesta del asistente tal cual y la reenvía en el siguiente mensaje dentro de `history`. Si el modelo produce una respuesta de más de 2000 caracteres, el siguiente `POST /api/chat` falla en la validación de Pydantic y la conversación queda bloqueada: el historial vuelve a incluir el mensaje largo en cada reintento.

Evidencia: una petición con un mensaje de asistente de 2500 caracteres devuelve 422.

Solución propuesta: alinear ambos límites. La opción más simple es ampliar `ChatMessage.content` a 4000. Si se prefiere controlar coste, truncar cada entrada del historial en el cliente antes de enviarla y mantener 2000, pero nunca dejar que una respuesta válida del backend produzca un historial inválido. Añadir una prueba de regresión con una respuesta de 2500-4000 caracteres seguida de un segundo mensaje.

### 2. Alta: la suite E2E no funciona con la configuración por defecto

Archivos: `frontend/playwright.config.ts:3` y `frontend/playwright.config.ts:15`; `frontend/package.json:13`.

Causa raíz: si `PLAYWRIGHT_BASE_URL` no está definido, Playwright arranca `npm run dev` en `http://127.0.0.1:3000`. El frontend usa exportación estática y no tiene rutas API, así que `/api/auth/me` devuelve 404. La aplicación entra en el estado de error de sesión y el test de login falla antes de poder comprobar nada.

Evidencia: el test aislado ejecutado con la configuración por defecto no encuentra el encabezado "Iniciar sesión".

Solución propuesta: hacer que `PLAYWRIGHT_BASE_URL` sea obligatoria y fallar con un mensaje claro indicando que hay que levantar el contenedor, o bien configurar `webServer` para arrancar Docker Compose (con una base de datos de pruebas). Además, actualizar `frontend/README.md` y `npm run test:all` para que no sugieran que la suite funciona sola.

### 3. Media: los tests E2E no están aislados y mutan la base real

Archivo: `frontend/tests/kanban.spec.ts` (todo el archivo).

Causa raíz: los tests asumen los IDs y el orden iniciales (`card-1` a `card-8`, columna "Pendiente", etc.), renombran columnas, crean tarjetas y reordenan el tablero contra el servicio real. No hay `globalSetup`, limpieza ni base temporal. El estado final de un test es el estado inicial del siguiente, y un fallo a mitad deja datos que afectan a ejecuciones posteriores. Contra el contenedor, se modifica el tablero que el usuario ve en `data/kanban.sqlite3`.

Solución propuesta: levantar el servicio E2E con `DATABASE_PATH` apuntando a una base temporal y reiniciarla antes de la suite. Alternativa mínima: un endpoint solo de pruebas o un script que borre la base y reinicie el contenedor antes de `playwright test`. Documentar explícitamente que la suite no debe ejecutarse contra la base de trabajo.

### 4. Media: posiciones calculadas sobre un tablero obsoleto en arrastres rápidos

Archivo: `frontend/src/components/KanbanBoard.tsx:141-193`, junto con la cola de `runMutation` en `frontend/src/components/KanbanBoard.tsx:95-123`.

Causa raíz: las peticiones se serializan, pero la posición se calcula en el momento del `drop` con el `board` del render actual. Como no hay actualización optimista, si el usuario arrastra dos veces antes de que llegue la primera respuesta, el segundo cálculo usa el orden anterior. Ejemplo: con `[A, B]`, mover `A` debajo de `B` y, antes de recibir la respuesta, intentar mover `A` encima de `B`; el índice calculado coincide con el actual y el segundo arrastre se descarta mediante el retorno temprano de las líneas 185-190.

Solución propuesta: bloquear el arrastre mientras `pendingMutations > 0` (lo más simple y coherente con el resto de la interfaz), o aplicar el reordenamiento de forma optimista y confirmar con la respuesta del servidor. En cualquier caso, extraer el cálculo de la posición a una función pura y probarlo.

### 5. Media: errores no mapeados a respuestas HTTP explícitas

Archivos: `backend/app/main.py:176-193` y `backend/app/main.py:125-131`; `backend/app/chat.py:110-148`.

Causa raíz:

- `GET /api/board` llama a `read_board`, que lanza `LookupError` si el usuario no tiene tablero. No se captura y se convierte en 500.
- En `apply_chat_actions`, `reorder_card` puede lanzar `ValueError` o `LookupError`, y `_validate_actions` puede lanzar `LookupError`. En `main.chat` solo se captura `InvalidChatActions`; cualquier otra excepción termina en 500. El rollback de `write_transaction` es correcto, así que no hay cambios parciales, pero el cliente recibe un error opaco.
- No hay manejador global para `sqlite3.Error`; un bloqueo de SQLite o un fallo de disco se presenta como 500 sin detalle útil.

Solución propuesta: capturar `LookupError` como 404, `ValueError` como 422, y añadir un `@app.exception_handler(sqlite3.Error)` que registre el error y devuelva un JSON genérico. También merece la pena registrar las excepciones no controladas para diagnóstico local.

### 6. Media: accesibilidad de tarjetas y formularios

Archivos: `frontend/src/components/KanbanCard.tsx:35-45`, `frontend/src/components/NewCardForm.tsx:37-54`, `frontend/src/components/KanbanColumn.tsx:64-86`.

Causa raíz:

- `useSortable` aplica `attributes` y `listeners` al `<article>` completo. Eso añade `role="button"` y foco, pero no hay `KeyboardSensor` configurado, así que el teclado no puede arrastrar. Además, el artículo contiene botones "Editar"/"Eliminar" y, en modo edición, inputs y textareas dentro de un elemento con rol de botón, lo que produce una estructura ARIA confusa.
- Los inputs del formulario de nueva tarjeta solo tienen `placeholder`; no tienen `label` ni `aria-label`.
- El input del nombre de columna usa `outline-none` sin un estilo `focus-visible`, por lo que el foco de teclado es invisible.
- El texto gris `#888888` sobre `#f7f8fb` ronda 3:1 de contraste, por debajo de 4.5:1 para texto pequeño.

Solución propuesta: mover los listeners a un asa de arrastre dedicada (o añadir `KeyboardSensor` y mantener el rol), etiquetar los inputs de `NewCardForm`, añadir un `ring`/`border` de foco en la columna y subir el contraste del texto secundario. No es necesario rediseñar; son ajustes puntuales.

### 7. Baja: límites del servidor no reflejados en el cliente

Archivos: `frontend/src/components/KanbanColumn.tsx:64`, `frontend/src/components/NewCardForm.tsx:37-54`, `frontend/src/components/KanbanCard.tsx:53-66`.

El backend rechaza títulos de columna de más de 100 caracteres, títulos de tarjeta de más de 200 y detalles de más de 5000. Los inputs no tienen `maxLength`, así que el usuario descubre el límite con un 422 después de escribir y el mensaje mostrado es genérico. Añadir `maxLength` en los tres formularios y, si se quiere, un contador visible.

### 8. Baja: código muerto y pruebas que validan lógica no usada

Archivos: `frontend/src/lib/kanban.ts:84-168`, `frontend/src/lib/kanban.test.ts`.

`moveCard` y `createId` no se usan en producción. La lógica real de arrastre vive en `handleDragEnd` y no tiene prueba unitaria; además, el helper `moveCard` no implementa la inserción por mitad superior/inferior que sí usa la interfaz. Las tres pruebas de `kanban.test.ts` dan una falsa sensación de cobertura del arrastre. Solución: extraer `computeDropPosition` de `handleDragEnd` a `kanban.ts` y probar esa función; eliminar `moveCard` y `createId`. `initialData` puede quedarse como fixture, pero conviene moverla a `src/test/` para dejar claro que no es datos de producción.

### 9. Baja: sesiones sin caducidad ni límite en el servidor

Archivo: `backend/app/main.py:56` y `backend/app/main.py:148-149`.

La cookie tiene `max_age` de 12 horas, pero el diccionario `sessions` no guarda la hora de creación ni se limpia. Cada login añade una entrada que solo desaparece con logout o al reiniciar. Para un MVP local es aceptable, pero conviene añadir una marca de tiempo y validar la caducidad en `get_current_user_id`, o al menos documentar la limitación.

### 10. Baja: documentación desactualizada

- `docs/base-de-datos.md:7` dice que "la persistencia aún no se ha implementado", cuando ya está implementada y probada.
- `docs/PLAN.md:24` deja sin marcar la aprobación de la Parte 1 aunque las Partes 2-10 están completadas.
- `AGENTS.md` raíz, líneas 31-33, sigue describiendo el frontend como "demostración puramente frontend".
- `frontend/README.md` solo indica `npm install` y `npm run dev`; con la integración actual hace falta el backend para iniciar sesión. Además, `npm run start` (`next start`) no es compatible con `output: "export"`.

Actualizar estos textos evita que la siguiente persona (o agente) tome decisiones basadas en un estado anterior.

### 11. Baja: detalles inventados al crear una tarjeta

Archivo: `frontend/src/components/KanbanBoard.tsx:203-210`.

`handleAddCard` envía `details || "Sin detalles todavía."`. El backend acepta `details` vacío y la tarjeta puede mostrar una descripción vacía. Este texto no lo escribió el usuario y puede confundirse con contenido real. Enviar `details` tal cual.

### 12. Baja: pequeños huecos de interacción

- `ChatPanel` no desplaza el historial al último mensaje; con conversaciones largas la respuesta nueva queda fuera de la vista (`frontend/src/components/ChatPanel.tsx:61-92`).
- `DndContext` no define `onDragCancel`, por lo que `activeCardId` puede quedar obsoleto tras cancelar un arrastre (`frontend/src/components/KanbanBoard.tsx:359-364`).
- No hay confirmación al eliminar una tarjeta. No es un requisito del plan, pero al ser una acción destructiva conviene valorarlo.

### 13. Baja: higiene del repositorio

`frontend/test-results/.last-run.json` está versionado. Ejecutar Playwright lo modifica y genera directorios no ignorados. Añadir a `frontend/.gitignore`:

```gitignore
/test-results/
/playwright-report/
```

y eliminar el archivo versionado con `git rm --cached frontend/test-results/.last-run.json`. El `.dockerignore` ya excluye ambos directorios, lo que confirma que la intención era no versionarlos.

### 14. Baja: contenedor y privacidad

- La imagen no define `USER`; el proceso corre como root y el bind mount `./data:/app/data` crea el archivo SQLite propiedad de root en Linux. Para uso local es tolerable, pero un usuario no privilegiado y un volumen con permisos adecuados evitan sorpresas.
- El tablero completo y el historial se envían a OpenRouter. El README no lo menciona; una nota breve de privacidad es suficiente para este MVP.

## Aspectos positivos

- La validación del chat es sólida: Pydantic con `extra="forbid"`, unión discriminada, validación de IDs y posiciones contra el tablero vigente y aplicación en una única transacción.
- El prompt del sistema trata explícitamente el mensaje, el historial y el tablero como datos, no como instrucciones, y el backend no confía en la salida del modelo.
- Los errores de OpenRouter no filtran la clave ni el cuerpo del proveedor; las pruebas lo verifican.
- La autenticación usa scrypt con sal y comparación en tiempo constante, cookie `HttpOnly` y `SameSite=Lax`, y no expone el hash ni el secreto al navegador.
- La persistencia usa claves foráneas activas, restricciones de unicidad y normalización de posiciones con compensación para evitar conflictos.
- La cola de mutaciones del frontend evita respuestas fuera de orden y el estado del servidor es la fuente de verdad.
- El Dockerfile multi-etapa es limpio y `.env` queda fuera de la imagen y del repositorio.
- Los tests backend cubren inicialización, autenticación, CRUD, movimiento, validación, errores del proveedor y persistencia tras reinicio.

## Huecos de cobertura

- No hay prueba de aislamiento entre dos usuarios: el esquema lo permite, pero solo existe la cuenta de demostración. Un fixture que inserte un segundo usuario y tablero directamente en SQLite permitiría comprobar que un usuario no puede leer ni modificar el tablero ajeno.
- No hay prueba del límite de 20 mensajes de historial ni del caso de respuesta larga descrito en el hallazgo 1.
- No hay prueba de expiración de sesión en el servidor (solo se prueba el logout).
- No hay prueba unitaria de la lógica real de posición al soltar (`handleDragEnd`).
- No hay prueba E2E de errores de chat, de sesión expirada durante una mutación ni de arrastre cancelado.

## Plan de acción sugerido

1. Corregir el límite del historial del chat y añadir una prueba de regresión (hallazgo 1).
2. Decidir el modelo de ejecución E2E: base temporal, arranque del contenedor y `PLAYWRIGHT_BASE_URL` obligatoria (hallazgos 2 y 3).
3. Bloquear el arrastre mientras hay mutaciones pendientes o aplicar actualizaciones optimistas (hallazgo 4).
4. Mapear `LookupError`, `ValueError` y `sqlite3.Error` a respuestas explícitas (hallazgo 5).
5. Aplicar los ajustes de accesibilidad y los `maxLength` (hallazgos 6 y 7).
6. Limpiar código muerto, sincronizar la documentación y corregir la higiene del repositorio (hallazgos 8, 10 y 13).
7. Valorar el resto de mejoras (sesiones, detalles vacíos, scroll del chat, contenedor) según el tiempo disponible.

Ninguno de estos puntos exige cambiar la arquitectura ni el alcance acordado; son correcciones locales.
