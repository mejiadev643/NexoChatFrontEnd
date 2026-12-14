// Resolución del host para el navegador.
//
// La app se abre por IP dentro de la LAN y también por localhost en el equipo
// de desarrollo. Si el frontend usa una URL de API con `localhost`, un cliente
// de la LAN intentaría conectarse a su propia máquina. Estas funciones permiten
// reescribir el host configurado por el host real de la página cuando es
// seguro hacerlo (loopback o IP privada).

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.toLowerCase());
}

/** IPv4 privada (RFC 1918) o rango de enlace local. */
export function isPrivateHost(host: string): boolean {
  const octets = host.split(".");
  if (octets.length !== 4) return false;
  const [first, second] = octets.map((part) => Number(part));
  if (![first, second].every((value) => Number.isInteger(value))) return false;
  return first === 10
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && second === 168)
    || (first === 169 && second === 254);
}

/**
 * Devuelve el host que debe usar el navegador para hablar con la API o Reverb.
 *
 * - Sin configuración, usa el host de la página.
 * - Configuración en loopback y página en IP/dominio: usa el host de la página.
 * - Configuración y página en IPs privadas distintas (IP antigua): usa la página.
 * - Dominios públicos configurados se respetan tal cual.
 */
export function resolveBrowserHost(configuredHost: string | null | undefined, pageHost: string): string {
  const normalizedPage = pageHost?.trim();
  if (!normalizedPage) return configuredHost?.trim() || normalizedPage;
  if (!configuredHost) return normalizedPage;

  const configured = configuredHost.trim();
  // La página en localhost debe hablar con la API local, aunque una IP privada
  // antigua siga en la configuración.
  if (isLoopbackHost(normalizedPage) && isPrivateHost(configured)) return normalizedPage;
  if (isLoopbackHost(configured) && !isLoopbackHost(normalizedPage)) return normalizedPage;
  if (isPrivateHost(configured) && isPrivateHost(normalizedPage) && configured !== normalizedPage) return normalizedPage;
  return configured;
}
