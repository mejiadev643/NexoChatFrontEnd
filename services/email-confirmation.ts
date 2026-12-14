import api from "./network";

// El token sólo viaja en el POST deliberado; nunca se incluye en una URL ni se registra.
export async function confirmEmailChange(token: string): Promise<void> {
  await api.post("/api/profile/email-change/confirm", { token }, {
    withCredentials: false,
    withXSRFToken: false,
  });
}
