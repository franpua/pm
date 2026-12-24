export const getErrorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "No se pudo completar la operación. Inténtalo de nuevo.";
