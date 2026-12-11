import type { BoardData } from "@/lib/kanban";

// Copia del tablero inicial que siembra el backend, para las pruebas.
export const initialData: BoardData = {
  columns: [
    { id: "col-backlog", title: "Pendiente", cardIds: ["card-1", "card-2"] },
    { id: "col-discovery", title: "Análisis", cardIds: ["card-3"] },
    {
      id: "col-progress",
      title: "En curso",
      cardIds: ["card-4", "card-5"],
    },
    { id: "col-review", title: "Revisión", cardIds: ["card-6"] },
    { id: "col-done", title: "Hecho", cardIds: ["card-7", "card-8"] },
  ],
  cards: {
    "card-1": {
      id: "card-1",
      title: "Definir los objetivos de la hoja de ruta",
      details: "Proponer los objetivos trimestrales con indicadores de impacto.",
    },
    "card-2": {
      id: "card-2",
      title: "Recopilar opiniones de clientes",
      details: "Revisar las consultas de soporte, las notas de ventas y las bajas.",
    },
    "card-3": {
      id: "card-3",
      title: "Crear un prototipo de analítica",
      details: "Diseñar la vista inicial del panel y sus datos principales.",
    },
    "card-4": {
      id: "card-4",
      title: "Unificar los nombres de estado",
      details: "Mantener etiquetas claras y coherentes en todo el tablero.",
    },
    "card-5": {
      id: "card-5",
      title: "Diseñar las tarjetas",
      details: "Mejorar la jerarquía y el espaciado para leer las tareas de un vistazo.",
    },
    "card-6": {
      id: "card-6",
      title: "Revisar las interacciones",
      details: "Comprobar los estados al pasar el cursor, enfocar y cargar.",
    },
    "card-7": {
      id: "card-7",
      title: "Publicar la página de marketing",
      details: "Texto aprobado y recursos gráficos listos para publicar.",
    },
    "card-8": {
      id: "card-8",
      title: "Cerrar el ciclo de incorporación",
      details: "Documentar los cambios y compartirlos con el equipo.",
    },
  },
};
