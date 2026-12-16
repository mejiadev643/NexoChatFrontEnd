import api from "@/services/network";
import { resolveBrowserHost } from "@/lib/runtime-host";
import Echo from "laravel-echo";
import Pusher from "pusher-js";

let echoInstance: Echo<"reverb"> | null = null;

type PusherOptions = ConstructorParameters<typeof Pusher>[1];

/**
 * Autoriza canales privados usando el mismo cliente axios que el resto de la API.
 * Así la petición lleva la cookie httpOnly y el token CSRF, algo que el
 * transporte AJAX interno de Pusher no garantiza entre orígenes.
 */
function createAuthorizer() {
  return (channel: { name: string }) => ({
    authorize: (socketId: string, callback: (error: Error | null, data: unknown) => void) => {
      api
        .post("/broadcasting/auth", {
          socket_id: socketId,
          channel_name: channel.name,
        })
        .then((response) => callback(null, response.data))
        .catch((error) => callback(error as Error, null));
    },
  });
}

export const initializeEcho = (): Echo<"reverb"> | null => {
  if (typeof window === "undefined") {
    return null;
  }

  if (echoInstance) {
    return echoInstance;
  }

  // Reverb escucha en el mismo host que la página; `localhost` configurado
  // sólo sería válido en el equipo servidor, no en clientes de la LAN.
  const wsHost = resolveBrowserHost(process.env.NEXT_PUBLIC_REVERB_HOST || null, window.location.hostname);
  const wsPort = parseInt(process.env.NEXT_PUBLIC_REVERB_PORT || "8011", 10);

  const pusher = new Pusher(process.env.NEXT_PUBLIC_REVERB_APP_KEY || "", {
    wsHost,
    wsPort,
    wssPort: wsPort,
    forceTLS: false,
    enabledTransports: ["ws", "wss"],
    cluster: "",
    authorizer: createAuthorizer() as PusherOptions["authorizer"],
  });

  echoInstance = new Echo<"reverb">({
    broadcaster: "reverb",
    client: pusher,
  });

  return echoInstance;
};
