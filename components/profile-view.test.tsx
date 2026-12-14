import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProfileView from "./profile-view";
import { useStore } from "@/hooks/store";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  update: vi.fn(),
  upload: vi.fn(),
  requestEmail: vi.fn(),
}));
vi.mock("@/services/profile", () => ({
  fetchProfile: mocks.fetch,
  updateProfile: mocks.update,
  uploadProfileAvatar: mocks.upload,
  requestEmailChange: mocks.requestEmail,
}));

const profile = { id: 2, name: "Ana Prueba", email: "ana@example.test", phone: "12345", avatar: null, email_verified_at: null };

describe("perfil personal", () => {
  beforeEach(() => {
    mocks.fetch.mockReset().mockResolvedValue(profile);
    mocks.update.mockReset().mockResolvedValue(profile);
    mocks.upload.mockReset().mockResolvedValue({ avatar_url: "/api/users/2/avatar" });
    mocks.requestEmail.mockReset().mockResolvedValue({ message: "Solicitud recibida" });
    useStore.getState().clearUser();
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn().mockReturnValue("blob:avatar"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
  });

  it("carga los datos reales y no muestra un campo de biografía", async () => {
    render(<ProfileView onBack={vi.fn()} onLogout={vi.fn()} />);

    expect((await screen.findAllByText("Ana Prueba")).length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Correo actual")).toHaveValue("ana@example.test");
    expect(screen.queryByLabelText(/bio|biografía/i)).not.toBeInTheDocument();
  });

  it("guarda name y phone sin cambiar directamente el correo", async () => {
    const user = userEvent.setup();
    render(<ProfileView onBack={vi.fn()} onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: "Editar" }));
    await user.clear(screen.getByLabelText("Nombre"));
    await user.type(screen.getByLabelText("Nombre"), "Ana Nueva");
    await user.clear(screen.getByLabelText("Teléfono"));
    await user.type(screen.getByLabelText("Teléfono"), "98765");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(mocks.update).toHaveBeenCalledWith({ name: "Ana Nueva", phone: "98765" });
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent("Perfil actualizado");
  });

  it("fusiona avatar_url tras subir foto sin perder los datos del perfil", async () => {
    const user = userEvent.setup();
    render(<ProfileView onBack={vi.fn()} onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: "Editar" }));
    const file = new File(["foto"], "foto.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Seleccionar foto de perfil"), file);
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(mocks.upload).toHaveBeenCalledWith(file);
    expect(await screen.findByRole("status")).toHaveTextContent("Perfil actualizado");
    // El nombre y el correo siguen presentes: no se reemplazó el perfil por la respuesta de la foto.
    expect(screen.getAllByText("Ana Prueba").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Correo actual")).toHaveValue("ana@example.test");
    expect(useStore.getState().user).toMatchObject({
      id: 2,
      name: "Ana Prueba",
      email: "ana@example.test",
      phone: "12345",
      avatar_url: "/api/users/2/avatar",
    });
  });

  it("solicita cambio de email por separado y conserva visible el actual", async () => {
    const user = userEvent.setup();
    render(<ProfileView onBack={vi.fn()} onLogout={vi.fn()} />);

    const currentEmail = await screen.findByLabelText("Correo actual");
    expect(currentEmail).toHaveValue("ana@example.test");
    await user.clear(screen.getByLabelText("Nuevo correo electrónico"));
    await user.type(screen.getByLabelText("Nuevo correo electrónico"), "ana.nueva@example.test");
    await user.click(screen.getByRole("button", { name: "Enviar confirmación" }));

    expect(mocks.requestEmail).toHaveBeenCalledWith("ana.nueva@example.test");
    expect(currentEmail).toHaveValue("ana@example.test");
    expect(await screen.findByRole("status")).toHaveTextContent("Tu correo actual sigue activo");
  });
});
