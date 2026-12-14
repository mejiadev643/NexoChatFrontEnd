"use client";

import { useState } from "react";
import { CheckCircle2, MailCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmEmailChange } from "@/services/email-confirmation";

type ConfirmationState = "ready" | "confirming" | "success" | "rejected" | "error";

function rejectionMessage(error: unknown): string {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 422) return "El enlace no es válido, venció o ya se utilizó. Tu correo actual no cambió.";
  if (status === 429) return "Se alcanzó el límite de intentos. Espera un momento antes de volver a intentarlo.";
  return "No se pudo confirmar el cambio. Comprueba tu conexión e inténtalo de nuevo.";
}

export default function EmailConfirmation({ token }: { token: string }) {
  const [state, setState] = useState<ConfirmationState>(token ? "ready" : "rejected");
  const [message, setMessage] = useState(token ? "" : "Falta el enlace de confirmación. Solicita un nuevo correo desde tu perfil.");

  const confirm = async () => {
    if (!token || state === "confirming" || state === "success") return;
    setState("confirming");
    setMessage("");
    try {
      await confirmEmailChange(token);
      setState("success");
      setMessage("Tu correo electrónico se actualizó correctamente.");
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response?.status;
      setState(status === 422 ? "rejected" : "error");
      setMessage(rejectionMessage(error));
    }
  };

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-10">
      <meta name="referrer" content="no-referrer" />
      <section className="w-full max-w-lg rounded-2xl border bg-card p-6 shadow-sm sm:p-9" aria-labelledby="email-confirm-title">
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden="true">
          {state === "success" ? <CheckCircle2 className="h-6 w-6" /> : state === "rejected" ? <XCircle className="h-6 w-6" /> : <MailCheck className="h-6 w-6" />}
        </div>
        <p className="text-sm text-muted-foreground">NexoChat · Seguridad de la cuenta</p>
        <h1 id="email-confirm-title" className="mt-2 text-2xl font-semibold">Confirmar cambio de correo</h1>
        {state === "ready" && <p className="mt-3 text-sm leading-6 text-muted-foreground">Al confirmar, se actualizará el correo de tu cuenta. Este enlace es de un solo uso y vence a los 60 minutos.</p>}
        {message && <p role={state === "error" || state === "rejected" ? "alert" : "status"} className="mt-4 rounded-lg border p-3 text-sm leading-6">{message}</p>}
        {state === "ready" && <Button type="button" className="mt-6 w-full" onClick={() => void confirm()}>Confirmar cambio de email</Button>}
        {state === "confirming" && <Button type="button" className="mt-6 w-full" disabled aria-busy="true">Confirmando…</Button>}
        {state === "error" && <Button type="button" className="mt-6 w-full" onClick={() => void confirm()}>Reintentar confirmación</Button>}
        {state === "success" && <p className="mt-6 text-sm text-muted-foreground">Ya puedes cerrar esta página. El enlace no puede volver a utilizarse.</p>}
        {state === "rejected" && <p className="mt-6 text-sm text-muted-foreground">Vuelve a tu perfil e inicia una nueva solicitud si todavía quieres cambiar el correo.</p>}
      </section>
    </main>
  );
}
