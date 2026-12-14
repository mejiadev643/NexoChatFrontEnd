import api from "./network";

/**
 * Inicializa las cookies de sesión y CSRF.
 * Debe llamarse antes del primer POST, PUT o DELETE.
 */
export async function csrf() {
  await api.get("/sanctum/csrf-cookie");
}

/**
 * Inicia sesión. El backend responde con el usuario y establece la cookie
 * httpOnly; el frontend no recibe ni guarda ningún token.
 */
export async function login(email: string, password: string) {
  await csrf();
  return api.post("/api/login", { email, password });
}

/**
 * Crea la cuenta e inicia sesión mediante la cookie httpOnly que entrega Laravel.
 */
export async function register(
  name: string,
  email: string,
  password: string,
  passwordConfirmation: string,
) {
  await csrf();
  return api.post("/api/register", {
    name,
    email,
    password,
    password_confirmation: passwordConfirmation,
  });
}

export async function logout() {
  return api.post("/api/logout");
}

export async function ping() {
  return api.get("/api/ping");
}

export async function getUser() {
  return api.get("/api/profile");
}
