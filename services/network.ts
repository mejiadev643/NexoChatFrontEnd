import axios from "axios";
import { resolveBrowserHost } from "@/lib/runtime-host";

const DEFAULT_API_PORT = "8000";

/**
 * La API corre en el mismo host que la página pero en otro puerto. Se resuelve
 * en tiempo de ejecución para que la misma compilación funcione en localhost y
 * desde otra máquina de la LAN (donde `localhost` apuntaría al cliente).
 */
function resolveApiBaseUrl(): string | undefined {
  const configured = process.env.NEXT_PUBLIC_API_URL;
  if (typeof window === "undefined") return configured;

  const pageHost = window.location.hostname;
  let configuredHost: string | null = null;
  let port = DEFAULT_API_PORT;
  let protocol = window.location.protocol;

  if (configured) {
    try {
      const url = new URL(configured);
      configuredHost = url.hostname;
      port = url.port || DEFAULT_API_PORT;
      protocol = url.protocol;
    } catch {
      return configured;
    }
  }

  const host = resolveBrowserHost(configuredHost, pageHost);
  const isIpv6 = host.includes(":");
  return `${protocol}//${isIpv6 ? `[${host}]` : host}:${port}`;
}

// Cliente único para REST. La autenticación viaja en la cookie de sesión
// httpOnly; axios solo adjunta el token CSRF en la cabecera X-XSRF-TOKEN.
const api = axios.create({
  baseURL: resolveApiBaseUrl(),
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
  withCredentials: true,
  // Axios no agrega X-XSRF-TOKEN en solicitudes cross-origin si no se activa.
  // El frontend y la API usan puertos diferentes aunque compartan host.
  withXSRFToken: true,
  xsrfCookieName: "XSRF-TOKEN",
  xsrfHeaderName: "X-XSRF-TOKEN",
  timeout: 10000,
});

export default api;
