import type { Metadata } from "next";
import EmailConfirmation from "@/components/email-confirmation";

export const metadata: Metadata = {
  title: "Confirmar cambio de correo · NexoChat",
  referrer: "no-referrer",
};

export default async function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  return <EmailConfirmation token={token ?? ""} />;
}
