import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ConfirmEmailPage, { metadata } from "./page";

const mocks = vi.hoisted(() => ({ confirm: vi.fn() }));
vi.mock("@/services/email-confirmation", () => ({ confirmEmailChange: mocks.confirm }));

describe("GET de confirmación de correo", () => {
  it("renderiza el enlace sin hacer petición mutante y aplica no-referrer", async () => {
    const page = await ConfirmEmailPage({ searchParams: Promise.resolve({ token: "token-ficticio" }) });
    render(page);

    expect(screen.getByRole("button", { name: "Confirmar cambio de email" })).toBeInTheDocument();
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(metadata.referrer).toBe("no-referrer");
  });
});
