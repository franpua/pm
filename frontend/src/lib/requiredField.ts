import type { FormEvent } from "react";

type Field = HTMLInputElement | HTMLTextAreaElement;

// El aviso nativo de campo obligatorio sale en el idioma del navegador.
export const requiredField = {
  required: true,
  onInvalid: (event: FormEvent<Field>) =>
    event.currentTarget.setCustomValidity("Completa este campo."),
  onInput: (event: FormEvent<Field>) =>
    event.currentTarget.setCustomValidity(""),
};
