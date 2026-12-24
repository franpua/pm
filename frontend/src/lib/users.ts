export type User = {
  id: string;
  username: string;
  is_admin: boolean;
};

export type UserSummary = User & { board_count: number };

// Deben coincidir con Username y Password de backend/app/schemas.py.
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 200;
export const MAX_USERNAME_LENGTH = 50;

// Devuelven el aviso para el usuario, o "" si el dato es válido.
export const usernameError = (username: string) =>
  /^[\p{L}\p{N}_.-]{3,50}$/u.test(username.trim())
    ? ""
    : "El usuario debe tener entre 3 y 50 letras, números, puntos o guiones, sin espacios.";

export const passwordError = (password: string) =>
  password.length >= MIN_PASSWORD_LENGTH
    ? ""
    : `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
