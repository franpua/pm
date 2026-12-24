# Contexto del frontend

## Estado actual

El frontend es una aplicación Next.js con App Router y TypeScript. La ruta `src/app/page.tsx` monta `src/components/ProjectApp.tsx`, que coordina la sesión, la vista activa y la cola de cambios contra la API de FastAPI. El tablero abierto va en la URL (`#id`, `src/lib/boardHash.ts`) para conservarlo al recargar. El servidor es la fuente de verdad; el navegador no guarda credenciales ni datos de sesión en `localStorage`.

## Organización

- `src/app/`: página, layout, metadatos y estilos globales.
- `src/components/ProjectApp.tsx`: sesión, navegación, lista de tableros y conversaciones del chat (una por tablero, hasta cerrar sesión). `AppHeader.tsx` es la cabecera y `AuthScreen.tsx`, el acceso y el registro.
- `src/components/BoardsView.tsx`, `UsersView.tsx` (solo administradores) y `AccountView.tsx`: vistas de tableros, usuarios y cuenta.
- `src/components/TasksView.tsx`: tarjetas sin terminar de todos los tableros, agrupadas por fecha con `groupTasks`; al abrir una, `KanbanBoard` recibe `initialCardId` y muestra su diálogo.
- `src/components/KanbanBoard.tsx`: un tablero, montado con `key`; carga, arrastrar y soltar con `@dnd-kit`, filtros (`BoardToolbar.tsx`) columnas (`ColumnsDialog.tsx`) acceso (`MembersDialog.tsx`), subtareas y comentarios (`CardDialog.tsx`) y actividad (`ActivityDialog.tsx`). Los comentarios y la actividad se leen con `useBoardQuery`, que repite la petición cada vez que cambia el tablero. Si el tablero es compartido, pide los cambios ajenos cada `REFRESH_INTERVAL` y al volver a la pestaña. Los movimientos se calculan sobre las columnas completas aunque haya filtros.
- `src/lib/useMutations.ts`: cola única de cambios. Toda escritura pasa por `save` (o `enqueue`, en el chat): conserva el orden, muestra los errores y detecta la sesión caducada, también si se cambia de vista. `queueRead` lee en orden con los cambios.
- `src/components/ChatPanel.tsx`: panel de conversación accesible, estado de envío y errores recuperables.
- `src/components/KanbanColumn.tsx`: columna editable, destino de tarjetas y formulario para añadirlas.
- `src/components/KanbanCard.tsx` y `KanbanCardPreview.tsx`: tarjeta ordenable (con ratón desde toda la tarjeta y con teclado desde el botón "Mover") y vista durante el arrastre.
- `src/components/NewCardForm.tsx`: formulario de creación de tarjetas.
- `src/components/CardMetaFields.tsx` y `CardBadges.tsx`: edición y etiquetas de prioridad, fecha límite y responsable. `KanbanCard` envía solo los campos cambiados.
- `src/components/Modal.tsx` y `ConfirmDialog.tsx`: diálogos con `<dialog>` y confirmación de borrado; no usar `window.confirm`, cuyos botones salen en el idioma del navegador.
- `src/components/Icons.tsx`: iconos SVG decorativos; el botón que los contiene lleva `aria-label` y `title`.
- `src/lib/requiredField.ts`: propiedades de los campos obligatorios, con el aviso de validación en español.
- `src/lib/kanban.ts`: tipos del tablero, límites de longitud compartidos con el backend, fechas, filtros y `computeDropPosition`, que calcula el destino de un arrastre.
- `src/lib/users.ts`: tipos de usuario y validación de nombre y contraseña.
- `src/test/`: configuración de Vitest y `board.ts`, copia del tablero inicial para las pruebas.
- `src/lib/api.ts`: cliente de la API; las peticiones de mismo origen envían la cookie de sesión `HttpOnly`.
- `*.test.tsx` y `*.test.ts`: pruebas unitarias con Vitest y Testing Library.
- `tests/`: pruebas de navegador con Playwright.

## Distribución

- Desde 1280 px (`xl`): cinco columnas y chat a la derecha, ambos al alto de la ventana (`--panel-height` en `globals.css`, que depende del alto de la cabecera y de la barra del tablero).
- De 1024 a 1279 px: cinco columnas y chat debajo.
- De 640 a 1023 px (móvil apaisado): columnas de al menos 220 px con desplazamiento horizontal propio y chat debajo.
- Con más de cinco columnas, desplazamiento horizontal propio en cualquier ancho desde 640 px.
- Menos de 640 px: columnas apiladas.

## Trabajo y validación

- Ejecutar los comandos desde `frontend/`.
- `npm run lint`: ESLint.
- `npm run test:unit`: pruebas unitarias Vitest. `npm run test:coverage` exige además los umbrales de cobertura de `vitest.config.mts` (también en CI).
- `npm run test:e2e`: pruebas Playwright; levantan y eliminan un contenedor aislado con base efímera (requiere Docker). Antes de cada prueba se reinicia esa base (`tests/e2e-compose.ts`), así que cada prueba parte del tablero inicial y puede ejecutarse sola.
- `npm run build`: compilación de Next.js.

Al modificar el tablero, mantener el modelo en `src/lib/kanban.ts` cuando corresponda y enviar los cambios persistentes mediante `src/lib/api.ts`; cubrirlos con pruebas. Next.js usa exportación estática (`output: "export"`); la imagen compila el sitio y FastAPI sirve `out/` desde `/`. Validar también contra el contenedor, no solo con el servidor de desarrollo. Playwright usa por defecto el contenedor aislado de `compose.e2e.yaml` en `http://127.0.0.1:8001`; con `PLAYWRIGHT_BASE_URL` usa un servidor ya en marcha y modifica su base de datos. Las clases comunes (`field`, `button-primary`, `button-secondary`, `button-icon`, `panel`) están en `globals.css`. Mantener la paleta y las convenciones visuales existentes en `src/app/globals.css`.
