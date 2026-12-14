import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from "./page";
import { useStore } from "@/hooks/store";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
}));

vi.mock("@/services/login", () => ({
  getUser: mocks.getUser,
  login: mocks.login,
  logout: mocks.logout,
  register: mocks.register,
}));

vi.mock("@/components/login-page", () => ({
  default: ({
    onRegister,
    error,
  }: {
    onRegister: (
      name: string,
      email: string,
      password: string,
      passwordConfirmation: string,
    ) => Promise<void>;
    error?: string | null;
  }) => (
    <div>
      <p>Pantalla de login</p>
      {error && <p role="alert">{error}</p>}
      <button
        onClick={() =>
          void onRegister("Ana Prueba", "ana@example.test", "password123", "password123")
        }
      >
        Enviar registro
      </button>
    </div>
  ),
}));

vi.mock("@/components/chat-dashboard", () => ({
  default: ({ onLogout }: { onLogout: () => void }) => (
    <div>
      <p>Panel de chat</p>
      <button onClick={onLogout}>Cerrar sesión</button>
    </div>
  ),
}));

describe("Home", () => {
  beforeEach(() => {
    useStore.getState().clearUser();
    mocks.getUser.mockReset();
    mocks.login.mockReset();
    mocks.logout.mockReset();
    mocks.register.mockReset();
  });

  it("muestra el login cuando /api/profile responde 401", async () => {
    mocks.getUser.mockRejectedValue(new Error("401"));

    render(<Home />);

    expect(screen.getByText("Verificando sesión…")).toBeInTheDocument();
    expect(await screen.findByText("Pantalla de login")).toBeInTheDocument();
  });

  it("restaura la sesión y permite cerrar sesión", async () => {
    mocks.getUser.mockResolvedValue({
      status: 200,
      data: { user: { id: 1, name: "Ana", email: "ana@example.test" } },
    });
    mocks.logout.mockResolvedValue({ status: 204 });

    const user = userEvent.setup();
    render(<Home />);

    expect(await screen.findByText("Panel de chat")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cerrar sesión" }));

    expect(mocks.logout).toHaveBeenCalled();
    expect(await screen.findByText("Pantalla de login")).toBeInTheDocument();
  });

  it("abre el chat cuando el registro crea la cuenta y la sesión", async () => {
    mocks.getUser.mockRejectedValue(new Error("401"));
    mocks.register.mockResolvedValue({
      status: 201,
      data: { user: { id: 2, name: "Ana Prueba", email: "ana@example.test" } },
    });

    const user = userEvent.setup();
    render(<Home />);

    await user.click(await screen.findByRole("button", { name: "Enviar registro" }));

    expect(mocks.register).toHaveBeenCalledWith(
      "Ana Prueba",
      "ana@example.test",
      "password123",
      "password123",
    );
    expect(await screen.findByText("Panel de chat")).toBeInTheDocument();
  });

  it("muestra que la confirmación de contraseña no coincide", async () => {
    mocks.getUser.mockRejectedValue(new Error("401"));
    mocks.register.mockRejectedValue({
      response: {
        status: 422,
        data: { errors: { password: ["validation.confirmed"] } },
      },
    });

    const user = userEvent.setup();
    render(<Home />);

    await user.click(await screen.findByRole("button", { name: "Enviar registro" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Las contraseñas no coinciden.",
    );
  });

  it("muestra un error claro si el correo ya está registrado", async () => {
    mocks.getUser.mockRejectedValue(new Error("401"));
    mocks.register.mockRejectedValue({
      response: {
        status: 422,
        data: { errors: { email: ["validation.unique"] } },
      },
    });

    const user = userEvent.setup();
    render(<Home />);

    await user.click(await screen.findByRole("button", { name: "Enviar registro" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ya existe una cuenta con ese correo.",
    );
  });
});
