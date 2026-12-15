import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GroupProfilePanel from "./group-profile-panel";
import type { Chat, GroupProfile } from "@/interfaces/ChatInterface";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  propose: vi.fn(),
  archive: vi.fn(),
  leave: vi.fn(),
  remove: vi.fn(),
  role: vi.fn(),
  add: vi.fn(),
  search: vi.fn(),
  update: vi.fn(),
  avatar: vi.fn(),
  accept: vi.fn(),
  cancel: vi.fn(),
  decline: vi.fn(),
}));
vi.mock("@/services/chats", () => ({
  fetchGroupProfile: mocks.fetch,
  proposeOwnershipTransfer: mocks.propose,
  archiveGroup: mocks.archive,
  leaveGroup: mocks.leave,
  removeGroupParticipant: mocks.remove,
  updateParticipantRole: mocks.role,
  addGroupParticipants: mocks.add,
  searchUsers: mocks.search,
  updateGroup: mocks.update,
  uploadGroupAvatar: mocks.avatar,
  acceptOwnershipTransfer: mocks.accept,
  cancelOwnershipTransfer: mocks.cancel,
  declineOwnershipTransfer: mocks.decline,
}));

const baseProfile: GroupProfile = {
  id: 25, name: "Equipo", is_group: true, avatar_url: null, created_by: 1,
  created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
  participants: [
    { id: 1, name: "Creadora", avatar_url: null, role: "creator" },
    { id: 2, name: "Admin", avatar_url: null, role: "admin", email: "admin@example.test" } as never,
    { id: 3, name: "Miembro", avatar_url: null, role: "member", phone: "12345" } as never,
  ],
};

function chatFor(profile: GroupProfile, userId: number): Chat {
  return {
    ...profile,
    unread_count: 0,
    pivot: { user_id: userId, conversation_id: profile.id, last_read_at: null },
    latest_message: null,
  };
}

function renderPanel(profile: GroupProfile, userId: number) {
  mocks.fetch.mockResolvedValue(profile);
  const chat = chatFor(profile, userId);
  return render(<GroupProfilePanel chat={chat} userId={userId} onClose={vi.fn()} onUpdated={vi.fn()} onArchived={vi.fn()} onLeft={vi.fn()} />);
}

beforeEach(() => {
  mocks.fetch.mockReset();
  mocks.propose.mockReset().mockResolvedValue({ message: "Pendiente" });
  mocks.archive.mockReset().mockResolvedValue(undefined);
  mocks.leave.mockReset().mockResolvedValue(undefined);
  mocks.remove.mockReset().mockResolvedValue(undefined);
  mocks.role.mockReset().mockResolvedValue(undefined);
  mocks.add.mockReset();
  mocks.search.mockReset().mockResolvedValue([]);
  mocks.update.mockReset();
  mocks.avatar.mockReset().mockResolvedValue({ avatar_url: "/api/conversations/25/avatar" });
  mocks.accept.mockReset().mockResolvedValue(undefined);
  mocks.cancel.mockReset().mockResolvedValue(undefined);
  mocks.decline.mockReset().mockResolvedValue(undefined);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  Object.defineProperty(URL, "createObjectURL", { value: vi.fn().mockReturnValue("blob:grupo"), configurable: true });
  Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
});

