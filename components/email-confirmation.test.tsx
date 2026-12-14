import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import EmailConfirmation from "./email-confirmation";
import { server } from "@/tests/msw";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("confirmación de cambio de correo", () => {
  it("no muta al abrir la página; sólo hace POST al pulsar confirmar", async () => {
    let posts = 0;
    let submittedToken: unknown;
    server.use(http.post("http://localhost:8000/api/profile/email-change/confirm", async ({ request }) => {
      posts += 1;
      expect(new URL(request.url).search).toBe("");
      expect(request.headers.get("cookie")).toBeNull();
      submittedToken = (await request.json() as { token: string }).token;
      return HttpResponse.json({ message: "Correo actualizado" });
    }));
    const user = userEvent.setup();
    render(<EmailConfirmation token="token-ficticio" />);

    expect(posts).toBe(0);
    await user.click(screen.getByRole("button", { name: "Confirmar cambio de email" }));

    expect(await screen.findByText("Tu correo electrónico se actualizó correctamente.")).toBeInTheDocument();
    expect(posts).toBe(1);
    expect(submittedToken).toBe("token-ficticio");
  });

  it("muestra rechazo sin imprimir ni revelar el token en la interfaz", async () => {
    const token = "token-sensible-ficticio";
    server.use(http.post("http://localhost:8000/api/profile/email-change/confirm", () =>
      HttpResponse.json({ message: "El enlace ya no está disponible" }, { status: 422 })));
    const user = userEvent.setup();
    render(<EmailConfirmation token={token} />);

    await user.click(screen.getByRole("button", { name: "Confirmar cambio de email" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("El enlace no es válido, venció o ya se utilizó");
    expect(document.body.textContent).not.toContain(token);
  });

  it("no ofrece POST si el enlace llegó sin token", () => {
    render(<EmailConfirmation token="" />);

    expect(screen.getByRole("alert")).toHaveTextContent("Falta el enlace de confirmación");
    expect(screen.queryByRole("button", { name: "Confirmar cambio de email" })).not.toBeInTheDocument();
  });
});
