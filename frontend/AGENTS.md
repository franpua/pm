# Contexto del frontend

## Estado actual

El frontend es una aplicación Next.js con App Router y TypeScript. La ruta `src/app/page.tsx` muestra el tablero Kanban y `src/components/KanbanBoard.tsx` coordina la sesión y las operaciones del tablero mediante la API de FastAPI. El servidor es la fuente de verdad; el navegador no guarda credenciales ni datos de sesión en `localStorage`.

## Organización

- `src/app/`: página, layout, metadatos y estilos globales.
- `src/components/KanbanBoard.tsx`: estado del tablero, coordinación de arrastrar y soltar con `@dnd-kit` e integración del chat con el backend.
- `src/components/ChatPanel.tsx`: panel de conversación accesible, historial temporal, estado de envío y errores recuperables.
- `src/components/KanbanColumn.tsx`: columna editable, destino de tarjetas y formulario para añadirlas.
- `src/components/KanbanCard.tsx` y `KanbanCardPreview.tsx`: tarjeta ordenable (con ratón desde toda la tarjeta y con teclado desde el botón "Mover") y vista durante el arrastre.
- `src/components/NewCardForm.tsx`: formulario de creación de tarjetas.
- `src/components/DeleteCardDialog.tsx`: confirmación de borrado con `<dialog>`; no usar `window.confirm`, cuyos botones salen en el idioma del navegador.
- `src/components/Icons.tsx`: iconos SVG decorativos; el botón que los contiene lleva `aria-label` y `title`.
- `src/lib/requiredField.ts`: propiedades de los campos obligatorios, con el aviso de validación en español.
- `src/lib/kanban.ts`: tipos `Card`, `Column` y `BoardData`, límites de longitud compartidos con el backend y `computeDropPosition`, que calcula el destino de un arrastre.
- `src/test/`: configuración de Vitest y `board.ts`, copia del tablero inicial para las pruebas.
- `src/lib/api.ts`: cliente de la API; las peticiones de mismo origen envían la cookie de sesión `HttpOnly`.
- `*.test.tsx` y `*.test.ts`: pruebas unitarias con Vitest y Testing Library.
- `tests/`: pruebas de navegador con Playwright.

## Distribución

- Desde 1280 px (`xl`): cinco columnas y chat a la derecha, ambos al alto de la ventana (`--panel-height` en `globals.css`, que depende del alto de la cabecera).
- De 1024 a 1279 px: cinco columnas y chat debajo.
- De 640 a 1023 px (móvil apaisado): columnas de al menos 220 px con desplazamiento horizontal propio y chat debajo.
- Menos de 640 px: columnas apiladas.

## Trabajo y validación

- Ejecutar los comandos desde `frontend/`.
- `npm run lint`: ESLint.
- `npm run test:unit`: pruebas unitarias Vitest.
- `npm run test:e2e`: pruebas Playwright; levantan y eliminan un contenedor aislado con base efímera (requiere Docker). Antes de cada prueba se reinicia esa base (`tests/e2e-compose.ts`), así que cada prueba parte del tablero inicial y puede ejecutarse sola.
- `npm run build`: compilación de Next.js.

Al modificar el tablero, mantener el modelo en `src/lib/kanban.ts` cuando corresponda y enviar los cambios persistentes mediante `src/lib/api.ts`; cubrirlos con pruebas. Next.js usa exportación estática (`output: "export"`); la imagen compila el sitio y FastAPI sirve `out/` desde `/`. Validar también contra el contenedor, no solo con el servidor de desarrollo. Playwright usa por defecto el contenedor aislado de `compose.e2e.yaml` en `http://127.0.0.1:8001`; con `PLAYWRIGHT_BASE_URL` usa un servidor ya en marcha y modifica su base de datos. Mantener la paleta y las convenciones visuales existentes en `src/app/globals.css`.
