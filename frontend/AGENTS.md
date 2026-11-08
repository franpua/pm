# Contexto del frontend

## Estado actual

El frontend es una aplicación Next.js con App Router y TypeScript. La ruta `src/app/page.tsx` muestra el tablero Kanban. Actualmente es una demostración exclusivamente de frontend: el estado del tablero vive en memoria y se inicializa con datos de ejemplo; todavía no hay inicio de sesión, API ni persistencia.

## Organización

- `src/app/`: página, layout, metadatos y estilos globales.
- `src/components/KanbanBoard.tsx`: estado del tablero y coordinación de arrastrar y soltar con `@dnd-kit`.
- `src/components/KanbanColumn.tsx`: columna editable, destino de tarjetas y formulario para añadirlas.
- `src/components/KanbanCard.tsx` y `KanbanCardPreview.tsx`: tarjeta ordenable y vista durante el arrastre.
- `src/components/NewCardForm.tsx`: formulario de creación de tarjetas.
- `src/lib/kanban.ts`: tipos `Card`, `Column` y `BoardData`, datos iniciales, generación de identificadores y lógica pura para mover tarjetas.
- `*.test.tsx` y `*.test.ts`: pruebas unitarias con Vitest y Testing Library.
- `tests/`: pruebas de navegador con Playwright.

## Trabajo y validación

- Ejecutar los comandos desde `frontend/`.
- `npm run lint`: ESLint.
- `npm run test:unit`: pruebas unitarias Vitest.
- `npm run test:e2e`: pruebas Playwright.
- `npm run build`: compilación de Next.js.

Al modificar el tablero, mantener el modelo y las operaciones comunes en `src/lib/kanban.ts` cuando corresponda, y cubrir los cambios con pruebas. Next.js usa exportación estática (`output: "export"`); la imagen compila el sitio y FastAPI sirve `out/` desde `/`. Validar también contra el contenedor, no solo con el servidor de desarrollo. Para ejecutar Playwright contra el servicio empaquetado, definir `PLAYWRIGHT_BASE_URL` con la URL del contenedor. Mantener la paleta y las convenciones visuales existentes en `src/app/globals.css`.
