import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import LoginPage from "./login-page";

describe("LoginPage", () => {
  it("muestra textos en español y envía las credenciales", async () => {
    const onLogin = vi.fn().mockResolvedValue(undefined);
    const onRegister = vi.fn().mockResolvedValue(undefined);
    const onClearError = vi.fn();
    const user = userEvent.setup();

    render(<LoginPage onLogin={onLogin} onRegister={onRegister} onClearError={onClearError} />);

    expect(screen.getByText("Bienvenido a NexoChat")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Correo electrónico"), "ana@example.test");
    await user.type(screen.getByLabelText("Contraseña"), "password123");
    await user.click(screen.getByRole("button", { name: "Ingresar" }));

    expect(onLogin).toHaveBeenCalledWith("ana@example.test", "password123");
    expect(onRegister).not.toHaveBeenCalled();
  });

  it("permite crear una cuenta desde el modo de registro", async () => {
    const onLogin = vi.fn().mockResolvedValue(undefined);
    const onRegister = vi.fn().mockResolvedValue(undefined);
    const onClearError = vi.fn();
    const user = userEvent.setup();

    render(<LoginPage onLogin={onLogin} onRegister={onRegister} onClearError={onClearError} />);

    await user.click(screen.getByRole("button", { name: "Regístrate" }));
    expect(screen.getByText("Crea tu cuenta")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Nombre"), "Ana Prueba");
    await user.type(screen.getByLabelText("Correo electrónico"), "ana@example.test");
    await user.type(screen.getByLabelText("Contraseña"), "password123");
    await user.type(screen.getByLabelText("Confirmar contraseña"), "password123");
    await user.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(onClearError).toHaveBeenCalled();
    expect(onRegister).toHaveBeenCalledWith(
      "Ana Prueba",
      "ana@example.test",
      "password123",
      "password123",
    );
    expect(onLogin).not.toHaveBeenCalled();
  });

  it("muestra el error de credenciales", () => {
    render(
      <LoginPage
        onLogin={vi.fn()}
        onRegister={vi.fn()}
        onClearError={vi.fn()}
        error="Credenciales inválidas"
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Credenciales inválidas");
  });
});