describe("perfil y gestión de grupos", () => {
  it("muestra la presencia en vivo recibida por prop por encima del valor REST", async () => {
    const profile = {
      ...baseProfile,
      participants: baseProfile.participants.map((person) => ({ ...person, is_online: false })),
    };
    mocks.fetch.mockResolvedValue(profile);
    const chat = chatFor(profile, 1);
    render(<GroupProfilePanel
      chat={chat}
      userId={1}
      isOnline={(person) => person.id === 2}
      onClose={vi.fn()}
      onUpdated={vi.fn()}
      onArchived={vi.fn()}
      onLeft={vi.fn()}
    />);

    const adminRow = (await screen.findByText("Admin")).closest("li")!;
    expect(within(adminRow).getByText(/Administrador · En línea/)).toBeInTheDocument();
    const memberRow = screen.getByText("Miembro").closest("li")!;
    expect(within(memberRow).getByText(/Miembro · Desconectado/)).toBeInTheDocument();
  });

  it("muestra sólo nombre/rol y deja la transferencia pendiente sin cambiar roles", async () => {
    const user = userEvent.setup();
    renderPanel(baseProfile, 1);

    const memberRow = (await screen.findAllByText("Miembro"))[0].closest("li");
    expect(memberRow).not.toBeNull();
    await user.click(within(memberRow!).getByRole("button", { name: "Proponer transferencia" }));

    expect(mocks.propose).toHaveBeenCalledWith(25, 3);
    expect(await screen.findByRole("status")).toHaveTextContent("pendiente de aceptación");
    expect(within(memberRow!).getAllByText("Miembro")).toHaveLength(2);
    expect(screen.queryByText("admin@example.test")).not.toBeInTheDocument();
    expect(screen.queryByText("12345")).not.toBeInTheDocument();
  });

  it("no permite a un admin modificar a otros admins", async () => {
    const adminProfile = {
      ...baseProfile,
      participants: [
        { id: 1, name: "Creadora", avatar_url: null, role: "creator" as const },
        { id: 2, name: "Admin", avatar_url: null, role: "admin" as const },
        { id: 3, name: "Otro admin", avatar_url: null, role: "admin" as const },
        { id: 4, name: "Miembro", avatar_url: null, role: "member" as const },
      ],
    };
    renderPanel(adminProfile, 2);

    const otherAdmin = (await screen.findByText("Otro admin")).closest("li");
    const member = screen.getAllByText("Miembro")[0].closest("li");
    expect(within(otherAdmin!).queryByRole("button", { name: "Quitar" })).not.toBeInTheDocument();
    expect(within(member!).getByRole("button", { name: "Quitar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archivar grupo" })).not.toBeInTheDocument();
  });

  it("deja un grupo archivado sólo en modo lectura", async () => {
    const archivedProfile = { ...baseProfile, archived_at: "2026-01-02T00:00:00Z" };
    renderPanel(archivedProfile, 1);

    expect(await screen.findByText("Archivado · solo lectura")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archivar grupo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cambiar foto" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Proponer transferencia" })).not.toBeInTheDocument();
  });

  it("muestra la oferta pendiente y permite al destinatario aceptarla", async () => {
    const user = userEvent.setup();
    const pendingProfile = {
      ...baseProfile,
      pending_transfer: { id: 9, requested_by_id: 1, target_id: 3, created_at: "2026-01-02T00:00:00Z" },
    };
    renderPanel(pendingProfile, 3);

    expect(await screen.findByText(/Transferencia pendiente/)).toBeInTheDocument();
    expect(screen.getByText(/Creadora propuso a Miembro/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Aceptar transferencia" }));

    expect(mocks.accept).toHaveBeenCalledWith(25);
    expect(await screen.findByRole("status")).toHaveTextContent("Ahora eres creador del grupo");
  });

  it("actualiza la foto sin perder participantes ni rol", async () => {
    const user = userEvent.setup();
    renderPanel(baseProfile, 1);

    const file = new File(["foto"], "grupo.png", { type: "image/png" });
    await user.upload(await screen.findByLabelText("Seleccionar foto del grupo"), file);

    expect(mocks.avatar).toHaveBeenCalledWith(25, file);
    expect(await screen.findByRole("status")).toHaveTextContent("Foto del grupo actualizada");
    // Los participantes y el rol de creador siguen visibles tras fusionar avatar_url.
    expect(screen.getByText("Equipo")).toBeInTheDocument();
    expect(screen.getByText("Creador")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Archivar grupo" })).toBeInTheDocument();
  });

  it("vuelve a consultar el perfil cuando cambia refreshKey tras una transición de transferencia", async () => {
    const pendingProfile = {
      ...baseProfile,
      pending_transfer: { id: 9, requested_by_id: 1, target_id: 3, created_at: "2026-01-02T00:00:00Z" },
    };
    mocks.fetch.mockReset().mockResolvedValueOnce(pendingProfile).mockResolvedValueOnce(baseProfile);
    const view = render(<GroupProfilePanel
      chat={chatFor(baseProfile, 1)}
      userId={1}
      refreshKey={0}
      onClose={vi.fn()}
      onUpdated={vi.fn()}
      onArchived={vi.fn()}
      onLeft={vi.fn()}
    />);

    expect(await screen.findByText(/Transferencia pendiente/)).toBeInTheDocument();
    view.rerender(<GroupProfilePanel
      chat={chatFor(baseProfile, 1)}
      userId={1}
      refreshKey={1}
      onClose={vi.fn()}
      onUpdated={vi.fn()}
      onArchived={vi.fn()}
      onLeft={vi.fn()}
    />);

    await waitFor(() => expect(mocks.fetch).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(/Transferencia pendiente/)).not.toBeInTheDocument());
  });

  it("permite al creador cancelar su oferta y al destinatario rechazarla", async () => {
    const user = userEvent.setup();
    const pendingProfile = {
      ...baseProfile,
      pending_transfer: { id: 9, requested_by_id: 1, target_id: 3, created_at: "2026-01-02T00:00:00Z" },
    };
    const requesterView = renderPanel(pendingProfile, 1);
    await user.click(await screen.findByRole("button", { name: "Cancelar oferta" }));
    expect(mocks.cancel).toHaveBeenCalledWith(25);
    requesterView.unmount();

    renderPanel(pendingProfile, 3);
    await user.click(await screen.findByRole("button", { name: "Rechazar transferencia" }));
    expect(mocks.decline).toHaveBeenCalledWith(25);
  });
});
