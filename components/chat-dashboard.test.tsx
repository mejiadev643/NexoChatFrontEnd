import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatDashboard, { mergeGroupProfile } from "./chat-dashboard";
import { useStore } from "@/hooks/store";
import type { Message } from "@/interfaces/MessageInterface";
import type { Chat, GroupProfile } from "@/interfaces/ChatInterface";

const mocks = vi.hoisted(() => ({
  fetchChats: vi.fn(),
  fetchMessages: vi.fn(),
  searchUsers: vi.fn(),
  createChat: vi.fn(),
  sendMessage: vi.fn(),
  upload: vi.fn(),
  read: vi.fn(),
  download: vi.fn(),
  fetchPreviewImage: vi.fn(),
  addReaction: vi.fn(),
  removeReaction: vi.fn(),
  pinMessage: vi.fn(),
  unpinMessage: vi.fn(),
  deleteConversation: vi.fn(),
  editMessage: vi.fn(),
  viewOnceMessage: vi.fn(),
  downloadViewOnceAttachment: vi.fn(),
  fetchUserAvatar: vi.fn(),
  fetchConversationAvatar: vi.fn(),
  echo: vi.fn(),
  profile: vi.fn(),
  acceptTransfer: vi.fn(),
  declineTransfer: vi.fn(),
  playSound: vi.fn(),
  playMentionSound: vi.fn(),
  unlockAudio: vi.fn(),
  soundEnabled: vi.fn(),
  setSoundEnabled: vi.fn(),
}));
vi.mock("@/services/chats", () => ({
  fetchChats: mocks.fetchChats,
  fetchMessages: mocks.fetchMessages,
  searchUsers: mocks.searchUsers,
  createChat: mocks.createChat,
  sendMessage: mocks.sendMessage,
  uploadMessageAttachment: mocks.upload,
  markMessagesAsRead: mocks.read,
  downloadMessageAttachment: mocks.download,
  fetchMessagePreviewImage: mocks.fetchPreviewImage,
  // La normalización real se prueba en services/chats.test.ts; aquí basta la identidad.
  safeMessage: (message: Message) => message,
  addMessageReaction: mocks.addReaction,
  removeMessageReaction: mocks.removeReaction,
  pinMessage: mocks.pinMessage,
  unpinMessage: mocks.unpinMessage,
  deleteConversation: mocks.deleteConversation,
  editMessage: mocks.editMessage,
  viewOnceMessage: mocks.viewOnceMessage,
  downloadViewOnceAttachment: mocks.downloadViewOnceAttachment,
  fetchUserAvatar: mocks.fetchUserAvatar,
  fetchConversationAvatar: mocks.fetchConversationAvatar,
  fetchGroupProfile: mocks.profile,
  updateGroup: vi.fn(),
  uploadGroupAvatar: vi.fn(),
  addGroupParticipants: vi.fn(),
  removeGroupParticipant: vi.fn(),
  updateParticipantRole: vi.fn(),
  leaveGroup: vi.fn(),
  proposeOwnershipTransfer: vi.fn(),
  acceptOwnershipTransfer: mocks.acceptTransfer,
  declineOwnershipTransfer: mocks.declineTransfer,
  cancelOwnershipTransfer: vi.fn(),
  archiveGroup: vi.fn(),
}));
vi.mock("@/hooks/useEcho", () => ({ useEcho: () => mocks.echo() }));
const themeMock = vi.hoisted(() => ({ setTheme: vi.fn() }));
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light", setTheme: themeMock.setTheme }),
}));
vi.mock("@/lib/notification-sound", () => ({
  playNotificationSound: mocks.playSound,
  playMentionSound: mocks.playMentionSound,
  unlockAudio: mocks.unlockAudio,
  isNotificationSoundEnabled: mocks.soundEnabled,
  setNotificationSoundEnabled: mocks.setSoundEnabled,
}));
// La vista de perfil se abre desde el panel; el flujo a probar es el Escape
// del dashboard, no el contenido del perfil (que tiene su propio test).
vi.mock("./profile-view", () => ({
  default: () => <div>Perfil de prueba</div>,
}));

const userResult = { id: 8, name: "Ana Prueba", avatar_url: null, is_online: true, email: "ana@example.test", phone: "12345" };
const directChat = {
  id: 10, name: null, is_group: false, avatar_url: null, created_by: 1,
  created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", unread_count: 0,
  pivot: { user_id: 1, conversation_id: 10, last_read_at: null },
  participants: [{ id: 1, name: "Cuenta", avatar_url: null }, { id: 8, name: "Ana Prueba", avatar_url: null, email: "ana@example.test" }],
  latest_message: null,
};

const groupChat = {
  ...directChat,
  id: 30,
  name: "Equipo",
  is_group: true,
  participants: [
    { id: 1, name: "Cuenta", avatar_url: null },
    { id: 8, name: "Ana Prueba", avatar_url: null },
    { id: 9, name: "Alba Ruiz", avatar_url: null },
    { id: 10, name: "Luis", avatar_url: null },
  ],
};

beforeEach(() => {
  useStore.getState().setUser({ id: 1, name: "Cuenta", email: "cuenta@example.test", avatar_url: null, phone: null, email_verified_at: null });
  mocks.fetchChats.mockReset().mockResolvedValue([]);
  mocks.fetchMessages.mockReset().mockResolvedValue([]);
  mocks.searchUsers.mockReset().mockResolvedValue([userResult]);
  mocks.createChat.mockReset().mockResolvedValue({ ...directChat, id: 20 });
  mocks.sendMessage.mockReset().mockResolvedValue({ id: 1 });
  mocks.upload.mockReset();
  mocks.read.mockReset().mockResolvedValue({ unread_count: 0 });
  mocks.download.mockReset().mockResolvedValue(new Blob(["audio"], { type: "audio/webm" }));
  mocks.fetchPreviewImage.mockReset().mockResolvedValue(new Blob(["preview"], { type: "image/png" }));
  mocks.addReaction.mockReset();
  mocks.removeReaction.mockReset();
  mocks.pinMessage.mockReset();
  mocks.unpinMessage.mockReset();
  mocks.deleteConversation.mockReset().mockResolvedValue(undefined);
  mocks.editMessage.mockReset();
  mocks.viewOnceMessage.mockReset();
  mocks.downloadViewOnceAttachment.mockReset();
  mocks.fetchUserAvatar.mockReset().mockResolvedValue(new Blob(["avatar"], { type: "image/png" }));
  mocks.fetchConversationAvatar.mockReset().mockResolvedValue(new Blob(["avatar"], { type: "image/png" }));
  mocks.profile.mockReset().mockResolvedValue(undefined);
  mocks.acceptTransfer.mockReset().mockResolvedValue(undefined);
  mocks.declineTransfer.mockReset().mockResolvedValue(undefined);
  mocks.playSound.mockReset();
  mocks.playMentionSound.mockReset();
  mocks.unlockAudio.mockReset();
  mocks.soundEnabled.mockReset().mockReturnValue(true);
  mocks.setSoundEnabled.mockReset();
  mocks.echo.mockReset().mockReturnValue(null);
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
  delete (window.navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
});

function makeEchoMock() {
  const handlers = new Map<string, (event: any) => void>();
  const subscriptionHandlers = new Map<string, () => void>();
  const connectionHandlers = new Map<string, () => void>();
  const connection = {
    state: "connected",
    bind: (event: string, handler: () => void) => connectionHandlers.set(event, handler),
    unbind: (event: string) => connectionHandlers.delete(event),
  };
  // Handlers del canal de presencia (`online`): here/joining/leaving.
  const presenceHandlers = new Map<string, (payload: any) => void>();
  const presenceStopListening = vi.fn();
  const presenceChannel = {
    here: (handler: (payload: any) => void) => { presenceHandlers.set("here", handler); },
    joining: (handler: (payload: any) => void) => { presenceHandlers.set("joining", handler); },
    leaving: (handler: (payload: any) => void) => { presenceHandlers.set("leaving", handler); },
    stopListening: presenceStopListening,
  };
  const echo = {
    connector: { pusher: { connection } },
    private: (name: string) => ({
      listen: (event: string, handler: (payload: any) => void) => { handlers.set(`${name}:${event}`, handler); },
      subscribed: (callback: () => void) => { subscriptionHandlers.set(name, callback); },
      stopListening: () => undefined,
    }),
    join: vi.fn(() => presenceChannel),
    leave: vi.fn(),
  };
  return { echo, handlers, subscriptionHandlers, connectionHandlers, presenceHandlers, presenceStopListening };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
}

function sampleMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: 44,
    conversation_id: 10,
    user_id: 8,
    content: "Mensaje original",
    type: "text",
    created_at: "2026-01-01T00:00:00Z",
    user: { id: 8, name: "Ana Prueba" },
    ...overrides,
  };
}

// Simula el portapapeles (imagen o texto) para los eventos `paste`.
function clipboardWithFile(file?: File, text = "") {
  return {
    items: file ? [{ kind: "file", type: file.type, getAsFile: () => file }] : [],
    files: file ? [file] : [],
    getData: () => text,
  } as unknown as DataTransfer;
}

function pageOf(startId: number, count: number): Message[] {
  return Array.from({ length: count }, (_, index) => sampleMessage({
    id: startId + index,
    content: `Mensaje ${startId + index}`,
  }));
}

class FakeMediaRecorder {
  static isTypeSupported = (type: string) => type === "audio/webm;codecs=opus";
  state: "inactive" | "recording" = "inactive";
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;

  constructor(_stream: MediaStream, options?: { mimeType?: string }) {
    this.mimeType = options?.mimeType ?? "";
  }

  start() { this.state = "recording"; }

  stop() {
    if (this.state === "inactive") return;
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["nota"], { type: this.mimeType.split(";")[0] }) });
    this.onstop?.();
  }
}

describe("panel de conversaciones", () => {
  it("fusiona perfil grupal con el resumen sin perder pivot, contador ni último mensaje", () => {
    const chat: Chat = {
      ...directChat,
      is_group: true,
      unread_count: 4,
      pivot: { user_id: 1, conversation_id: 10, last_read_at: "2026-01-01T00:00:00Z" },
      latest_message: { id: 20, conversation_id: 10, user_id: 8, content: "Resumen", type: "text", created_at: "2026-01-02T00:00:00Z" },
    };
    const profile: GroupProfile = {
      id: 10,
      name: "Equipo actualizado",
      is_group: true,
      avatar_url: "/api/conversations/10/avatar",
      created_by: 1,
      created_at: chat.created_at,
      updated_at: chat.updated_at,
      participants: chat.participants,
    };

    const merged = mergeGroupProfile(chat, profile);

    expect(merged).toMatchObject({
      name: "Equipo actualizado",
      unread_count: 4,
      pivot: chat.pivot,
      latest_message: chat.latest_message,
    });
  });

  it("muestra sólo campos permitidos en la búsqueda y reutiliza un chat directo existente", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await screen.findByRole("button", { name: /Ana Prueba/ });
    await user.type(screen.getByLabelText("Buscar personas por nombre o correo"), "ana@example.test");
    const result = await screen.findByRole("button", { name: /Ana Prueba.*En línea/ });

    expect(screen.queryByText("ana@example.test")).not.toBeInTheDocument();
    expect(screen.queryByText("12345")).not.toBeInTheDocument();
    await user.click(result);

    expect(mocks.createChat).not.toHaveBeenCalled();
    expect(mocks.fetchMessages).toHaveBeenCalledWith(10);
  });

  it("abre un chat recién creado aunque la lista oculte conversaciones vacías", async () => {
    const created = { ...directChat, id: 20 };
    // Mientras no tenga mensajes, el backend no lo devuelve en la lista.
    let visible: typeof directChat[] = [];
    mocks.fetchChats.mockImplementation(async () => visible);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.type(screen.getByLabelText("Buscar personas por nombre o correo"), "ana");
    await user.click(await screen.findByRole("button", { name: /Ana Prueba.*En línea/ }));

    await waitFor(() => expect(mocks.createChat).toHaveBeenCalledWith([8, 1]));
    expect(mocks.fetchMessages).toHaveBeenCalledWith(20);
    expect(screen.queryByText(/no apareció en la lista/)).not.toBeInTheDocument();
    expect(await screen.findByLabelText("Escribe un mensaje")).toBeInTheDocument();

    // Al enviar el primer mensaje deja de estar vacío y aparece en la lista.
    visible = [created];
    await user.type(screen.getByLabelText("Escribe un mensaje"), "hola");
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Ana Prueba/ })).toBeInTheDocument());
  });

  it("mantiene nombre/presencia sin avatar no compartido y sólo descarga el avatar cuando hay URL", async () => {
    const { echo } = makeEchoMock();
    mocks.echo.mockReturnValue(echo);
    mocks.searchUsers
      .mockResolvedValueOnce([{ id: 8, name: "Sin vínculo", avatar_url: null, is_online: true }])
      .mockResolvedValueOnce([{ id: 9, name: "Vínculo compartido", avatar_url: "/api/users/9/avatar", is_online: false }]);
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn().mockReturnValue("blob:avatar-autorizado"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);
    const search = screen.getByLabelText("Buscar personas por nombre o correo");

    await user.type(search, "sin vínculo");
    const unsharedResult = await screen.findByRole("button", { name: /Sin vínculo.*En línea/ });
    expect(unsharedResult).toBeInTheDocument();
    expect(within(unsharedResult).queryByRole("img")).not.toBeInTheDocument();
    expect(mocks.fetchUserAvatar).not.toHaveBeenCalled();

    await user.clear(search);
    await user.type(search, "vínculo compartido");
    expect(await screen.findByRole("button", { name: /Vínculo compartido.*Desconectado/ })).toBeInTheDocument();
    await waitFor(() => expect(mocks.fetchUserAvatar).toHaveBeenCalledWith(9));
  });

  it("usa el estado REST hasta que llega here y actualiza lista y búsqueda con joining/leaving", async () => {
    const { echo, presenceHandlers, presenceStopListening } = makeEchoMock();
    const offlineDirect = {
      ...directChat,
      participants: [
        { id: 1, name: "Cuenta", avatar_url: null },
        { id: 8, name: "Ana Prueba", avatar_url: null, is_online: false },
      ],
    };
    mocks.fetchChats.mockResolvedValue([offlineDirect]);
    mocks.searchUsers.mockResolvedValue([{ id: 8, name: "Ana Prueba", avatar_url: null, is_online: false }]);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    const { unmount } = render(<ChatDashboard onLogout={vi.fn()} />);

    // Antes del primer `here` manda el valor REST de la lista.
    expect(await screen.findByRole("button", { name: /Ana Prueba.*Desconectado/ })).toBeInTheDocument();
    await waitFor(() => expect(echo.join).toHaveBeenCalledWith("online"));
    await waitFor(() => expect(presenceHandlers.has("here")).toBe(true));

    // El `here` inicial deja a Ana fuera y después entra en tiempo real.
    act(() => presenceHandlers.get("here")?.([{ id: 1, name: "Cuenta" }]));
    act(() => presenceHandlers.get("joining")?.({ id: 8, name: "Ana Prueba" }));
    expect(await screen.findByRole("button", { name: /Ana Prueba.*En línea/ })).toBeInTheDocument();

    // La búsqueda comparte la misma fuente de verdad.
    await user.type(screen.getByLabelText("Buscar personas por nombre o correo"), "ana");
    expect(await screen.findByRole("button", { name: /Ana Prueba.*En línea/ })).toBeInTheDocument();
    act(() => presenceHandlers.get("leaving")?.({ id: 8, name: "Ana Prueba" }));
    expect(await screen.findByRole("button", { name: /Ana Prueba.*Desconectado/ })).toBeInTheDocument();

    unmount();
    expect(echo.leave).toHaveBeenCalledWith("online");
    expect(presenceStopListening).toHaveBeenCalledWith(".here");
    expect(presenceStopListening).toHaveBeenCalledWith(".joining");
    expect(presenceStopListening).toHaveBeenCalledWith(".leaving");
  });

  it("actualiza la cabecera del chat con la presencia del canal y distingue la conexión propia", async () => {
    const { echo, presenceHandlers } = makeEchoMock();
    const offlineDirect = {
      ...directChat,
      participants: [
        { id: 1, name: "Cuenta", avatar_url: null },
        { id: 8, name: "Ana Prueba", avatar_url: null, is_online: false },
      ],
    };
    mocks.fetchChats.mockResolvedValue([offlineDirect]);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba.*Desconectado/ }));
    await waitFor(() => expect(presenceHandlers.has("here")).toBe(true));
    const chatHeader = screen.getByRole("heading", { name: "Ana Prueba" }).closest("header");
    expect(chatHeader).not.toBeNull();
    // La cabecera muestra el respaldo REST y la conexión propia va etiquetada.
    expect(within(chatHeader as HTMLElement).getByText(/Desconectado/)).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Tu conexión: Conectado" })).toBeInTheDocument();

    act(() => presenceHandlers.get("here")?.([{ id: 1, name: "Cuenta" }]));
    act(() => presenceHandlers.get("joining")?.({ id: 8, name: "Ana Prueba" }));
    expect(await within(chatHeader as HTMLElement).findByText("En línea")).toBeInTheDocument();

    act(() => presenceHandlers.get("leaving")?.({ id: 8, name: "Ana Prueba" }));
    expect(await within(chatHeader as HTMLElement).findByText("Desconectado")).toBeInTheDocument();
  });

  it("no inventa presencia individual para grupos y conserva el número de participantes", async () => {
    const { echo, presenceHandlers } = makeEchoMock();
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await screen.findByRole("button", { name: /Equipo.*4 participantes/ });
    await waitFor(() => expect(presenceHandlers.has("here")).toBe(true));
    act(() => presenceHandlers.get("here")?.([{ id: 8, name: "Ana Prueba" }, { id: 9, name: "Alba Ruiz" }]));
    await user.click(screen.getByRole("button", { name: /Equipo.*4 participantes/ }));

    const chatHeader = screen.getByRole("heading", { name: "Equipo" }).closest("header");
    expect(within(chatHeader as HTMLElement).getByText(/4 participantes/)).toBeInTheDocument();
    expect(within(chatHeader as HTMLElement).queryByText("En línea")).not.toBeInTheDocument();
  });

  it("muestra en el perfil del grupo la presencia en vivo del canal", async () => {
    const { echo, presenceHandlers } = makeEchoMock();
    const profile = {
      ...groupChat,
      created_by: 1,
      pending_transfer: null,
      participants: groupChat.participants.map((person) => ({ ...person, role: person.id === 1 ? "creator" : "member", is_online: false })),
    };
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.profile.mockResolvedValue(profile);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(presenceHandlers.has("here")).toBe(true));
    act(() => presenceHandlers.get("here")?.([{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }]));
    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    await user.click(await screen.findByRole("button", { name: "Ver grupo" }));

    const panel = await screen.findByRole("dialog", { name: "Perfil del grupo" });
    const anaRow = (await within(panel).findByText("Ana Prueba")).closest("li")!;
    expect(within(anaRow).getByText(/Miembro · En línea/)).toBeInTheDocument();
    const albaRow = within(panel).getByText("Alba Ruiz").closest("li")!;
    expect(within(albaRow).getByText(/Miembro · Desconectado/)).toBeInTheDocument();
  });

  it("reconcilia los contadores desde message.read del canal privado del usuario", async () => {
    const handlers = new Map<string, (event: any) => void>();
    const connectionHandlers = new Map<string, () => void>();
    const connection = {
      state: "connected",
      bind: (event: string, handler: () => void) => connectionHandlers.set(event, handler),
      unbind: (event: string) => connectionHandlers.delete(event),
    };
    const fakeEcho = {
      connector: { pusher: { connection } },
      private: (name: string) => ({
        listen: (event: string, handler: (payload: any) => void) => { handlers.set(`${name}:${event}`, handler); },
        stopListening: () => undefined,
      }),
      leave: vi.fn(),
    };
    mocks.fetchChats.mockResolvedValue([{ ...directChat, unread_count: 7 }]);
    mocks.echo.mockReturnValue(fakeEcho);
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(handlers.has("user.1:.message.read")).toBe(true));
    act(() => handlers.get("user.1:.message.read")?.({ conversation_id: 10, user_id: 1, unread_count: 3 }));

    expect(await screen.findByLabelText("3 mensajes sin leer")).toBeInTheDocument();
    const connectedAgain = connectionHandlers.get("connected");
    expect(connectedAgain).toBeDefined();
    act(() => connectedAgain?.());
    await waitFor(() => expect(mocks.fetchChats).toHaveBeenCalledTimes(2));
  });

  it("muestra la oferta de transferencia en tiempo real y permite aceptarla", async () => {
    const handlers = new Map<string, (event: any) => void>();
    const fakeEcho = {
      connector: { pusher: { connection: { state: "connected", bind: () => undefined, unbind: () => undefined } } },
      private: (name: string) => ({
        listen: (event: string, handler: (payload: any) => void) => { handlers.set(`${name}:${event}`, handler); },
        subscribed: () => undefined,
        stopListening: () => undefined,
      }),
      leave: vi.fn(),
    };
    const group = { ...directChat, id: 30, is_group: true, name: "Equipo", participants: [{ id: 1, name: "Cuenta", avatar_url: null }, { id: 8, name: "Ana Prueba", avatar_url: null }] };
    mocks.fetchChats.mockResolvedValue([group]);
    mocks.profile.mockResolvedValue({
      ...group,
      pending_transfer: { id: 9, requested_by_id: 8, target_id: 1, created_at: "2026-01-02T00:00:00Z" },
    });
    mocks.echo.mockReturnValue(fakeEcho);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(handlers.has("user.1:.ownership.transfer.offered")).toBe(true));
    act(() => handlers.get("user.1:.ownership.transfer.offered")?.({
      conversation_id: 30,
      group_name: "Equipo",
      requested_by: { id: 8, name: "Ana Prueba", avatar_url: null },
    }));

    expect(await screen.findByText(/propuso transferirte la propiedad del grupo/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Aceptar transferencia" }));

    await waitFor(() => expect(mocks.acceptTransfer).toHaveBeenCalledWith(30));
    expect(await screen.findByText("Ahora eres creador del grupo.")).toBeInTheDocument();
  });

  it("suena al recibir mensajes fuera del chat activo y respeta el silencio", async () => {
    const { echo, handlers } = makeEchoMock();
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.echo.mockReturnValue(echo);
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(handlers.has("user.1:.message.new")).toBe(true));

    // Sin conversación abierta suena el tono normal, no el de mención.
    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 10,
      unread_count: 1,
      message: sampleMessage({ user_id: 8 }),
    }));
    expect(mocks.playSound).toHaveBeenCalledTimes(1);
    expect(mocks.playMentionSound).not.toHaveBeenCalled();

    // Mensaje propio: nunca suena.
    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 10,
      message: sampleMessage({ user_id: 1 }),
    }));
    expect(mocks.playSound).toHaveBeenCalledTimes(1);

    // Leyendo ese mismo chat con la ventana activa: no suena.
    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 10,
      message: sampleMessage({ id: 45, user_id: 8 }),
    }));
    expect(mocks.playSound).toHaveBeenCalledTimes(1);
    expect(mocks.playMentionSound).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Silenciar sonido de notificaciones" }));
    expect(mocks.setSoundEnabled).toHaveBeenCalledWith(false);
    expect(screen.getByRole("button", { name: "Activar sonido de notificaciones" })).toHaveAttribute("aria-pressed", "false");

    // Al reactivarlo se reproduce un tono de comprobación.
    await user.click(screen.getByRole("button", { name: "Activar sonido de notificaciones" }));
    expect(mocks.setSoundEnabled).toHaveBeenCalledWith(true);
    expect(mocks.playSound).toHaveBeenCalledTimes(2);
  });

  it("suena con el tono de mención por mención personal o @todos aunque el grupo esté activo y nunca por mensajes propios", async () => {
    const { echo, handlers } = makeEchoMock();
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.echo.mockReturnValue(echo);
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(handlers.has("user.1:.message.new")).toBe(true));
    await user.click(await screen.findByRole("button", { name: /Equipo/ }));

    // El grupo está abierto y con foco, pero la mención al usuario debe sonar.
    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 30,
      message: sampleMessage({
        id: 46,
        conversation_id: 30,
        user_id: 8,
        mentions: [{ id: 1, name: "Cuenta" }],
      }),
    }));
    expect(mocks.playMentionSound).toHaveBeenCalledTimes(1);
    expect(mocks.playSound).not.toHaveBeenCalled();

    // Mensaje propio con mención o @todos: nunca suena.
    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 30,
      message: sampleMessage({
        id: 47,
        conversation_id: 30,
        user_id: 1,
        mentions: [{ id: 1, name: "Cuenta" }],
        mention_all: true,
      }),
    }));
    expect(mocks.playMentionSound).toHaveBeenCalledTimes(1);
    expect(mocks.playSound).not.toHaveBeenCalled();

    // Mención global de otra persona: mismo tono fuerte aunque se lea el chat.
    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 30,
      message: sampleMessage({
        id: 48,
        conversation_id: 30,
        user_id: 8,
        content: "@todos revisad",
        mention_all: true,
      }),
    }));
    expect(mocks.playMentionSound).toHaveBeenCalledTimes(2);
    expect(mocks.playSound).not.toHaveBeenCalled();

    // Sin mención y leyendo el grupo activo: silencio.
    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 30,
      message: sampleMessage({ id: 49, conversation_id: 30, user_id: 8 }),
    }));
    expect(mocks.playMentionSound).toHaveBeenCalledTimes(2);
    expect(mocks.playSound).not.toHaveBeenCalled();
  });

  it("sincroniza el contador con el valor devuelto por el servidor al abrir un chat", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.read.mockResolvedValue({ unread_count: 2 });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));

    await waitFor(() => expect(mocks.read).toHaveBeenCalledWith(10));
    expect(await screen.findByLabelText("2 mensajes sin leer")).toBeInTheDocument();
  });

  it("manda al inicio de sesión al reintentar tras un 401 en la carga de chats", async () => {
    const onLogout = vi.fn();
    mocks.fetchChats.mockRejectedValue({ response: { status: 401 } });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={onLogout} />);

    expect(await screen.findByText("Tu sesión terminó. Vuelve a iniciar sesión.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("manda al inicio de sesión al reintentar tras un 401 al cargar mensajes", async () => {
    const onLogout = vi.fn();
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockRejectedValue({ response: { status: 401 } });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={onLogout} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const alerts = await screen.findAllByText("Tu sesión terminó. Vuelve a iniciar sesión.");
    expect(alerts.length).toBeGreaterThanOrEqual(1);
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("inserta emojis en la posición del cursor y envía la referencia de respuesta", async () => {
    const source: Message = {
      id: 44, conversation_id: 10, user_id: 8, content: "Mensaje original", type: "text",
      created_at: "2026-01-01T00:00:00Z", user: { id: 8, name: "Ana Prueba" },
    };
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([source]);
    mocks.sendMessage.mockResolvedValue({ id: 45, conversation_id: 10, user_id: 1, content: "h😀ola", type: "text", created_at: "2026-01-01T00:00:01Z", user: { id: 1, name: "Cuenta" } });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje") as HTMLTextAreaElement;
    await user.type(composer, "hola");
    composer.setSelectionRange(1, 1);
    await user.click(screen.getByRole("button", { name: "Insertar emoji" }));
    await user.click(screen.getByRole("button", { name: "Insertar emoji 😀" }));
    expect(composer).toHaveValue("h😀ola");

    await user.click(screen.getByRole("button", { name: "Responder a Ana Prueba" }));
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledWith(10, { content: "h😀ola", type: "text", reply_to_message_id: 44 }));
  });

  it("el selector de emojis del composer agrupa animales y banderas e inserta en el cursor", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje") as HTMLTextAreaElement;
    await user.click(screen.getByRole("button", { name: "Insertar emoji" }));
    const dialog = screen.getByRole("dialog", { name: "Selector de emojis" });
    expect(within(dialog).getByText("Animales")).toBeInTheDocument();
    expect(within(dialog).getByText("Banderas")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Insertar emoji 🇪🇸" }).querySelector("img"))
      .toHaveAttribute("src", "/flags/es.svg");

    await user.click(within(dialog).getByRole("button", { name: "Insertar emoji 🐼" }));
    expect(composer).toHaveValue("🐼");

    await user.click(screen.getByRole("button", { name: "Insertar emoji" }));
    await user.click(screen.getByRole("button", { name: "Insertar emoji 🇪🇸" }));
    expect(composer).toHaveValue("🐼🇪🇸");
  });

  it("envía con Enter y permite salto de línea con Alt+Enter", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.sendMessage.mockImplementation(async (_chatId: number, payload: { content: string }) => ({
      id: 90, conversation_id: 10, user_id: 1, content: payload.content, type: "text",
      created_at: "2026-01-01T00:00:01Z", user: { id: 1, name: "Cuenta" },
    }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje") as HTMLTextAreaElement;

    // Alt+Enter inserta un salto de línea y no envía.
    await user.type(composer, "primera");
    await user.keyboard("{Alt>}{Enter}{/Alt}");
    await user.type(composer, "segunda");
    expect(composer.value).toContain("\n");
    expect(mocks.sendMessage).not.toHaveBeenCalled();

    // Enter envía el mensaje completo y conserva el foco para seguir escribiendo.
    await user.keyboard("{Enter}");
    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(1));
    expect(mocks.sendMessage.mock.calls[0][1].content).toContain("\n");
    expect(composer).toHaveValue("");
    await waitFor(() => expect(document.activeElement).toBe(composer));
  });

  it("autocompleta menciones en grupos con filtro, teclado, Escape y sin activarse dentro de una palabra", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");

    // Un `@` pegado a otra palabra no abre la lista.
    await user.type(composer, "correo@ana");
    expect(screen.queryByRole("listbox", { name: "Menciones" })).not.toBeInTheDocument();
    await user.clear(composer);

    await user.type(composer, "hola @");
    const allOptions = await screen.findByRole("listbox", { name: "Menciones" });
    expect(within(allOptions).getByRole("option", { name: /Luis/ })).toBeInTheDocument();
    // El autor no aparece como candidato a mencionarse.
    expect(within(allOptions).queryByRole("option", { name: /Cuenta/ })).not.toBeInTheDocument();

    await user.type(composer, "a");
    const list = screen.getByRole("listbox", { name: "Menciones" });
    expect(within(list).getByRole("option", { name: /Ana Prueba/ })).toBeInTheDocument();
    expect(within(list).getByRole("option", { name: /Alba Ruiz/ })).toBeInTheDocument();
    expect(within(list).queryByRole("option", { name: /Luis/ })).not.toBeInTheDocument();
    expect(within(list).queryByRole("option", { name: /Cuenta/ })).not.toBeInTheDocument();

    await user.keyboard("{ArrowDown}");
    expect(within(list).getByRole("option", { name: /Alba Ruiz/ })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowUp}");
    expect(within(list).getByRole("option", { name: /Ana Prueba/ })).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox", { name: "Menciones" })).not.toBeInTheDocument();

    await user.type(composer, "n");
    expect(await screen.findByRole("listbox", { name: "Menciones" })).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(composer).toHaveValue("hola @Ana Prueba ");
    expect(mocks.sendMessage).not.toHaveBeenCalled();
  });

  it("confirma la mención con Tab sin mover el foco y Shift+Enter salta de línea", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.sendMessage.mockResolvedValue(sampleMessage({ id: 92, conversation_id: 30, user_id: 1 }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje") as HTMLTextAreaElement;
    await user.type(composer, "hola @a");
    await screen.findByRole("listbox", { name: "Menciones" });
    await user.keyboard("{ArrowDown}");
    await user.keyboard("{Tab}");

    expect(composer).toHaveValue("hola @Alba Ruiz ");
    expect(mocks.sendMessage).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(composer));

    await user.keyboard("{Shift>}{Enter}{/Shift}");
    expect(composer.value).toContain("\n");
    expect(mocks.sendMessage).not.toHaveBeenCalled();
  });

  it("inserta la mención en la posición del cursor, envía sólo IDs presentes y limpia tras enviar", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.sendMessage.mockImplementation(async (_chatId: number, payload: { content: string }) => ({
      ...sampleMessage({ id: 90, conversation_id: 30, user_id: 1, content: payload.content }),
    }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje") as HTMLTextAreaElement;

    await user.type(composer, "Hola mundo");
    composer.focus();
    composer.setSelectionRange(5, 5);
    await user.keyboard("@a");
    await user.click(await screen.findByRole("option", { name: /Ana Prueba/ }));
    expect(composer).toHaveValue("Hola @Ana Prueba mundo");

    composer.focus();
    composer.setSelectionRange(composer.value.length, composer.value.length);
    await user.keyboard(" @a");
    await user.click(await screen.findByRole("option", { name: /Alba Ruiz/ }));
    expect(composer).toHaveValue("Hola @Ana Prueba mundo @Alba Ruiz ");
    await user.keyboard("{Enter}");

    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(1));
    expect(mocks.sendMessage).toHaveBeenLastCalledWith(30, {
      content: "Hola @Ana Prueba mundo @Alba Ruiz",
      type: "text",
      mentions: [8, 9],
    });
    await waitFor(() => expect(composer).toHaveValue(""));

    // Tras enviar se limpian las menciones: un mensaje nuevo sin @ no las reenvía.
    await user.type(composer, "Sin menciones");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(2));
    expect(mocks.sendMessage).toHaveBeenLastCalledWith(30, { content: "Sin menciones", type: "text" });
  });

  it("filtra menciones cuyo texto @Nombre se borró del composer", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.sendMessage.mockResolvedValue(sampleMessage({ id: 91, conversation_id: 30, user_id: 1 }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");

    await user.type(composer, "Hola @a");
    await user.click(await screen.findByRole("option", { name: /Ana Prueba/ }));
    expect(composer).toHaveValue("Hola @Ana Prueba ");

    await user.clear(composer);
    await user.type(composer, "Mensaje sin mención");
    await user.keyboard("{Enter}");

    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(1));
    expect(mocks.sendMessage).toHaveBeenCalledWith(30, { content: "Mensaje sin mención", type: "text" });
  });

  it("no muestra autocompletado en chats directos ni en grupos archivados", async () => {
    const archivedGroup = {
      ...groupChat,
      id: 31,
      name: "Equipo archivado",
      archived_at: "2026-01-03T00:00:00Z",
    };
    mocks.fetchChats.mockResolvedValue([directChat, archivedGroup]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");
    await user.type(composer, "hola @");
    expect(screen.queryByRole("listbox", { name: "Menciones" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Mencionar a todos" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Equipo archivado/ }));
    expect(screen.queryByLabelText("Escribe un mensaje")).not.toBeInTheDocument();
    expect(screen.queryByRole("listbox", { name: "Menciones" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Mencionar a todos" })).not.toBeInTheDocument();
  });

  it("muestra @todos en el autocompletado de grupos activos, filtra por prefijo y permite clic, flechas y Escape", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");

    await user.type(composer, "hola @");
    const list = await screen.findByRole("listbox", { name: "Menciones" });
    const allOption = within(list).getByRole("option", { name: "Mencionar a todos" });
    expect(allOption).toHaveAttribute("id", "mention-option-all");
    expect(allOption).toHaveAttribute("aria-selected", "true");
    expect(allOption).toHaveTextContent("Todos");
    expect(allOption).toHaveTextContent("Avisar a todo el grupo");
    expect(composer).toHaveAttribute("aria-activedescendant", "mention-option-all");

    await user.keyboard("{ArrowDown}");
    expect(within(list).getByRole("option", { name: "Mencionar a Ana Prueba" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowUp}");
    expect(allOption).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox", { name: "Menciones" })).not.toBeInTheDocument();

    await user.clear(composer);
    await user.type(composer, "hola @ana");
    expect(screen.queryByRole("option", { name: "Mencionar a todos" })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Mencionar a Ana Prueba" })).toBeInTheDocument();

    await user.clear(composer);
    await user.type(composer, "hola @to");
    await user.click(await screen.findByRole("option", { name: "Mencionar a todos" }));
    expect(composer).toHaveValue("hola @todos ");
    expect(screen.queryByRole("listbox", { name: "Menciones" })).not.toBeInTheDocument();
  });

  it("selecciona @todos con Enter/Tab, lo inserta en el cursor y combina con menciones personales", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.sendMessage.mockResolvedValue(sampleMessage({ id: 94, conversation_id: 30, user_id: 1 }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje") as HTMLTextAreaElement;

    await user.type(composer, "@to");
    await screen.findByRole("option", { name: "Mencionar a todos" });
    await user.keyboard("{Enter}");
    expect(composer).toHaveValue("@todos ");

    await user.type(composer, "@a");
    await user.click(await screen.findByRole("option", { name: "Mencionar a Ana Prueba" }));
    await user.keyboard("{Enter}");

    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledWith(30, {
      content: "@todos @Ana Prueba",
      type: "text",
      mentions: [8],
      mention_all: true,
    }));
    await waitFor(() => expect(composer).toHaveValue(""));

    // Con Tab se confirma la opción global en la posición del cursor.
    await user.type(composer, "Hola mundo");
    composer.focus();
    composer.setSelectionRange(5, 5);
    await user.keyboard("@to");
    await screen.findByRole("option", { name: "Mencionar a todos" });
    await user.keyboard("{Tab}");
    expect(composer).toHaveValue("Hola @todos mundo");
    expect(mocks.sendMessage).toHaveBeenCalledTimes(1);
  });

  it("no envía mention_all sin intención o si el token @todos ya no es válido, pero conserva menciones personales", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    let nextId = 95;
    mocks.sendMessage.mockImplementation(async (_chatId: number, payload: { content: string }) => sampleMessage({
      id: nextId++,
      conversation_id: 30,
      user_id: 1,
      content: payload.content,
    }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");

    // Intención marcada junto con una mención personal; se borra @todos y la
    // mención personal cuyo texto sigue presente debe enviarse igual.
    await user.type(composer, "@to");
    await user.keyboard("{Enter}");
    await user.type(composer, "@a");
    await user.click(await screen.findByRole("option", { name: "Mencionar a Ana Prueba" }));
    await user.clear(composer);
    await user.type(composer, "@Ana Prueba ");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(1));
    expect(mocks.sendMessage).toHaveBeenLastCalledWith(30, {
      content: "@Ana Prueba",
      type: "text",
      mentions: [8],
    });
    await waitFor(() => expect(composer).toHaveValue(""));

    // Escrito a mano sin seleccionar la opción: no lleva mention_all.
    await user.type(composer, "Hola @todos ");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(2));
    expect(mocks.sendMessage).toHaveBeenLastCalledWith(30, { content: "Hola @todos", type: "text" });
    await waitFor(() => expect(composer).toHaveValue(""));

    // Seleccionado pero convertido en @todos2: no lleva mention_all.
    await user.type(composer, "@to");
    await user.keyboard("{Enter}");
    await user.clear(composer);
    await user.type(composer, "@todos2 ");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(3));
    expect(mocks.sendMessage).toHaveBeenLastCalledWith(30, { content: "@todos2", type: "text" });
    await waitFor(() => expect(composer).toHaveValue(""));

    // Seleccionado pero dentro de un correo: no lleva mention_all.
    await user.type(composer, "@to");
    await user.keyboard("{Enter}");
    await user.clear(composer);
    await user.type(composer, "correo@todos ");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(4));
    expect(mocks.sendMessage).toHaveBeenLastCalledWith(30, { content: "correo@todos", type: "text" });
    await waitFor(() => expect(composer).toHaveValue(""));

    // Seleccionado pero precedido de una letra no latina: tampoco es token válido.
    await user.type(composer, "@to");
    await user.keyboard("{Enter}");
    fireEvent.change(composer, { target: { value: "мама@todos " } });
    await user.keyboard("{Enter}");
    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(5));
    expect(mocks.sendMessage).toHaveBeenLastCalledWith(30, { content: "мама@todos", type: "text" });
  });

  it("conserva la intención de @todos si el envío falla y la limpia tras un envío exitoso", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.sendMessage
      .mockRejectedValueOnce({ response: { status: 500 } })
      .mockResolvedValueOnce(sampleMessage({ id: 96, conversation_id: 30, user_id: 1 }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");
    await user.type(composer, "@to");
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    expect(await screen.findByText(/No se pudo completar la solicitud/)).toBeInTheDocument();
    expect(composer).toHaveValue("@todos ");

    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));
    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(2));
    expect(mocks.sendMessage).toHaveBeenLastCalledWith(30, {
      content: "@todos",
      type: "text",
      mention_all: true,
    });
    await waitFor(() => expect(composer).toHaveValue(""));
  });

  it("envía mention_all en adjunto y view_once, y lo limpia tras enviar", async () => {
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn(() => "blob:adjunto"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.upload.mockResolvedValue(sampleMessage({
      id: 97,
      conversation_id: 30,
      user_id: 1,
      content: "",
      type: "file",
      attachment: { name: "informe.pdf", mime_type: "application/pdf", size_bytes: 3 },
    }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");
    await user.type(composer, "Mira @to");
    await user.keyboard("{Enter}");
    expect(composer).toHaveValue("Mira @todos ");
    const file = new File(["pdf"], "informe.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Adjuntar archivo"), file);
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    await waitFor(() => expect(mocks.upload).toHaveBeenCalledWith(
      30,
      file,
      "Mira @todos",
      undefined,
      expect.any(Function),
      undefined,
      false,
      true,
    ));
    await waitFor(() => expect(composer).toHaveValue(""));

    // View-once con imagen y @todos: la marca viaja también por multipart.
    await user.click(screen.getByRole("button", { name: "Ver una sola vez" }));
    const image = new File(["img"], "foto.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Adjuntar archivo"), image);
    await user.type(composer, "Mira @to");
    await user.keyboard("{Enter}");
    expect(composer).toHaveValue("Mira @todos ");
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    await waitFor(() => expect(mocks.upload).toHaveBeenNthCalledWith(
      2,
      30,
      image,
      "Mira @todos",
      undefined,
      expect.any(Function),
      undefined,
      true,
      true,
    ));
  });

  it("envía mention_all al enviar una nota de voz con @todos seleccionado", async () => {
    const stopTrack = vi.fn();
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }) },
      configurable: true,
    });
    Object.defineProperty(window, "MediaRecorder", {
      value: FakeMediaRecorder,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn().mockReturnValue("blob:voz"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.upload.mockResolvedValue(sampleMessage({
      id: 98,
      conversation_id: 30,
      user_id: 1,
      content: "",
      type: "audio",
      attachment: { name: "nota-de-voz.webm", mime_type: "audio/webm", size_bytes: 4 },
    }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");
    await user.type(composer, "@to");
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Grabar nota de voz" }));
    await screen.findByText("Grabando");
    await user.click(screen.getByRole("button", { name: "Detener grabación" }));
    await user.click(await screen.findByRole("button", { name: "Enviar nota de voz" }));

    await waitFor(() => expect(mocks.upload).toHaveBeenCalledWith(
      30,
      expect.any(File),
      "@todos",
      undefined,
      expect.any(Function),
      undefined,
      false,
      true,
    ));
    expect(stopTrack).toHaveBeenCalled();
  });

  it("descarta la intención de @todos al cambiar de conversación", async () => {
    const otherGroup = { ...groupChat, id: 31, name: "Otro grupo" };
    mocks.fetchChats.mockResolvedValue([groupChat, otherGroup]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.sendMessage.mockResolvedValue(sampleMessage({ id: 99, conversation_id: 31, user_id: 1 }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");
    await user.type(composer, "@to");
    await user.keyboard("{Enter}");
    expect(composer).toHaveValue("@todos ");

    await user.click(screen.getByRole("button", { name: /Otro grupo/ }));
    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenLastCalledWith(31));
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledWith(31, {
      content: "@todos",
      type: "text",
    }));
  });

  it("muestra la cita autorizada por reply_to cuando el mensaje original no está en los 50 cargados", async () => {
    const reply: Message = {
      id: 70,
      conversation_id: 10,
      user_id: 8,
      content: "Mi respuesta",
      type: "text",
      created_at: "2026-01-03T00:00:00Z",
      user: { id: 8, name: "Ana Prueba" },
      reply_to_message_id: 4,
      reply_to: {
        id: 4,
        user_id: 1,
        user: { id: 1, name: "Cuenta" },
        excerpt: "Texto anterior fuera de la página",
      },
    };
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([reply]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));

    const article = await screen.findByRole("article");
    const quote = within(article).getByText("Texto anterior fuera de la página").closest("button");
    expect(quote).not.toBeNull();
    expect(quote).toHaveTextContent("Cuenta");
    expect(quote).toHaveTextContent("Texto anterior fuera de la página");
  });

  it("sube un único archivo aprobado con caption y ofrece descarga por API protegida", async () => {
    const source: Message = {
      id: 44, conversation_id: 10, user_id: 8, content: "Adjunto", type: "file",
      created_at: "2026-01-01T00:00:00Z", user: { id: 8, name: "Ana Prueba" },
    };
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([source]);
    mocks.upload.mockResolvedValue({ id: 45, conversation_id: 10, user_id: 1, content: "", type: "file", created_at: "2026-01-01T00:00:01Z", user: { id: 1, name: "Cuenta" }, attachment: { name: "informe.pdf", mime_type: "application/pdf", size_bytes: 9 } });
    mocks.download.mockResolvedValue(new Blob(["archivo"]));
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn().mockReturnValue("blob:ficticio"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const file = new File(["contenido"], "informe.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Adjuntar archivo"), file);
    await user.type(screen.getByLabelText("Escribe un mensaje"), "Adjunto");
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    await waitFor(() => expect(mocks.upload).toHaveBeenCalledWith(10, file, "Adjunto", undefined, expect.any(Function), undefined));
    expect(await screen.findByText("informe.pdf")).toBeInTheDocument();
    await user.click(within(document.getElementById("message-44")!).getByRole("button", { name: "Descargar" }));
    expect(mocks.download).toHaveBeenCalledWith(44);
  });

  it("crea grupos con otra persona y cuenta al creador en el límite mostrado", async () => {
    const group = { ...directChat, id: 30, is_group: true, name: "Equipo", participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }] };
    mocks.createChat.mockResolvedValue(group);
    mocks.fetchChats.mockResolvedValueOnce([]).mockResolvedValueOnce([group]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Crear grupo" }));
    expect(screen.getByText(/0 de 99 disponibles para agregar/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Agregar personas por nombre o correo"), "ana");
    await user.click(await screen.findByLabelText(/Ana Prueba/));
    await user.type(screen.getByLabelText("Nombre del grupo"), "Equipo");
    await user.click(screen.getByRole("button", { name: "Crear grupo (2)" }));

    await waitFor(() => expect(mocks.createChat).toHaveBeenCalledWith([8], "Equipo", true));
    expect(mocks.fetchMessages).toHaveBeenCalledWith(30);
  });

  it.each([
    ["cancelled", "Se actualizó el estado de transferencia y se comprobó la oferta vigente."],
    ["declined", "Se actualizó el estado de transferencia y se comprobó la oferta vigente."],
  ] as const)("reconcilia evento ownership.transfer.%s", async (eventName, notice) => {
    const { echo, handlers } = makeEchoMock();
    mocks.echo.mockReturnValue(echo);
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(handlers.has(`user.1:.ownership.transfer.${eventName}`)).toBe(true));
    act(() => handlers.get(`user.1:.ownership.transfer.${eventName}`)?.({
      conversation_id: 30,
      requested_by_id: 1,
      target_id: 8,
    }));

    expect(await screen.findByText(notice)).toBeInTheDocument();
  });

  it("reconcilia una oferta pendiente consultando el perfil grupal al reconectar", async () => {
    const { echo, connectionHandlers } = makeEchoMock();
    const group = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Equipo",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }],
    };
    mocks.fetchChats.mockResolvedValue([group]);
    mocks.profile.mockResolvedValue({
      ...group,
      pending_transfer: { id: 9, requested_by_id: 8, target_id: 1, created_at: "2026-01-02T00:00:00Z" },
    });
    mocks.echo.mockReturnValue(echo);
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(connectionHandlers.has("connected")).toBe(true));
    await act(async () => { connectionHandlers.get("connected")?.(); });

    expect(await screen.findByText(/propuso transferirte la propiedad del grupo/)).toBeInTheDocument();
    expect(mocks.profile).toHaveBeenCalledWith(30);
  });

  it("reconcilia accepted del grupo de la oferta aunque haya otro grupo seleccionado y limpia el canal", async () => {
    const { echo, handlers } = makeEchoMock();
    const offeredGroup = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Grupo con oferta",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }],
    };
    const selectedGroup = {
      ...directChat,
      id: 40,
      is_group: true,
      name: "Otro grupo",
      participants: [{ id: 1, name: "Cuenta" }, { id: 9, name: "Otra persona" }],
    };
    const activeProfile: GroupProfile = {
      id: 30,
      name: "Grupo con oferta",
      is_group: true,
      created_by: 8,
      created_at: offeredGroup.created_at,
      updated_at: offeredGroup.updated_at,
      participants: offeredGroup.participants,
      pending_transfer: { id: 9, requested_by_id: 8, target_id: 1, created_at: "2026-01-02T00:00:00Z" },
    };
    const profileAfterAcceptance: GroupProfile = { ...activeProfile, pending_transfer: null };
    mocks.fetchChats.mockResolvedValue([offeredGroup, selectedGroup]);
    mocks.fetchMessages.mockResolvedValue([]);
    let transferPending = true;
    mocks.profile.mockImplementation(async (conversationId: number) => (
      conversationId === 30
        ? transferPending ? activeProfile : profileAfterAcceptance
        : { ...activeProfile, id: conversationId, pending_transfer: null }
    ));
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    const { unmount } = render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Otro grupo/ }));
    await waitFor(() => expect(handlers.has("conversation.40:.ownership.transfer.accepted")).toBe(true));
    await waitFor(() => expect(handlers.has("user.1:.ownership.transfer.offered")).toBe(true));
    act(() => handlers.get("user.1:.ownership.transfer.offered")?.({
      conversation_id: 30,
      group_name: "Dato de evento",
      requested_by: { id: 8, name: "Dato de evento" },
    }));

    expect(await screen.findByRole("button", { name: "Aceptar transferencia" })).toBeInTheDocument();
    await waitFor(() => expect(handlers.has("conversation.30:.ownership.transfer.accepted")).toBe(true));
    transferPending = false;
    act(() => handlers.get("conversation.30:.ownership.transfer.accepted")?.({
      conversation_id: 30,
      previous_creator_id: 8,
      created_by: 1,
    }));

    await waitFor(() => expect(screen.queryByRole("button", { name: "Aceptar transferencia" })).not.toBeInTheDocument());
    expect(screen.getByText("La propiedad del grupo cambió. Los roles ya están actualizados.")).toBeInTheDocument();
    expect(mocks.profile).toHaveBeenCalledTimes(4);
    await waitFor(() => expect(echo.leave).toHaveBeenCalledWith("conversation.30"));

    unmount();
    expect(echo.leave).toHaveBeenCalledWith("conversation.40");
    expect(echo.leave).toHaveBeenCalledWith("user.1");
  });

  it("hidrata y limpia la suscripción del creador aunque no tenga la tarjeta de destinatario", async () => {
    const { echo, handlers, connectionHandlers } = makeEchoMock();
    const offeredGroup = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Grupo del creador",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }],
    };
    const selectedGroup = {
      ...directChat,
      id: 40,
      is_group: true,
      name: "Otro grupo",
      participants: [{ id: 1, name: "Cuenta" }, { id: 9, name: "Otra persona" }],
    };
    const creatorProfile: GroupProfile = {
      id: 30,
      name: "Grupo del creador",
      is_group: true,
      created_by: 1,
      created_at: offeredGroup.created_at,
      updated_at: offeredGroup.updated_at,
      participants: offeredGroup.participants,
      pending_transfer: { id: 4, requested_by_id: 1, target_id: 8, created_at: "2026-01-02T00:00:00Z" },
    };
    const selectedProfile: GroupProfile = {
      ...creatorProfile,
      id: 40,
      name: "Otro grupo",
      pending_transfer: null,
    };
    let pending = true;
    mocks.fetchChats.mockResolvedValue([offeredGroup, selectedGroup]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.profile.mockImplementation(async (conversationId: number) => (
      conversationId === 30 ? (pending ? creatorProfile : { ...creatorProfile, pending_transfer: null }) : selectedProfile
    ));
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    const { unmount } = render(<ChatDashboard onLogout={vi.fn()} />);

    expect(echo.connector.pusher.connection.state).toBe("connected");
    expect(connectionHandlers.has("connected")).toBe(true);
    await waitFor(() => expect(handlers.has("conversation.30:.ownership.transfer.accepted")).toBe(true));
    expect(screen.queryByRole("button", { name: "Aceptar transferencia" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Otro grupo/ }));
    pending = false;
    act(() => handlers.get("conversation.30:.ownership.transfer.accepted")?.({
      conversation_id: 30,
      previous_creator_id: 1,
      created_by: 8,
    }));

    expect(await screen.findByText("La propiedad del grupo cambió. Los roles ya están actualizados.")).toBeInTheDocument();
    await waitFor(() => expect(echo.leave).toHaveBeenCalledWith("conversation.30"));
    unmount();
    expect(echo.leave).toHaveBeenCalledWith("conversation.40");
  });

  it("hidrata la oferta del requester y procesa accepted después del handshake sin chat seleccionado", async () => {
    const { echo, handlers, connectionHandlers, subscriptionHandlers } = makeEchoMock();
    const group: Chat = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Grupo del requester",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }],
    };
    const requesterProfile: GroupProfile = {
      id: 30,
      name: "Grupo del requester",
      is_group: true,
      created_by: 1,
      created_at: group.created_at,
      updated_at: group.updated_at,
      participants: group.participants,
      pending_transfer: { id: 7, requested_by_id: 1, target_id: 8, created_at: "2026-01-02T00:00:00Z" },
    };
    let pending = true;
    mocks.fetchChats.mockResolvedValue([group]);
    mocks.profile.mockImplementation(async () => (
      pending ? requesterProfile : { ...requesterProfile, pending_transfer: null }
    ));
    mocks.echo.mockReturnValue(echo);
    const { unmount } = render(<ChatDashboard onLogout={vi.fn()} />);

    expect(echo.connector.pusher.connection.state).toBe("connected");
    expect(connectionHandlers.has("connected")).toBe(true);
    await waitFor(() => expect(handlers.has("conversation.30:.ownership.transfer.accepted")).toBe(true));
    await waitFor(() => expect(subscriptionHandlers.has("conversation.30")).toBe(true));
    expect(screen.queryByRole("button", { name: "Aceptar transferencia" })).not.toBeInTheDocument();

    const profileCallsBeforeHandshake = mocks.profile.mock.calls.length;
    act(() => subscriptionHandlers.get("conversation.30")?.());
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledTimes(profileCallsBeforeHandshake + 1));

    pending = false;
    act(() => handlers.get("conversation.30:.ownership.transfer.accepted")?.({
      conversation_id: 30,
      previous_creator_id: 1,
      created_by: 8,
    }));

    expect(await screen.findByText("La propiedad del grupo cambió. Los roles ya están actualizados.")).toBeInTheDocument();
    await waitFor(() => expect(echo.leave).toHaveBeenCalledWith("conversation.30"));
    expect(mocks.profile).toHaveBeenCalledTimes(profileCallsBeforeHandshake + 2);
    unmount();
  });

  it("hidrata al montar una oferta dirigida al usuario con Echo ya conectado", async () => {
    const { echo, handlers } = makeEchoMock();
    const group: Chat = {
      ...directChat,
      id: 35,
      is_group: true,
      name: "Grupo con oferta recibida",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }],
    };
    const targetProfile: GroupProfile = {
      id: 35,
      name: "Grupo con oferta recibida",
      is_group: true,
      created_by: 8,
      created_at: group.created_at,
      updated_at: group.updated_at,
      participants: group.participants,
      pending_transfer: { id: 11, requested_by_id: 8, target_id: 1, created_at: "2026-01-02T00:00:00Z" },
    };
    mocks.fetchChats.mockResolvedValue([group]);
    mocks.profile.mockResolvedValue(targetProfile);
    mocks.echo.mockReturnValue(echo);
    render(<ChatDashboard onLogout={vi.fn()} />);

    expect(echo.connector.pusher.connection.state).toBe("connected");
    expect(screen.queryByText("Sin conexión en tiempo real. Se actualizará al reconectar.")).not.toBeInTheDocument();
    const acceptButton = await screen.findByRole("button", { name: "Aceptar transferencia" });
    expect(acceptButton.closest('[role="alert"]')).toHaveTextContent("Ana Prueba");
    expect(acceptButton.closest('[role="alert"]')).toHaveTextContent("Grupo con oferta recibida");
    await waitFor(() => expect(handlers.has("conversation.35:.ownership.transfer.accepted")).toBe(true));
  });

  it("reconcilia después del handshake si accepted ocurrió antes de suscribirse al canal", async () => {
    const { echo, handlers, subscriptionHandlers } = makeEchoMock();
    const group: Chat = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Grupo con oferta",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }],
    };
    const pendingProfile: GroupProfile = {
      id: 30,
      name: "Grupo con oferta",
      is_group: true,
      created_by: 8,
      created_at: group.created_at,
      updated_at: group.updated_at,
      participants: group.participants,
      pending_transfer: { id: 9, requested_by_id: 8, target_id: 1, created_at: "2026-01-02T00:00:00Z" },
    };
    const acceptedProfile: GroupProfile = { ...pendingProfile, pending_transfer: null };
    const firstOfferFetch = deferred<GroupProfile>();
    mocks.fetchChats.mockResolvedValueOnce([]).mockResolvedValue([group]);
    mocks.profile.mockReturnValueOnce(firstOfferFetch.promise).mockResolvedValue(acceptedProfile);
    mocks.echo.mockReturnValue(echo);
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(handlers.has("user.1:.ownership.transfer.offered")).toBe(true));
    act(() => handlers.get("user.1:.ownership.transfer.offered")?.({
      conversation_id: 30,
      requested_by: { id: 8, name: "Dato de evento" },
    }));
    await waitFor(() => expect(handlers.has("conversation.30:.ownership.transfer.accepted")).toBe(true));
    await waitFor(() => expect(subscriptionHandlers.has("conversation.30")).toBe(true));

    // El servidor ya aceptó antes de completar el handshake; el evento no llega a este canal.
    act(() => subscriptionHandlers.get("conversation.30")?.());
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Aceptar transferencia" })).not.toBeInTheDocument());
    await act(async () => { firstOfferFetch.resolve(pendingProfile); });

    expect(screen.queryByText(/propuso transferirte la propiedad/)).not.toBeInTheDocument();
    await waitFor(() => expect(echo.leave).toHaveBeenCalledWith("conversation.30"));
  });

  it("mantiene la suscripción de un grupo cuya consulta falló en una reconciliación parcial", async () => {
    const { echo, handlers, connectionHandlers } = makeEchoMock();
    const firstGroup: Chat = { ...directChat, id: 50, is_group: true, name: "Grupo pendiente", participants: [{ id: 1, name: "Cuenta" }] };
    const secondGroup: Chat = { ...directChat, id: 60, is_group: true, name: "Grupo sin oferta", participants: [{ id: 1, name: "Cuenta" }] };
    const requesterProfile: GroupProfile = {
      id: 50,
      name: "Grupo pendiente",
      is_group: true,
      created_by: 1,
      created_at: firstGroup.created_at,
      updated_at: firstGroup.updated_at,
      participants: [{ id: 1, name: "Cuenta" }],
      pending_transfer: { id: 5, requested_by_id: 1, target_id: 8, created_at: "2026-01-02T00:00:00Z" },
    };
    const emptyProfile: GroupProfile = {
      ...requesterProfile,
      id: 60,
      name: "Grupo sin oferta",
      pending_transfer: null,
    };
    let partialFailure = false;
    mocks.fetchChats.mockResolvedValue([firstGroup, secondGroup]);
    mocks.profile.mockImplementation(async (conversationId: number) => {
      if (partialFailure && conversationId === 50) throw new Error("fallo temporal");
      return conversationId === 50 ? requesterProfile : emptyProfile;
    });
    mocks.echo.mockReturnValue(echo);
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(handlers.has("conversation.50:.ownership.transfer.accepted")).toBe(true));
    partialFailure = true;
    await act(async () => { connectionHandlers.get("connected")?.(); });

    await waitFor(() => expect(mocks.profile).toHaveBeenCalledTimes(4));
    expect(handlers.has("conversation.50:.ownership.transfer.accepted")).toBe(true);
    expect(echo.leave).not.toHaveBeenCalledWith("conversation.50");
  });

  it("ignora una oferta tardía si el perfil REST confirma que ya fue cancelada", async () => {
    const { echo, handlers } = makeEchoMock();
    const group = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Equipo",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }],
    };
    mocks.fetchChats.mockResolvedValue([group]);
    mocks.profile.mockResolvedValue({
      ...group,
      pending_transfer: null,
    });
    mocks.echo.mockReturnValue(echo);
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(handlers.has("user.1:.ownership.transfer.cancelled")).toBe(true));
    act(() => handlers.get("user.1:.ownership.transfer.cancelled")?.({
      conversation_id: 30,
      requested_by_id: 1,
      target_id: 8,
    }));
    await screen.findByText("Se actualizó el estado de transferencia y se comprobó la oferta vigente.");

    act(() => handlers.get("user.1:.ownership.transfer.offered")?.({
      conversation_id: 30,
      group_name: "Nombre obsoleto del evento",
      requested_by: { id: 8, name: "Remitente obsoleto", avatar_url: null },
    }));

    await waitFor(() => expect(mocks.profile).toHaveBeenCalledTimes(3));
    expect(screen.queryByText(/propuso transferirte la propiedad/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aceptar transferencia" })).not.toBeInTheDocument();
    expect(screen.queryByText("Remitente obsoleto")).not.toBeInTheDocument();
  });

  it("muestra la oferta vigente del perfil REST y descarta el contenido obsoleto del evento", async () => {
    const { echo, handlers } = makeEchoMock();
    const group = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Equipo de la lista",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Solicitante del perfil" }],
    };
    mocks.fetchChats.mockResolvedValue([group]);
    mocks.profile.mockResolvedValue({
      ...group,
      name: "Nombre vigente REST",
      pending_transfer: { id: 12, requested_by_id: 8, target_id: 1, created_at: "2026-01-02T00:00:00Z" },
    });
    mocks.echo.mockReturnValue(echo);
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(handlers.has("user.1:.ownership.transfer.offered")).toBe(true));
    act(() => handlers.get("user.1:.ownership.transfer.offered")?.({
      conversation_id: 30,
      group_name: "Nombre obsoleto del evento",
      requested_by: { id: 8, name: "Remitente obsoleto", avatar_url: null },
    }));

    expect(await screen.findByText(/Solicitante del perfil/)).toBeInTheDocument();
    expect(screen.getByText(/Nombre vigente REST/)).toBeInTheDocument();
    expect(screen.queryByText("Remitente obsoleto")).not.toBeInTheDocument();
    expect(screen.queryByText("Nombre obsoleto del evento")).not.toBeInTheDocument();
  });

  it("refresca la tarjeta de transferencia del panel grupal al recibir una oferta", async () => {
    const { echo, handlers } = makeEchoMock();
    const group: Chat = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Equipo",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }],
    };
    const profileWithoutOffer: GroupProfile = {
      id: 30,
      name: "Equipo",
      is_group: true,
      created_by: 1,
      created_at: group.created_at,
      updated_at: group.updated_at,
      participants: [
        { id: 1, name: "Cuenta", role: "creator" },
        { id: 8, name: "Ana Prueba", role: "member" },
      ],
    };
    const profileWithOffer: GroupProfile = {
      ...profileWithoutOffer,
      pending_transfer: { id: 9, requested_by_id: 1, target_id: 8, created_at: "2026-01-02T00:00:00Z" },
    };
    mocks.fetchChats.mockResolvedValue([group]);
    mocks.profile
      .mockResolvedValueOnce(profileWithoutOffer)
      .mockResolvedValueOnce(profileWithoutOffer)
      .mockResolvedValue(profileWithOffer);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    await user.click(await screen.findByRole("button", { name: "Ver grupo" }));
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(handlers.has("user.1:.ownership.transfer.offered")).toBe(true));

    act(() => handlers.get("user.1:.ownership.transfer.offered")?.({
      conversation_id: 30,
      group_name: "Dato de evento",
      requested_by: { id: 1, name: "Dato de evento" },
    }));

    expect(await screen.findByRole("heading", { name: "Transferencia pendiente" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Cancelar oferta" })).toBeInTheDocument();
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledTimes(4));
  });

  it("conserva la oferta confirmada si falla la reconciliación REST de una oferta nueva", async () => {
    const { echo, handlers } = makeEchoMock();
    const group = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Equipo",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }],
    };
    mocks.fetchChats.mockResolvedValue([group]);
    mocks.profile
      .mockResolvedValueOnce({ ...group, pending_transfer: null })
      .mockResolvedValueOnce({
        ...group,
        pending_transfer: { id: 9, requested_by_id: 8, target_id: 1, created_at: "2026-01-02T00:00:00Z" },
      })
      .mockRejectedValueOnce(new Error("fallo de red"));
    mocks.echo.mockReturnValue(echo);
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(handlers.has("user.1:.ownership.transfer.offered")).toBe(true));
    const offerHandler = handlers.get("user.1:.ownership.transfer.offered");
    act(() => offerHandler?.({ conversation_id: 30, requested_by: { id: 8, name: "Dato de evento obsoleto" } }));
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/propuso transferirte la propiedad del grupo/)).toBeInTheDocument();

    act(() => offerHandler?.({ conversation_id: 30, requested_by: { id: 7, name: "Otra oferta" } }));

    expect(await screen.findByText("No se pudo completar la solicitud. Comprueba la conexión e inténtalo de nuevo.")).toBeInTheDocument();
    expect(screen.getByText(/propuso transferirte la propiedad del grupo/)).toBeInTheDocument();
  });

  it("no permite que un perfil REST antiguo reemplace una oferta reconciliada más reciente", async () => {
    const { echo, handlers } = makeEchoMock();
    const group: Chat = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Equipo",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Participante" }],
    };
    const oldProfile = deferred<GroupProfile>();
    const currentProfile = deferred<GroupProfile>();
    const profileFor = (name: string): GroupProfile => ({
      id: 30,
      name: "Equipo",
      is_group: true,
      created_by: 8,
      created_at: group.created_at,
      updated_at: group.updated_at,
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name }],
      pending_transfer: { id: 12, requested_by_id: 8, target_id: 1, created_at: "2026-01-02T00:00:00Z" },
    });
    mocks.fetchChats.mockResolvedValueOnce([]).mockResolvedValue([group]);
    mocks.profile.mockReturnValueOnce(oldProfile.promise).mockReturnValueOnce(currentProfile.promise);
    mocks.echo.mockReturnValue(echo);
    render(<ChatDashboard onLogout={vi.fn()} />);

    await waitFor(() => expect(handlers.has("user.1:.ownership.transfer.offered")).toBe(true));
    const offerHandler = handlers.get("user.1:.ownership.transfer.offered");
    act(() => offerHandler?.({ conversation_id: 30, group_name: "evento antiguo", requested_by: { id: 8, name: "evento antiguo" } }));
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledTimes(1));
    act(() => offerHandler?.({ conversation_id: 30, group_name: "evento reciente", requested_by: { id: 8, name: "evento reciente" } }));
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledTimes(2));

    await act(async () => { currentProfile.resolve(profileFor("Perfil reciente")); });
    expect(await screen.findByText(/Perfil reciente/)).toBeInTheDocument();
    await act(async () => { oldProfile.resolve(profileFor("Perfil antiguo")); });

    expect(screen.getByText(/Perfil reciente/)).toBeInTheDocument();
    expect(screen.queryByText(/Perfil antiguo/)).not.toBeInTheDocument();
  });

  it("refresca roles del panel grupal al reconectar aunque la oferta ya no exista", async () => {
    const { echo, connectionHandlers } = makeEchoMock();
    const groupBefore = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Equipo",
      participants: [{ id: 1, name: "Cuenta", role: "creator" as const }, { id: 8, name: "Ana Prueba", role: "member" as const }],
    };
    const groupAfter = {
      ...groupBefore,
      created_by: 8,
      participants: [{ id: 1, name: "Cuenta", role: "admin" as const }, { id: 8, name: "Ana Prueba", role: "creator" as const }],
    };
    const profileBefore: GroupProfile = {
      id: 30,
      name: "Equipo",
      is_group: true,
      created_by: 1,
      created_at: groupBefore.created_at,
      updated_at: groupBefore.updated_at,
      participants: groupBefore.participants,
    };
    const profileAfter: GroupProfile = {
      ...profileBefore,
      created_by: 8,
      participants: groupAfter.participants,
    };
    mocks.fetchChats.mockResolvedValueOnce([groupBefore]).mockResolvedValueOnce([groupAfter]);
    mocks.profile.mockResolvedValueOnce(profileBefore).mockResolvedValueOnce(profileBefore).mockResolvedValue(profileAfter);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    await user.click(await screen.findByRole("button", { name: "Ver grupo" }));
    expect(await screen.findByRole("button", { name: "Archivar grupo" })).toBeInTheDocument();
    await waitFor(() => expect(connectionHandlers.has("connected")).toBe(true));

    await act(async () => { connectionHandlers.get("connected")?.(); });

    expect(await screen.findByRole("dialog", { name: "Perfil del grupo" })).toBeInTheDocument();
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledTimes(4));
    expect(await screen.findByText("Administrador")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archivar grupo" })).not.toBeInTheDocument();
  });

  it("actualiza los datos del grupo al recibir ownership.transfer.accepted", async () => {
    const { echo, handlers } = makeEchoMock();
    const group = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Equipo",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }],
    };
    mocks.fetchChats.mockResolvedValue([group]);
    mocks.profile.mockResolvedValue({ ...group, pending_transfer: null });
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    await waitFor(() => expect(handlers.has("conversation.30:.ownership.transfer.accepted")).toBe(true));
    act(() => handlers.get("conversation.30:.ownership.transfer.accepted")?.({
      conversation_id: 30,
      previous_creator_id: 1,
      created_by: 8,
    }));

    expect(await screen.findByText("La propiedad del grupo cambió. Los roles ya están actualizados.")).toBeInTheDocument();
    await waitFor(() => expect(mocks.fetchChats).toHaveBeenCalledTimes(2));
    expect(mocks.fetchMessages).toHaveBeenCalledTimes(2);
  });

  it("conserva una oferta nueva al llegar después el evento cancelled de una oferta anterior", async () => {
    const { echo, handlers } = makeEchoMock();
    const group: Chat = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Equipo",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Nueva persona" }],
    };
    const currentProfile: GroupProfile = {
      id: 30,
      name: "Equipo vigente",
      is_group: true,
      created_by: 8,
      created_at: group.created_at,
      updated_at: group.updated_at,
      participants: group.participants,
      pending_transfer: { id: 2, requested_by_id: 8, target_id: 1, created_at: "2026-01-02T00:00:00Z" },
    };
    mocks.fetchChats.mockResolvedValue([group]);
    mocks.profile.mockResolvedValue(currentProfile);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    await user.click(await screen.findByRole("button", { name: "Ver grupo" }));
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(handlers.has("user.1:.ownership.transfer.offered")).toBe(true));
    act(() => handlers.get("user.1:.ownership.transfer.offered")?.({
      conversation_id: 30,
      group_name: "Equipo nuevo",
      requested_by: { id: 8, name: "Nueva persona", avatar_url: null },
    }));
    expect(await screen.findByText(/propuso transferirte la propiedad del grupo/)).toBeInTheDocument();

    act(() => handlers.get("user.1:.ownership.transfer.cancelled")?.({
      conversation_id: 30,
      requested_by_id: 7,
      target_id: 1,
    }));

    expect(await screen.findAllByText(/Equipo vigente/)).not.toHaveLength(0);
    expect(await screen.findByText("Se actualizó el estado de transferencia y se comprobó la oferta vigente.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Aceptar transferencia" })).not.toHaveLength(0);
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledTimes(6));
  });

  it.each([
    ["declined", "user.1:.ownership.transfer.declined"],
    ["accepted", "conversation.30:.ownership.transfer.accepted"],
  ] as const)("reconcilia la oferta nueva tras el evento %s de una oferta anterior", async (_event, eventKey) => {
    const { echo, handlers } = makeEchoMock();
    const group: Chat = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Equipo",
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Nueva persona" }],
    };
    const currentProfile: GroupProfile = {
      id: 30,
      name: "Equipo vigente",
      is_group: true,
      created_by: 8,
      created_at: group.created_at,
      updated_at: group.updated_at,
      participants: group.participants,
      pending_transfer: { id: 2, requested_by_id: 8, target_id: 1, created_at: "2026-01-02T00:00:00Z" },
    };
    mocks.fetchChats.mockResolvedValue([group]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.profile.mockResolvedValue(currentProfile);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    await waitFor(() => expect(handlers.has("user.1:.ownership.transfer.offered")).toBe(true));
    await waitFor(() => expect(handlers.has(eventKey)).toBe(true));
    act(() => handlers.get("user.1:.ownership.transfer.offered")?.({
      conversation_id: 30,
      group_name: "Oferta reciente",
      requested_by: { id: 8, name: "Nueva persona", avatar_url: null },
    }));

    if (eventKey.startsWith("user.")) {
      act(() => handlers.get(eventKey)?.({ conversation_id: 30, requested_by_id: 7, target_id: 1 }));
    } else {
      act(() => handlers.get(eventKey)?.({ conversation_id: 30, previous_creator_id: 8, created_by: 1 }));
    }

    expect(await screen.findByText(/Equipo vigente/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aceptar transferencia" })).toBeInTheDocument();
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledWith(30));
  });

  it("fusiona perfil grupal sin borrar contador, último mensaje ni pivot de la conversación", async () => {
    const { echo, handlers } = makeEchoMock();
    const group = {
      ...directChat,
      id: 30,
      is_group: true,
      name: "Equipo",
      unread_count: 0,
      pivot: { user_id: 1, conversation_id: 30, last_read_at: null },
      latest_message: { id: 90, conversation_id: 30, user_id: 8, content: "Último mensaje", type: "text", created_at: "2026-01-03T00:00:00Z" },
      participants: [{ id: 1, name: "Cuenta" }, { id: 8, name: "Ana Prueba" }],
    };
    const groupProfile = {
      id: 30,
      name: "Equipo actualizado",
      is_group: true as const,
      avatar_url: null,
      created_by: 1,
      created_at: group.created_at,
      updated_at: group.updated_at,
      participants: group.participants,
    };
    mocks.fetchChats.mockResolvedValueOnce([group]).mockResolvedValue([{ ...group, unread_count: 6 }]);
    mocks.profile.mockResolvedValue(groupProfile);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    await user.click(await screen.findByRole("button", { name: "Ver grupo" }));
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledWith(30));
    act(() => handlers.get("user.1:.message.read")?.({ conversation_id: 30, user_id: 1, unread_count: 6 }));
    act(() => handlers.get("user.1:.ownership.transfer.cancelled")?.({
      conversation_id: 30,
      requested_by_id: 1,
      target_id: 8,
    }));

    await user.click(await screen.findByRole("button", { name: "Cerrar" }));
    expect(await screen.findByLabelText("6 mensajes sin leer")).toBeInTheDocument();
    expect(screen.getByText("Último mensaje")).toBeInTheDocument();
  });

  it("ignora unread_count obsoleto de loadChats si llegan message.read o confirmRead mientras está pendiente", async () => {
    const firstStaleList = deferred<Chat[]>();
    const secondStaleList = deferred<Chat[]>();
    const { echo, handlers } = makeEchoMock();
    const visibleMessage: Message = {
      id: 44,
      conversation_id: 10,
      user_id: 8,
      content: "Contenido que debe mantenerse",
      type: "text",
      created_at: "2026-01-01T00:00:00Z",
      user: { id: 8, name: "Ana Prueba" },
    };
    mocks.fetchChats
      .mockResolvedValueOnce([directChat])
      .mockReturnValueOnce(firstStaleList.promise)
      .mockReturnValueOnce(secondStaleList.promise);
    mocks.fetchMessages.mockResolvedValue([visibleMessage]);
    mocks.read.mockResolvedValue({ unread_count: 3 });
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    expect(await screen.findByText("Contenido que debe mantenerse")).toBeInTheDocument();
    await waitFor(() => expect(handlers.has("user.1:.message.new")).toBe(true));

    act(() => handlers.get("user.1:.message.new")?.({ conversation_id: 10 }));
    await waitFor(() => expect(mocks.fetchChats).toHaveBeenCalledTimes(2));
    act(() => handlers.get("user.1:.message.read")?.({ conversation_id: 10, user_id: 1, unread_count: 5 }));
    await act(async () => { firstStaleList.resolve([{ ...directChat, unread_count: 9 }]); });
    expect(await screen.findByLabelText("5 mensajes sin leer")).toBeInTheDocument();

    act(() => handlers.get("user.1:.message.new")?.({ conversation_id: 10 }));
    await waitFor(() => expect(mocks.fetchChats).toHaveBeenCalledTimes(3));
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    await waitFor(() => expect(mocks.read).toHaveBeenCalledWith(10));
    await waitFor(() => expect(screen.getByLabelText("3 mensajes sin leer")).toBeInTheDocument());
    await act(async () => { secondStaleList.resolve([{ ...directChat, unread_count: 12 }]); });

    expect(await screen.findByLabelText("3 mensajes sin leer")).toBeInTheDocument();
    expect(screen.getByText("Contenido que debe mantenerse")).toBeInTheDocument();
  });

  it("resalta sólo las menciones guardadas con nodos de texto, sin interpretar HTML", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({
        id: 80,
        conversation_id: 30,
        content: "<b>Hola</b> @Ana Prueba y @Luis",
        mentions: [{ id: 8, name: "Ana Prueba" }],
      }),
      sampleMessage({
        id: 81,
        conversation_id: 30,
        user_id: 1,
        user: { id: 1, name: "Cuenta" },
        content: "Gracias @Ana Prueba",
        mentions: [{ id: 8, name: "Ana Prueba" }],
      }),
    ]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const marks = await screen.findAllByText("@Ana Prueba");
    expect(marks).toHaveLength(2);
    expect(marks[0].tagName).toBe("MARK");
    expect(marks[0].className).toContain("text-primary");
    expect(marks[1].tagName).toBe("MARK");
    expect(marks[1].className).toContain("text-primary-foreground");

    const bubble = document.getElementById("message-80");
    expect(bubble).not.toBeNull();
    expect(bubble!.innerHTML).toContain("&lt;b&gt;Hola&lt;/b&gt;");
    expect(bubble!.querySelector("b")).toBeNull();
    expect(bubble!.textContent).toContain("@Luis");
    expect(within(bubble as HTMLElement).queryByText("@Luis", { selector: "mark" })).not.toBeInTheDocument();
  });

  it("resalta @todos en la burbuja sólo si mention_all está activo y mantiene las menciones personales", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({
        id: 83,
        conversation_id: 30,
        content: "Aviso @todos",
        mention_all: true,
      }),
      sampleMessage({
        id: 84,
        conversation_id: 30,
        content: "Manual @todos",
      }),
      sampleMessage({
        id: 85,
        conversation_id: 30,
        user_id: 1,
        user: { id: 1, name: "Cuenta" },
        content: "@todos y @Ana Prueba",
        mention_all: true,
        mentions: [{ id: 8, name: "Ana Prueba" }],
      }),
    ]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const article83 = await waitFor(() => {
      const element = document.getElementById("message-83");
      if (!element) throw new Error("Falta el mensaje 83");
      return element;
    });
    const markAll = within(article83).getByText("@todos");
    expect(markAll.tagName).toBe("MARK");
    expect(markAll.className).toContain("text-primary");

    const article84 = document.getElementById("message-84") as HTMLElement;
    expect(within(article84).queryByText("@todos", { selector: "mark" })).not.toBeInTheDocument();
    expect(article84.textContent).toContain("Manual @todos");

    const article85 = document.getElementById("message-85") as HTMLElement;
    const ownAll = within(article85).getByText("@todos");
    expect(ownAll.tagName).toBe("MARK");
    expect(ownAll.className).toContain("text-primary-foreground");
    const ownPersonal = within(article85).getByText("@Ana Prueba");
    expect(ownPersonal.tagName).toBe("MARK");
  });

  it("abre Responder con doble clic y lo ignora en controles interactivos", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage()]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const content = await screen.findByText("Mensaje original");

    await user.dblClick(content);
    expect(screen.getByText(/Respondiendo a Ana Prueba/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar respuesta" }));
    expect(screen.queryByText(/Respondiendo a Ana Prueba/)).not.toBeInTheDocument();

    await user.dblClick(screen.getByRole("button", { name: "Reaccionar a mensaje de Ana Prueba" }));
    expect(screen.queryByText(/Respondiendo a Ana Prueba/)).not.toBeInTheDocument();
  });

  it("ignora el doble clic en audio, chip de cita, enlace e input", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({
        type: "audio",
        content: "Mensaje original",
        attachment: { name: "nota.webm", mime_type: "audio/webm", size_bytes: 10 },
        reply_to_message_id: 40,
        reply_to: {
          id: 40,
          user_id: 1,
          user: { id: 1, name: "Cuenta" },
          excerpt: "Cita anterior",
        },
      }),
    ]);
    mocks.download.mockResolvedValue(new Blob(["audio"], { type: "audio/webm" }));
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn().mockReturnValue("blob:nota"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const audio = await screen.findByLabelText("Nota de voz de Ana Prueba");
    await user.dblClick(audio);
    expect(screen.queryByText(/Respondiendo a/)).not.toBeInTheDocument();

    const quote = screen.getByRole("button", { name: /Cuenta Cita anterior/ });
    await user.dblClick(quote);
    expect(screen.queryByText(/Respondiendo a/)).not.toBeInTheDocument();

    // La burbuja no renderiza enlaces ni inputs propios; se inyectan para
    // cubrir explícitamente las etiquetas ignoradas por el guard.
    const bubble = document.getElementById("message-44")!.querySelector("div")!;
    const link = document.createElement("a");
    link.textContent = "enlace";
    bubble.appendChild(link);
    await user.dblClick(link);
    expect(screen.queryByText(/Respondiendo a/)).not.toBeInTheDocument();

    const input = document.createElement("input");
    input.type = "text";
    bubble.appendChild(input);
    await user.dblClick(input);
    expect(screen.queryByText(/Respondiendo a/)).not.toBeInTheDocument();
  });

  it("muestra «mensajes nuevos» al recibir mientras se lee historial y los limpia al bajar", async () => {
    const { echo, handlers } = makeEchoMock();
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage({ id: 44, conversation_id: 10 })]);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Mensaje original");
    await waitFor(() => expect(handlers.has("user.1:.message.new")).toBe(true));

    // Al final del scroll no hay separador.
    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 10, unread_count: 1, message: sampleMessage({ id: 60, user_id: 8 }),
    }));
    expect(screen.queryByRole("separator", { name: "Mensajes nuevos" })).not.toBeInTheDocument();

    // Leyendo historial (arriba) sí aparece y cuenta los nuevos.
    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    Object.defineProperty(viewport, "scrollHeight", { value: 1000, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 0, writable: true, configurable: true });
    fireEvent.scroll(viewport);

    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 10, unread_count: 2, message: sampleMessage({ id: 61, user_id: 8 }),
    }));
    expect(await screen.findByText("1 mensaje nuevo")).toBeInTheDocument();

    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 10, unread_count: 3, message: sampleMessage({ id: 62, user_id: 8 }),
    }));
    expect(await screen.findByText("2 mensajes nuevos")).toBeInTheDocument();
    // La burbuja del botón flotante también indica cuántos son nuevos.
    const jumpButton = screen.getByRole("button", { name: "Ir al último mensaje (2 nuevos)" });
    expect(within(jumpButton.parentElement as HTMLElement).getByText("2")).toBeInTheDocument();

    // Al volver al final desaparece.
    const scrollTo = vi.fn();
    Object.defineProperty(viewport, "scrollTo", { value: scrollTo, configurable: true });
    await user.click(screen.getByRole("button", { name: "2 mensajes nuevos" }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 1000, behavior: "smooth" });
    await waitFor(() => expect(screen.queryByRole("separator", { name: "Mensajes nuevos" })).not.toBeInTheDocument());
  });

  it("muestra el botón para ir al último mensaje sólo fuera del final y baja con scroll suave", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage({ id: 50, conversation_id: 30 })]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    await screen.findByText("Mensaje original");
    expect(screen.queryByRole("button", { name: "Ir al último mensaje" })).not.toBeInTheDocument();

    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    Object.defineProperty(viewport, "scrollHeight", { value: 1000, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 0, writable: true, configurable: true });
    fireEvent.scroll(viewport);

    const button = await screen.findByRole("button", { name: "Ir al último mensaje" });
    const scrollTo = vi.fn();
    Object.defineProperty(viewport, "scrollTo", { value: scrollTo, configurable: true });
    await user.click(button);

    expect(scrollTo).toHaveBeenCalledWith({ top: 1000, behavior: "smooth" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Ir al último mensaje" })).not.toBeInTheDocument());
  });

  it("en un grupo archivado muestra chips no interactivos y no permite responder ni grabar", async () => {
    const archivedChat = { ...directChat, archived_at: "2026-01-02T00:00:00Z" };
    mocks.fetchChats.mockResolvedValue([archivedChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ reactions: [{ emoji: "👍", count: 3, reacted_by_me: false }] }),
    ]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const chip = await screen.findByLabelText("👍, 3 reacciones");

    expect(chip.tagName).toBe("SPAN");
    expect(screen.queryByRole("button", { name: /Reaccionar a mensaje/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Responder a/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Grabar nota de voz" })).not.toBeInTheDocument();

    await user.dblClick(screen.getByText("Mensaje original"));
    expect(screen.queryByText(/Respondiendo a/)).not.toBeInTheDocument();
  });

  it("actualiza la reacción de forma optimista, reemplaza/quita y revierte si la API falla", async () => {
    const pending = deferred<{ message_id: number; reactions: Message["reactions"] }>();
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ reactions: [{ emoji: "👍", count: 3, reacted_by_me: false }] }),
    ]);
    mocks.addReaction.mockReturnValueOnce(pending.promise);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "👍, 3 reacciones. Reaccionar con 👍" }));

    expect(mocks.addReaction).toHaveBeenCalledWith(44, "👍");
    expect(screen.getByRole("button", { name: "👍, 4 reacciones. Quitar mi reacción" })).toBeInTheDocument();

    await act(async () => {
      pending.resolve({
        message_id: 44,
        reactions: [{ emoji: "👍", count: 4, reacted_by_me: true }],
      });
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "👍, 4 reacciones. Quitar mi reacción" })).toBeEnabled());

    mocks.removeReaction.mockResolvedValue({
      message_id: 44,
      reactions: [{ emoji: "👍", count: 3, reacted_by_me: false }],
    });
    await user.click(screen.getByRole("button", { name: "👍, 4 reacciones. Quitar mi reacción" }));

    await waitFor(() => expect(mocks.removeReaction).toHaveBeenCalledWith(44));
    expect(await screen.findByRole("button", { name: "👍, 3 reacciones. Reaccionar con 👍" })).toBeInTheDocument();
  });

  it("revierte la reacción optimista y muestra un error visible si la petición falla", async () => {
    let rejectRequest!: (reason?: unknown) => void;
    const failedRequest = new Promise((_, reject) => { rejectRequest = reject; });
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ reactions: [{ emoji: "👍", count: 1, reacted_by_me: false }] }),
    ]);
    mocks.addReaction.mockReturnValue(failedRequest);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "👍, 1 reacción. Reaccionar con 👍" }));
    expect(screen.getByRole("button", { name: "👍, 2 reacciones. Quitar mi reacción" })).toBeInTheDocument();

    await act(async () => {
      rejectRequest({ response: { status: 500 } });
      await failedRequest.catch(() => undefined);
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo guardar tu reacción. Inténtalo de nuevo.");
    expect(screen.getByRole("button", { name: "👍, 1 reacción. Reaccionar con 👍" })).toBeInTheDocument();
  });

  it("abre el selector de reacciones con teclado, cierra con Escape y devuelve el foco", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage()]);
    mocks.addReaction.mockResolvedValue({
      message_id: 44,
      reactions: [{ emoji: "❤️", count: 1, reacted_by_me: true }],
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const trigger = await screen.findByRole("button", { name: "Reaccionar a mensaje de Ana Prueba" });
    await user.click(trigger);

    const menu = screen.getByRole("menu", { name: "Reacciones para mensaje de Ana Prueba" });
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(6);
    await waitFor(() => expect(within(menu).getByRole("menuitem", { name: "Reaccionar con 👍" })).toHaveFocus());

    await user.keyboard("{ArrowRight}");
    expect(within(menu).getByRole("menuitem", { name: "Reaccionar con ❤️" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    await user.click(screen.getByRole("menuitem", { name: "Reaccionar con ❤️" }));
    await waitFor(() => expect(mocks.addReaction).toHaveBeenCalledWith(44, "❤️"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("reacciona con un emoji libre elegido del panel ampliado", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage()]);
    mocks.addReaction.mockResolvedValue({
      message_id: 44,
      reactions: [{ emoji: "🚀", count: 1, reacted_by_me: true }],
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Reaccionar a mensaje de Ana Prueba" }));
    await user.click(screen.getByRole("button", { name: "Más emojis" }));
    await user.click(screen.getByRole("button", { name: "Reaccionar con 🚀" }));

    await waitFor(() => expect(mocks.addReaction).toHaveBeenCalledWith(44, "🚀"));
    expect(await screen.findByRole("button", { name: "🚀, 1 reacción. Quitar mi reacción" })).toBeInTheDocument();
  });

  it("muestra chips de emoji libre no interactivos en un grupo archivado", async () => {
    const archivedChat = { ...directChat, archived_at: "2026-01-02T00:00:00Z" };
    mocks.fetchChats.mockResolvedValue([archivedChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ reactions: [{ emoji: "🚀", count: 2, reacted_by_me: true }] }),
    ]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const chip = await screen.findByLabelText("🚀, 2 reacciones");

    expect(chip.tagName).toBe("SPAN");
    expect(screen.queryByRole("button", { name: /Reaccionar a mensaje/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reaccionar con 🚀" })).not.toBeInTheDocument();
  });

  it("aplica message.reaction del canal de la conversación y recalcula mi estado según user_id", async () => {
    const { echo, handlers } = makeEchoMock();
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ reactions: [{ emoji: "👍", count: 2, reacted_by_me: false }] }),
    ]);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await waitFor(() => expect(handlers.has("conversation.10:.message.reaction")).toBe(true));
    const handler = handlers.get("conversation.10:.message.reaction");

    act(() => handler?.({
      conversation_id: 10,
      message_id: 44,
      user_id: 8,
      emoji: "👍",
      reactions: [{ emoji: "👍", count: 3 }],
    }));
    expect(await screen.findByRole("button", { name: "👍, 3 reacciones. Reaccionar con 👍" })).toBeInTheDocument();

    act(() => handler?.({
      conversation_id: 10,
      message_id: 44,
      user_id: 1,
      emoji: "❤️",
      reactions: [{ emoji: "👍", count: 3 }, { emoji: "❤️", count: 1 }],
    }));
    const ownReaction = await screen.findByRole("button", { name: "❤️, 1 reacción. Quitar mi reacción" });
    expect(ownReaction).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "👍, 3 reacciones. Reaccionar con 👍" })).toHaveAttribute("aria-pressed", "false");

    act(() => handler?.({
      conversation_id: 99,
      message_id: 44,
      user_id: 8,
      emoji: "👍",
      reactions: [{ emoji: "👍", count: 9 }],
    }));
    expect(screen.getByRole("button", { name: "👍, 3 reacciones. Reaccionar con 👍" })).toBeInTheDocument();
  });

  it("no duplica contadores si message.reaction llega repetido", async () => {
    const { echo, handlers } = makeEchoMock();
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ reactions: [{ emoji: "👍", count: 2, reacted_by_me: false }] }),
    ]);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await waitFor(() => expect(handlers.has("conversation.10:.message.reaction")).toBe(true));
    const handler = handlers.get("conversation.10:.message.reaction")!;
    const payload = {
      conversation_id: 10,
      message_id: 44,
      user_id: 8,
      emoji: "👍",
      reactions: [{ emoji: "👍", count: 3 }],
    };

    act(() => handler(payload));
    expect(await screen.findByRole("button", { name: "👍, 3 reacciones. Reaccionar con 👍" })).toBeInTheDocument();

    act(() => handler(payload));
    expect(screen.getByRole("button", { name: "👍, 3 reacciones. Reaccionar con 👍" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "👍, 4 reacciones. Reaccionar con 👍" })).not.toBeInTheDocument();
  });

  it("renderiza el reproductor de audio con descarga autenticada y revoca el object URL al desmontar", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({
        type: "audio",
        content: "",
        attachment: { name: "nota.webm", mime_type: "audio/webm", size_bytes: 12 },
      }),
    ]);
    mocks.download.mockResolvedValue(new Blob(["audio"], { type: "audio/webm" }));
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn().mockReturnValue("blob:nota"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    const user = userEvent.setup();
    const { unmount } = render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await waitFor(() => expect(mocks.download).toHaveBeenCalledWith(44));

    const player = await screen.findByLabelText("Nota de voz de Ana Prueba");
    expect(player).toHaveAttribute("src", "blob:nota");
    expect(player).toHaveAttribute("controls");
    expect(screen.getByText("nota.webm")).toBeInTheDocument();

    let downloadedName: string | null = null;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloadedName = this.download;
    });

    await user.click(screen.getByRole("button", { name: "Descargar" }));
    await waitFor(() => expect(mocks.download).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(downloadedName).toBe("nota.webm"));

    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:nota");
  });

  it("muestra imagen, vídeo y audio según el MIME del adjunto", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ id: 61, type: "image", content: "", attachment: { name: "foto.png", mime_type: "image/png", size_bytes: 10 } }),
      sampleMessage({ id: 62, type: "video", content: "", attachment: { name: "clip.mp4", mime_type: "video/mp4", size_bytes: 20 } }),
      // Mensaje antiguo guardado como `file` pero con audio: debe reproducirse.
      sampleMessage({ id: 63, type: "file", content: "", attachment: { name: "voz.mp3", mime_type: "audio/mpeg", size_bytes: 30 } }),
    ]);
    mocks.download.mockResolvedValue(new Blob(["media"], { type: "application/octet-stream" }));
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn().mockReturnValue("blob:media"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));

    const image = await screen.findByRole("img", { name: "Imagen de Ana Prueba" });
    expect(image).toHaveAttribute("src", "blob:media");
    expect(screen.getByLabelText("Vídeo de Ana Prueba").tagName).toBe("VIDEO");
    expect(screen.getByLabelText("Nota de voz de Ana Prueba").tagName).toBe("AUDIO");
    await waitFor(() => expect(mocks.download).toHaveBeenCalledWith(61));

    // Imagen/vídeo van sin caja ni nombre: sólo el icono de descarga.
    expect(screen.queryByText("foto.png")).not.toBeInTheDocument();
    expect(screen.queryByText("clip.mp4")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Descargar imagen" }));
    expect(mocks.download).toHaveBeenLastCalledWith(61);

    // Clic en la imagen abre un modal (no una pestaña) y Escape lo cierra.
    await user.click(screen.getByRole("button", { name: "Ver Imagen de Ana Prueba en grande" }));
    const viewer = await screen.findByRole("dialog", { name: "Imagen de Ana Prueba" });
    expect(within(viewer).getByRole("img", { name: "Imagen de Ana Prueba" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Imagen de Ana Prueba" })).not.toBeInTheDocument());

    // El vídeo también se amplía en modal y el inline se pausa para no sonar dos veces.
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    await user.click(screen.getByRole("button", { name: "Ver vídeo en grande" }));
    expect(pauseSpy).toHaveBeenCalled();
    const videoViewer = await screen.findByRole("dialog", { name: "Vídeo de Ana Prueba" });
    expect(within(videoViewer).getByLabelText("Vídeo de Ana Prueba").tagName).toBe("VIDEO");
    await user.click(within(videoViewer).getByRole("button", { name: "Cerrar visor" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    pauseSpy.mockRestore();
  });

  it("envía la nota de voz grabada como adjunto autenticado", async () => {
    const stopTrack = vi.fn();
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }) },
      configurable: true,
    });
    Object.defineProperty(window, "MediaRecorder", {
      value: FakeMediaRecorder,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn().mockReturnValue("blob:voz"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.upload.mockResolvedValue({
      id: 45,
      conversation_id: 10,
      user_id: 1,
      content: "",
      type: "audio",
      created_at: "2026-01-01T00:00:01Z",
      user: { id: 1, name: "Cuenta" },
      attachment: { name: "nota-de-voz.webm", mime_type: "audio/webm", size_bytes: 4 },
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Grabar nota de voz" }));
    await screen.findByText("Grabando");
    await user.click(screen.getByRole("button", { name: "Detener grabación" }));
    await user.click(await screen.findByRole("button", { name: "Enviar nota de voz" }));

    await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(1));
    const [chatId, file, caption, replyToId] = mocks.upload.mock.calls[0];
    expect(chatId).toBe(10);
    expect(file).toBeInstanceOf(File);
    expect(file.type).toBe("audio/webm");
    expect(caption).toBe("");
    expect(replyToId).toBeUndefined();
    expect(stopTrack).toHaveBeenCalled();
  });

  it("cancela la grabación al cambiar de conversación y no la envía al chat nuevo", async () => {
    const stopTrack = vi.fn();
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }) },
      configurable: true,
    });
    Object.defineProperty(window, "MediaRecorder", {
      value: FakeMediaRecorder,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn().mockReturnValue("blob:voz"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    const otherChat = {
      ...directChat,
      id: 11,
      participants: [
        { id: 1, name: "Cuenta", avatar_url: null },
        { id: 9, name: "Luis", avatar_url: null },
      ],
    };
    mocks.fetchChats.mockResolvedValue([directChat, otherChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Grabar nota de voz" }));
    await screen.findByText("Grabando");

    await user.click(screen.getByRole("button", { name: /Luis/ }));

    await waitFor(() => expect(stopTrack).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Enviar nota de voz" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Grabar nota de voz" })).toBeInTheDocument();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("carga mensajes anteriores una vez, sin duplicados y conservando el scroll", async () => {
    const initialPage = pageOf(51, 50);
    const earlierPage = pageOf(46, 5);
    const pending = deferred<Message[]>();
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { beforeId?: number }) => {
      if (!options?.beforeId) return initialPage;
      return pending.promise;
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Mensaje 100");

    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    let scrollHeight = 1000;
    Object.defineProperty(viewport, "scrollHeight", { get: () => scrollHeight, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 0, writable: true, configurable: true });

    fireEvent.scroll(viewport);
    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenCalledWith(10, { beforeId: 51, limit: 50 }));

    // Otra llegada al inicio mientras carga no dispara una segunda petición.
    const earlierCalls = () => mocks.fetchMessages.mock.calls.filter(([, options]) => options?.beforeId);
    fireEvent.scroll(viewport);
    expect(earlierCalls()).toHaveLength(1);

    scrollHeight = 1600;
    await act(async () => { pending.resolve(earlierPage); });

    expect(await screen.findByText("Mensaje 46")).toBeInTheDocument();
    // Se insertó arriba conservando la posición: 0 + (1600 - 1000).
    expect(viewport.scrollTop).toBe(600);
    expect(screen.getAllByText("Mensaje 51")).toHaveLength(1);
    expect(await screen.findByText("No hay más mensajes")).toBeInTheDocument();

    fireEvent.scroll(viewport);
    await waitFor(() => expect(earlierCalls()).toHaveLength(1));
  });

  it("carga anteriores con el botón accesible y detiene el historial al terminarlo", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages
      .mockResolvedValueOnce(pageOf(51, 50))
      .mockResolvedValueOnce(pageOf(46, 5));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Mensaje 100");
    await user.click(screen.getByRole("button", { name: "Cargar mensajes anteriores" }));

    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenLastCalledWith(10, { beforeId: 51, limit: 50 }));
    expect(await screen.findByText("Mensaje 46")).toBeInTheDocument();
    expect(await screen.findByText("No hay más mensajes")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cargar mensajes anteriores" })).not.toBeInTheDocument();
    expect(mocks.fetchMessages).toHaveBeenCalledTimes(2);
  });

  it("reinicia la paginación al cambiar de conversación", async () => {
    const otherChat = {
      ...directChat,
      id: 11,
      participants: [
        { id: 1, name: "Cuenta", avatar_url: null },
        { id: 9, name: "Luis", avatar_url: null },
      ],
    };
    mocks.fetchChats.mockResolvedValue([directChat, otherChat]);
    mocks.fetchMessages.mockImplementation(async (chatId: number, options?: { beforeId?: number }) => {
      if (chatId === 10 && options?.beforeId) return pageOf(46, 5);
      return chatId === 10 ? pageOf(51, 50) : pageOf(101, 50);
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Cargar mensajes anteriores" }));
    await screen.findByText("No hay más mensajes");
    expect(screen.queryByRole("button", { name: "Cargar mensajes anteriores" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Luis/ }));
    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenLastCalledWith(11));
    expect(await screen.findByRole("button", { name: "Cargar mensajes anteriores" })).toBeInTheDocument();
  });

  it("previsualiza imagen y vídeo antes de enviar y revoca el object URL al quitarlos", async () => {
    const otherChat = {
      ...directChat,
      id: 11,
      participants: [
        { id: 1, name: "Cuenta", avatar_url: null },
        { id: 9, name: "Luis", avatar_url: null },
      ],
    };
    const createObjectURL = vi.fn((file: File) => `blob:${file.name}`);
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: createObjectURL, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectURL, configurable: true });
    mocks.fetchChats.mockResolvedValue([directChat, otherChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const input = screen.getByLabelText("Adjuntar archivo");

    const image = new File(["img"], "foto.png", { type: "image/png" });
    await user.upload(input, image);
    const imagePreview = await screen.findByRole("img", { name: "Vista previa de foto.png" });
    expect(imagePreview).toHaveAttribute("src", "blob:foto.png");

    await user.click(screen.getByRole("button", { name: "Quitar archivo adjunto" }));
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:foto.png");

    const video = new File(["vid"], "clip.mp4", { type: "video/mp4" });
    await user.upload(input, video);
    const videoPreview = await screen.findByLabelText("Vista previa de clip.mp4");
    expect(videoPreview.tagName).toBe("VIDEO");
    expect(videoPreview).toHaveAttribute("src", "blob:clip.mp4");
    expect(videoPreview).toHaveAttribute("controls");
    expect(videoPreview).not.toHaveAttribute("autoplay");

    // Cambiar de conversación descarta el adjunto y revoca su URL.
    await user.click(screen.getByRole("button", { name: /Luis/ }));
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:clip.mp4"));
    expect(screen.queryByLabelText("Vista previa de clip.mp4")).not.toBeInTheDocument();
  });

  it("pega una imagen válida, la previsualiza y la envía como adjunto", async () => {
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn(() => "blob:pegada"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectURL, configurable: true });
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.upload.mockResolvedValue(sampleMessage({
      id: 46,
      conversation_id: 10,
      user_id: 1,
      content: "Mira",
      type: "image",
      attachment: { name: "pegada.png", mime_type: "image/png", size_bytes: 3 },
    }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");
    const pasted = new File(["img"], "pegada.png", { type: "image/png" });

    const notCancelled = fireEvent.paste(composer, { clipboardData: clipboardWithFile(pasted) });
    expect(notCancelled).toBe(false);
    expect(await screen.findByRole("img", { name: "Vista previa de pegada.png" })).toHaveAttribute("src", "blob:pegada");

    await user.type(composer, "Mira");
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    await waitFor(() => expect(mocks.upload).toHaveBeenCalledWith(10, pasted, "Mira", undefined, expect.any(Function), undefined));
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:pegada"));
    expect(screen.queryByRole("img", { name: "Vista previa de pegada.png" })).not.toBeInTheDocument();
  });

  it("rechaza imágenes pegadas con tipo o tamaño no permitidos y no las adjunta", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");

    const gif = new File(["gif"], "animada.gif", { type: "image/gif" });
    fireEvent.paste(composer, { clipboardData: clipboardWithFile(gif) });
    expect(await screen.findByRole("alert")).toHaveTextContent("Ese tipo de archivo no está permitido");
    expect(screen.queryByRole("button", { name: "Quitar archivo adjunto" })).not.toBeInTheDocument();

    const big = new File(["big"], "grande.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 25 * 1024 * 1024 + 1 });
    fireEvent.paste(composer, { clipboardData: clipboardWithFile(big) });
    expect(await screen.findByRole("alert")).toHaveTextContent("El archivo no puede superar 25 MiB.");
    expect(screen.queryByRole("button", { name: "Quitar archivo adjunto" })).not.toBeInTheDocument();
  });

  it("pegar texto normal no intercepta el evento ni adjunta archivos", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");

    const notCancelled = fireEvent.paste(composer, {
      clipboardData: clipboardWithFile(undefined, "texto pegado"),
    });
    expect(notCancelled).toBe(true);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar archivo adjunto" })).not.toBeInTheDocument();
  });

  it("descarta respuestas obsoletas al cambiar de conversación y no marca leída la anterior", async () => {
    const otherChat = {
      ...directChat,
      id: 11,
      participants: [
        { id: 1, name: "Cuenta", avatar_url: null },
        { id: 9, name: "Luis", avatar_url: null },
      ],
    };
    const firstResponse = deferred<Message[]>();
    const secondResponse = deferred<Message[]>();
    mocks.fetchChats.mockResolvedValue([directChat, otherChat]);
    mocks.fetchMessages.mockImplementation((chatId: number) => (
      chatId === 10 ? firstResponse.promise : secondResponse.promise
    ));
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenCalledWith(10));
    await user.click(screen.getByRole("button", { name: /Luis/ }));
    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenCalledWith(11));

    await act(async () => {
      secondResponse.resolve([sampleMessage({ id: 200, conversation_id: 11, content: "Chat nuevo" })]);
    });
    expect(await screen.findByText("Chat nuevo")).toBeInTheDocument();

    // La primera petición termina después: su mensaje y su lectura se descartan.
    await act(async () => {
      firstResponse.resolve([sampleMessage({ id: 100, conversation_id: 10, content: "Chat viejo" })]);
    });
    expect(screen.queryByText("Chat viejo")).not.toBeInTheDocument();
    expect(screen.getByText("Chat nuevo")).toBeInTheDocument();
    // Sólo la lectura del efecto de selección; la respuesta tardía no añade otra.
    expect(mocks.read.mock.calls.filter(([conversationId]) => conversationId === 10)).toHaveLength(1);
    await waitFor(() => expect(mocks.read).toHaveBeenCalledWith(11));
  });

  it("no consume la compensación de scroll con un mensaje entrante durante la carga de anteriores", async () => {
    const initialPage = pageOf(51, 50);
    const earlierPage = pageOf(46, 5);
    const earlierRequest = deferred<Message[]>();
    const { echo, handlers } = makeEchoMock();
    mocks.echo.mockReturnValue(echo);
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { beforeId?: number }) => (
      options?.beforeId ? earlierRequest.promise : initialPage
    ));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Mensaje 100");
    await waitFor(() => expect(handlers.has("user.1:.message.new")).toBe(true));

    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    let scrollHeight = 1000;
    Object.defineProperty(viewport, "scrollHeight", { get: () => scrollHeight, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 0, writable: true, configurable: true });

    fireEvent.scroll(viewport);
    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenCalledWith(10, { beforeId: 51, limit: 50 }));

    // Un mensaje entrante cambia `messages` mientras la página anterior vuela.
    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 10,
      message: sampleMessage({ id: 101, content: "Mensaje entrante" }),
    }));
    expect(await screen.findByText("Mensaje entrante")).toBeInTheDocument();

    scrollHeight = 1600;
    await act(async () => { earlierRequest.resolve(earlierPage); });

    expect(await screen.findByText("Mensaje 46")).toBeInTheDocument();
    // La compensación sigue viva: 0 + (1600 - 1000), pese al mensaje entrante.
    expect(viewport.scrollTop).toBe(600);
  });

  it("no reactiva los flags del chat nuevo cuando termina una carga anterior", async () => {
    const otherChat = {
      ...directChat,
      id: 11,
      participants: [
        { id: 1, name: "Cuenta", avatar_url: null },
        { id: 9, name: "Luis", avatar_url: null },
      ],
    };
    const earlierA = deferred<Message[]>();
    const earlierB = deferred<Message[]>();
    mocks.fetchChats.mockResolvedValue([directChat, otherChat]);
    mocks.fetchMessages.mockImplementation((chatId: number, options?: { beforeId?: number }) => {
      if (chatId === 10) return options?.beforeId ? earlierA.promise : Promise.resolve(pageOf(51, 50));
      return options?.beforeId ? earlierB.promise : Promise.resolve(pageOf(201, 50));
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Mensaje 100");
    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    Object.defineProperty(viewport, "scrollHeight", { value: 1000, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 0, writable: true, configurable: true });
    fireEvent.scroll(viewport);
    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenCalledWith(10, { beforeId: 51, limit: 50 }));

    await user.click(screen.getByRole("button", { name: /Luis/ }));
    await screen.findByText("Mensaje 250");
    await user.click(screen.getByRole("button", { name: "Cargar mensajes anteriores" }));
    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenCalledWith(11, { beforeId: 201, limit: 50 }));

    // La petición antigua de A termina mientras B sigue cargando.
    await act(async () => { earlierA.resolve(pageOf(46, 5)); });
    const loadingButton = screen.getByRole("button", { name: "Cargar mensajes anteriores" });
    expect(loadingButton).toBeDisabled();
    expect(loadingButton).toHaveTextContent("Cargando…");

    const earlierBCalls = () => mocks.fetchMessages.mock.calls.filter(([chatId, options]) => (
      chatId === 11 && options?.beforeId
    ));
    expect(earlierBCalls()).toHaveLength(1);

    await act(async () => { earlierB.resolve(pageOf(196, 5)); });
    expect(await screen.findByText("Mensaje 196")).toBeInTheDocument();
    expect(await screen.findByText("No hay más mensajes")).toBeInTheDocument();
  });

  it("al reconectar conserva historial y scroll y añade sólo los mensajes nuevos", async () => {
    const initialPage = pageOf(51, 50);
    const earlierPage = pageOf(46, 5);
    const latestPage = pageOf(52, 50);
    const earlierRequest = deferred<Message[]>();
    let latestRequested = false;
    const { echo, connectionHandlers } = makeEchoMock();
    mocks.echo.mockReturnValue(echo);
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockImplementation((_chatId: number, options?: { beforeId?: number }) => {
      if (options?.beforeId) return earlierRequest.promise;
      return Promise.resolve(latestRequested ? latestPage : initialPage);
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Mensaje 100");
    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    let scrollHeight = 1000;
    Object.defineProperty(viewport, "scrollHeight", { get: () => scrollHeight, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 0, writable: true, configurable: true });
    fireEvent.scroll(viewport);
    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenCalledWith(10, { beforeId: 51, limit: 50 }));
    scrollHeight = 1600;
    await act(async () => { earlierRequest.resolve(earlierPage); });
    expect(await screen.findByText("Mensaje 46")).toBeInTheDocument();
    expect(await screen.findByText("No hay más mensajes")).toBeInTheDocument();
    expect(viewport.scrollTop).toBe(600);
    await waitFor(() => expect(connectionHandlers.has("connected")).toBe(true));

    latestRequested = true;
    await act(async () => { connectionHandlers.get("connected")?.(); });

    expect(await screen.findByText("Mensaje 101")).toBeInTheDocument();
    expect(screen.getByText("Mensaje 46")).toBeInTheDocument();
    expect(screen.getByText("Mensaje 51")).toBeInTheDocument();
    expect(screen.getByText("No hay más mensajes")).toBeInTheDocument();
    // No se reinició el historial ni se saltó al final.
    expect(viewport.scrollTop).toBe(600);
    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenCalledTimes(3));
  });

  it("no envía una mención que pasó a formar parte de otra palabra", async () => {
    const anaGroup = {
      ...groupChat,
      participants: [
        { id: 1, name: "Cuenta", avatar_url: null },
        { id: 8, name: "Ana", avatar_url: null },
      ],
    };
    mocks.fetchChats.mockResolvedValue([anaGroup]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.sendMessage.mockResolvedValue(sampleMessage({ id: 90, conversation_id: 30, user_id: 1 }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");
    await user.type(composer, "@a");
    await user.click(await screen.findByRole("option", { name: "Mencionar a Ana" }));
    expect(composer).toHaveValue("@Ana ");

    await user.clear(composer);
    await user.type(composer, "@Anabel");
    await user.keyboard("{Enter}");

    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(1));
    expect(mocks.sendMessage).toHaveBeenCalledWith(30, { content: "@Anabel", type: "text" });
  });

  it("no resalta una mención dentro de una dirección de correo y conserva el separador", async () => {
    const anaGroup = {
      ...groupChat,
      participants: [
        { id: 1, name: "Cuenta", avatar_url: null },
        { id: 8, name: "Ana", avatar_url: null },
      ],
    };
    mocks.fetchChats.mockResolvedValue([anaGroup]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({
        id: 82,
        conversation_id: 30,
        content: "correo@Ana y @Ana",
        mentions: [{ id: 8, name: "Ana" }],
      }),
    ]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const article = await screen.findByRole("article");
    const marks = article.querySelectorAll("mark");

    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent("@Ana");
    expect(article.textContent).toContain("correo@Ana y @Ana");
  });

  it("avisa y no reemplaza el adjunto al pegar una segunda imagen", async () => {
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn((file: File) => `blob:${file.name}`), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");
    const first = new File(["img"], "primera.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Adjuntar archivo"), first);
    expect(await screen.findByRole("img", { name: "Vista previa de primera.png" })).toBeInTheDocument();

    const second = new File(["img2"], "segunda.png", { type: "image/png" });
    fireEvent.paste(composer, { clipboardData: clipboardWithFile(second) });

    expect(await screen.findByRole("alert")).toHaveTextContent("Ya hay un archivo adjunto; quítalo para pegar otro");
    expect(screen.getByRole("img", { name: "Vista previa de primera.png" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Vista previa de segunda.png" })).not.toBeInTheDocument();
  });

  it("no adjunta una imagen pegada mientras el mensaje se está enviando", async () => {
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn((file: File) => `blob:${file.name}`), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    const pendingUpload = deferred<Message>();
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.upload.mockReturnValue(pendingUpload.promise);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");
    const first = new File(["img"], "primera.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Adjuntar archivo"), first);
    await screen.findByRole("img", { name: "Vista previa de primera.png" });
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(1));

    const second = new File(["img2"], "segunda.png", { type: "image/png" });
    fireEvent.paste(composer, { clipboardData: clipboardWithFile(second) });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Vista previa de primera.png" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Vista previa de segunda.png" })).not.toBeInTheDocument();
    await act(async () => {
      pendingUpload.resolve(sampleMessage({ id: 90, conversation_id: 10, user_id: 1 }));
    });
  });

  it("deriva un nombre por MIME al pegar una imagen sin nombre", async () => {
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn(() => "blob:sin-nombre"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");
    const unnamed = new File(["img"], "", { type: "image/png" });
    fireEvent.paste(composer, { clipboardData: clipboardWithFile(unnamed) });

    expect(await screen.findByRole("img", { name: "Vista previa de imagen.png" })).toHaveAttribute("src", "blob:sin-nombre");
  });

  it("marca fin de historial y oculta el botón si la página anterior responde 404", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages
      .mockResolvedValueOnce(pageOf(51, 50))
      .mockRejectedValueOnce({ response: { status: 404 } });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Mensaje 100");
    await user.click(screen.getByRole("button", { name: "Cargar mensajes anteriores" }));

    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenLastCalledWith(10, { beforeId: 51, limit: 50 }));
    expect(await screen.findByText("No hay más mensajes")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cargar mensajes anteriores" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("cierra menciones con Tab y blur, y mantiene la opción seleccionable", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");
    await user.type(composer, "hola @a");
    expect(await screen.findByRole("listbox", { name: "Menciones" })).toBeInTheDocument();
    await user.tab();
    expect(screen.queryByRole("listbox", { name: "Menciones" })).not.toBeInTheDocument();

    composer.focus();
    await user.clear(composer);
    await user.type(composer, "hola @a");
    expect(await screen.findByRole("listbox", { name: "Menciones" })).toBeInTheDocument();
    fireEvent.blur(composer);
    expect(screen.queryByRole("listbox", { name: "Menciones" })).not.toBeInTheDocument();

    composer.focus();
    await user.clear(composer);
    await user.type(composer, "hola @a");
    await user.click(await screen.findByRole("option", { name: "Mencionar a Ana Prueba" }));
    expect(composer).toHaveValue("hola @Ana Prueba ");
    expect(screen.queryByRole("listbox", { name: "Menciones" })).not.toBeInTheDocument();
  });

  it("cierra la conversación con Escape cuando no hay overlays", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage()]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Mensaje original");

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => expect(screen.queryByText("Mensaje original")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Ana Prueba/ })).toBeInTheDocument();
    expect(screen.getByText("Tus conversaciones, en privado")).toBeInTheDocument();
  });

  it("no cierra con el selector de reacciones ni el de emojis abiertos", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage()]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Reaccionar a mensaje de Ana Prueba" }));
    expect(screen.getByRole("menu", { name: "Reacciones para mensaje de Ana Prueba" })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(screen.getByText("Mensaje original")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Insertar emoji" }));
    expect(screen.getByRole("dialog", { name: "Selector de emojis" })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Selector de emojis" })).not.toBeInTheDocument());
    expect(screen.getByText("Mensaje original")).toBeInTheDocument();
  });

  it("no cierra con el autocompletado de menciones abierto", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage({ conversation_id: 30 })]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    const composer = await screen.findByLabelText("Escribe un mensaje");
    await user.type(composer, "@");
    expect(await screen.findByRole("listbox", { name: "Menciones" })).toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("listbox", { name: "Menciones" })).not.toBeInTheDocument();
    expect(screen.getByText("Mensaje original")).toBeInTheDocument();
  });

  it("no cierra con el panel de grupo abierto; su propio Escape lo cierra", async () => {
    mocks.fetchChats.mockResolvedValue([groupChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage({ conversation_id: 30 })]);
    mocks.profile.mockResolvedValue(groupChat);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    await user.click(await screen.findByRole("button", { name: "Ver grupo" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Mensaje original")).toBeInTheDocument();
  });

  it("no cierra la conversación mientras se responde a un mensaje", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage()]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Responder a Ana Prueba" }));
    expect(screen.getByText(/Respondiendo a Ana Prueba/)).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.getByText(/Respondiendo a Ana Prueba/)).toBeInTheDocument();
    expect(document.getElementById("message-44")).not.toBeNull();
  });

  it("vuelve de la vista de perfil a los chats con Escape", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await screen.findByRole("button", { name: /Ana Prueba/ });
    await user.click(screen.getByRole("button", { name: "Abrir perfil" }));
    expect(await screen.findByText("Perfil de prueba")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => expect(screen.queryByText("Perfil de prueba")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Buscar personas por nombre o correo")).toBeInTheDocument();
  });

  it("fija y quita un mensaje directo mostrando autor y extracto en la franja", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage()]);
    mocks.pinMessage.mockResolvedValue({ pinned: sampleMessage() });
    mocks.unpinMessage.mockResolvedValue({ pinned: null });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Fijar mensaje de Ana Prueba" }));

    await waitFor(() => expect(mocks.pinMessage).toHaveBeenCalledWith(10, 44));
    const strip = await screen.findByRole("status", { name: "Mensaje fijado" });
    expect(within(strip).getByText("Fijado · Ana Prueba")).toBeInTheDocument();
    expect(within(strip).getByText("Mensaje original")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dejar de fijar mensaje de Ana Prueba" }))
      .toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Quitar mensaje fijado" }));

    await waitFor(() => expect(mocks.unpinMessage).toHaveBeenCalledWith(10));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Mensaje fijado" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Fijar mensaje de Ana Prueba" })).toBeInTheDocument();
  });

  it("reemplaza el fijado anterior al fijar otro mensaje", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ id: 44, content: "Primero" }),
      sampleMessage({ id: 45, content: "Segundo" }),
    ]);
    mocks.pinMessage
      .mockResolvedValueOnce({ pinned: sampleMessage({ id: 44, content: "Primero" }) })
      .mockResolvedValueOnce({ pinned: sampleMessage({ id: 45, content: "Segundo" }) });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(within(document.getElementById("message-44")!).getByRole("button", { name: "Fijar mensaje de Ana Prueba" }));
    await waitFor(() => expect(mocks.pinMessage).toHaveBeenCalledWith(10, 44));
    await waitFor(() => expect(within(screen.getByRole("status", { name: "Mensaje fijado" })).getByText("Primero")).toBeInTheDocument());

    await user.click(within(document.getElementById("message-45")!).getByRole("button", { name: "Fijar mensaje de Ana Prueba" }));
    await waitFor(() => expect(mocks.pinMessage).toHaveBeenCalledWith(10, 45));

    const strip = screen.getByRole("status", { name: "Mensaje fijado" });
    expect(within(strip).getByText("Segundo")).toBeInTheDocument();
    expect(within(strip).queryByText("Primero")).not.toBeInTheDocument();
  });

  it("muestra un error accesible si fijar falla y no inventa el estado", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage()]);
    mocks.pinMessage.mockRejectedValue({ response: { status: 403 } });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Fijar mensaje de Ana Prueba" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No tienes permiso para fijar mensajes en esta conversación.");
    expect(screen.queryByRole("status", { name: "Mensaje fijado" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fijar mensaje de Ana Prueba" })).toBeInTheDocument();
  });

  it("permite fijar al creador y al admin del grupo", async () => {
    const asCreator = { ...groupChat, created_by: 1, participants: groupChat.participants };
    const asAdmin = {
      ...groupChat,
      created_by: 8,
      participants: groupChat.participants.map((person) => (
        person.id === 1 ? { ...person, role: "admin" as const } : person
      )),
    };

    for (const scenario of [asCreator, asAdmin]) {
      mocks.fetchChats.mockResolvedValue([scenario]);
      mocks.fetchMessages.mockResolvedValue([sampleMessage({ conversation_id: 30 })]);
      const user = userEvent.setup();
      const view = render(<ChatDashboard onLogout={vi.fn()} />);

      await user.click(await screen.findByRole("button", { name: /Equipo/ }));
      expect(await screen.findByRole("button", { name: "Fijar mensaje de Ana Prueba" })).toBeInTheDocument();

      view.unmount();
    }
  });

  it("no permite fijar a un miembro raso ni en un grupo archivado", async () => {
    const asMember = {
      ...groupChat,
      created_by: 8,
      participants: groupChat.participants.map((person) => (
        person.id === 1 ? { ...person, role: "member" as const } : person
      )),
    };
    mocks.fetchChats.mockResolvedValue([asMember]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage({ conversation_id: 30 })]);
    const user = userEvent.setup();
    const firstView = render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    await screen.findByText("Mensaje original");
    expect(screen.getByRole("button", { name: "Reaccionar a mensaje de Ana Prueba" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Fijar mensaje/ })).not.toBeInTheDocument();
    firstView.unmount();

    const asCreatorForArchived = {
      ...groupChat,
      created_by: 1,
      participants: groupChat.participants,
    };
    const archivedGroup = {
      ...asCreatorForArchived,
      archived_at: "2026-01-02T00:00:00Z",
      pinned_message: sampleMessage({ conversation_id: 30, id: 44 }),
    };
    mocks.fetchChats.mockResolvedValue([archivedGroup]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage({ conversation_id: 30 })]);
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    expect(await screen.findByRole("status", { name: "Mensaje fijado" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Fijar mensaje/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar mensaje fijado" })).not.toBeInTheDocument();
  });

  it("actualiza el fijado en tiempo real sin alterar el contador de no leídos", async () => {
    const { echo, handlers } = makeEchoMock();
    const otherChat = {
      ...directChat,
      id: 31,
      unread_count: 4,
      participants: [
        { id: 1, name: "Cuenta", avatar_url: null },
        { id: 9, name: "Otra Persona", avatar_url: null },
      ],
    };
    mocks.fetchChats.mockResolvedValue([directChat, otherChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage({ id: 44, content: "Mensaje original" })]);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await waitFor(() => expect(handlers.has("conversation.10:.message.pinned")).toBe(true));
    const onPinned = handlers.get("conversation.10:.message.pinned")!;
    const onUnpinned = handlers.get("conversation.10:.message.unpinned")!;

    // Evento de otra conversación: se ignora.
    act(() => onPinned({ conversation_id: 99, message_id: 44, pinned_by: 1 }));
    expect(screen.queryByRole("status", { name: "Mensaje fijado" })).not.toBeInTheDocument();

    act(() => onPinned({ conversation_id: 10, message_id: 44, pinned_by: 8 }));
    const strip = await screen.findByRole("status", { name: "Mensaje fijado" });
    expect(within(strip).getByText("Mensaje original")).toBeInTheDocument();
    expect(screen.getByLabelText("4 mensajes sin leer")).toBeInTheDocument();

    act(() => onUnpinned({ conversation_id: 10, message_id: 44, pinned_by: 8 }));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Mensaje fijado" })).not.toBeInTheDocument());
    expect(screen.getByLabelText("4 mensajes sin leer")).toBeInTheDocument();
  });

  it("reconcilia la lista si el mensaje fijado aún no está cargado", async () => {
    const { echo, handlers } = makeEchoMock();
    const pinnedFromList = sampleMessage({ id: 999, content: "Antiguo fijado" });
    mocks.fetchChats
      .mockResolvedValueOnce([directChat])
      .mockResolvedValue([{ ...directChat, pinned_message: pinnedFromList }]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage()]);
    mocks.echo.mockReturnValue(echo);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await waitFor(() => expect(handlers.has("conversation.10:.message.pinned")).toBe(true));

    act(() => handlers.get("conversation.10:.message.pinned")?.({ conversation_id: 10, message_id: 999, pinned_by: 8 }));

    expect(await screen.findByText("Antiguo fijado")).toBeInTheDocument();
    expect(mocks.fetchChats).toHaveBeenCalledTimes(2);
  });

  it("desplaza al mensaje fijado cuando está cargado", async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(Element.prototype, "scrollIntoView", { value: scrollIntoView, configurable: true });
    mocks.fetchChats.mockResolvedValue([{ ...directChat, pinned_message: sampleMessage({ id: 44 }) }]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage({ id: 44, content: "Mensaje original" })]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Ir al mensaje fijado de Ana Prueba" }));

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
  });

  it("no se desplaza si el mensaje fijado no está en la página cargada", async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(Element.prototype, "scrollIntoView", { value: scrollIntoView, configurable: true });
    mocks.fetchChats.mockResolvedValue([
      { ...directChat, pinned_message: sampleMessage({ id: 999, content: "No cargado" }) },
    ]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage({ id: 44, content: "Mensaje original" })]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Ir al mensaje fijado de Ana Prueba" }));

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("elimina la conversación tras confirmar, la quita de la lista y deselecciona", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage()]);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Eliminar conversación" }));

    await waitFor(() => expect(mocks.deleteConversation).toHaveBeenCalledWith(10));
    expect(confirm).toHaveBeenCalledWith("¿Eliminar esta conversación de tu lista? Los demás participantes seguirán viéndola");
    // Vuelve a la lista sin chat: desaparece la cabecera y el chat de la lista.
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Ana Prueba" })).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Eliminar conversación" })).not.toBeInTheDocument();
    expect(screen.getByText("Tus conversaciones, en privado")).toBeInTheDocument();
  });

  it("no elimina nada si se cancela la confirmación", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage()]);
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Eliminar conversación" }));

    expect(mocks.deleteConversation).not.toHaveBeenCalled();
    // La conversación sigue abierta y seleccionada.
    expect(screen.getByRole("heading", { name: "Ana Prueba" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Eliminar conversación" })).toBeInTheDocument();
    expect(screen.queryByText("Tus conversaciones, en privado")).not.toBeInTheDocument();
  });

  it("conserva el chat y muestra un error accesible si eliminar falla", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage()]);
    mocks.deleteConversation.mockRejectedValue({ response: { status: 500 } });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Eliminar conversación" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo eliminar la conversación. Comprueba la conexión e inténtalo de nuevo.");
    expect(screen.getByRole("heading", { name: "Ana Prueba" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Eliminar conversación" })).toBeInTheDocument();
    expect(screen.queryByText("Tus conversaciones, en privado")).not.toBeInTheDocument();
  });

  it("permite eliminar también un grupo archivado sin mezclarlo con «Salir del grupo»", async () => {
    const archivedGroup = { ...groupChat, archived_at: "2026-01-02T00:00:00Z" };
    mocks.fetchChats.mockResolvedValue([archivedGroup]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage({ conversation_id: 30 })]);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));

    const deleteButton = await screen.findByRole("button", { name: "Eliminar conversación" });
    expect(deleteButton).toBeEnabled();
    // «Salir del grupo» vive en el panel del grupo y es una acción distinta.
    expect(screen.queryByRole("button", { name: "Salir del grupo" })).not.toBeInTheDocument();

    await user.click(deleteButton);

    await waitFor(() => expect(mocks.deleteConversation).toHaveBeenCalledWith(30));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Equipo" })).not.toBeInTheDocument());
    expect(screen.getByText("Tus conversaciones, en privado")).toBeInTheDocument();
  });

  it("actualiza la tarjeta al recibir message.preview e ignora otros chats o mensajes no cargados", async () => {
    const { echo, handlers } = makeEchoMock();
    mocks.echo.mockReturnValue(echo);
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ id: 44, content: "Mira https://ejemplo.test/nota" }),
    ]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await waitFor(() => expect(handlers.has("conversation.10:.message.preview")).toBe(true));
    const onPreview = handlers.get("conversation.10:.message.preview")!;

    // Otro chat: se ignora.
    act(() => onPreview({
      conversation_id: 99,
      message_id: 44,
      link_preview: {
        url: "https://otro.test",
        title: "Otro chat",
        description: null,
        site_name: null,
        image_url: null,
      },
    }));
    expect(screen.queryByRole("link", { name: /Abrir enlace:/ })).not.toBeInTheDocument();

    // Mensaje no cargado: se ignora.
    act(() => onPreview({
      conversation_id: 10,
      message_id: 999,
      link_preview: {
        url: "https://no-cargado.test",
        title: "No cargado",
        description: null,
        site_name: null,
        image_url: null,
      },
    }));
    expect(screen.queryByRole("link", { name: /Abrir enlace:/ })).not.toBeInTheDocument();

    act(() => onPreview({
      conversation_id: 10,
      message_id: 44,
      link_preview: {
        url: "https://ejemplo.test/nota",
        title: "Título remoto",
        description: "Descripción remota",
        site_name: "Ejemplo",
        image_url: null,
      },
    }));

    const card = await screen.findByRole("link", {
      name: "Abrir enlace: Título remoto (se abre en una pestaña nueva)",
    });
    expect(card).toHaveAttribute("href", "https://ejemplo.test/nota");
    expect(card).toHaveAttribute("target", "_blank");
    expect(card).toHaveAttribute("rel", "noopener noreferrer nofollow");
    expect(within(card).getByText("Descripción remota")).toBeInTheDocument();
  });

  it("muestra link_preview cargado en el payload y no añade tarjeta a mensajes antiguos", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ id: 43, content: "Mensaje antiguo sin vista previa" }),
      sampleMessage({
        id: 44,
        content: "Mira https://ejemplo.test/nota",
        link_preview: {
          url: "https://ejemplo.test/nota",
          title: "Nota cargada",
          description: null,
          site_name: "Ejemplo",
          image_url: null,
        },
      }),
    ]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const card = await screen.findByRole("link", {
      name: "Abrir enlace: Nota cargada (se abre en una pestaña nueva)",
    });
    expect(card).toHaveAttribute("href", "https://ejemplo.test/nota");
    expect(card).toHaveAttribute("rel", "noopener noreferrer nofollow");

    const oldBubble = document.getElementById("message-43")!;
    expect(within(oldBubble).queryByRole("link", { name: /Abrir enlace:/ })).not.toBeInTheDocument();
    // El enlace del texto sigue siendo un enlace seguro e independiente de la tarjeta.
    const article = document.getElementById("message-44")!;
    const textLink = within(article).getByRole("link", { name: "https://ejemplo.test/nota" });
    expect(textLink).toHaveAttribute("rel", "noopener noreferrer nofollow");
  });

  it("conserva link_preview en un mensaje entrante por message.sent", async () => {
    const { echo, handlers } = makeEchoMock();
    mocks.echo.mockReturnValue(echo);
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await waitFor(() => expect(handlers.has("conversation.10:.message.sent")).toBe(true));

    act(() => handlers.get("conversation.10:.message.sent")?.({
      message: sampleMessage({
        id: 45,
        content: "https://ejemplo.test/entrante",
        link_preview: {
          url: "https://ejemplo.test/entrante",
          title: "Entrante",
          description: null,
          site_name: null,
          image_url: null,
        },
      }),
    }));

    expect(await screen.findByRole("link", {
      name: "Abrir enlace: Entrante (se abre en una pestaña nueva)",
    })).toHaveAttribute("href", "https://ejemplo.test/entrante");
  });

  it("edita un mensaje propio reciente, guarda con PATCH y muestra «editado»", async () => {
    const createdAt = new Date(Date.now() - 30_000).toISOString();
    const ownMessage = sampleMessage({
      id: 44,
      user_id: 1,
      user: { id: 1, name: "Cuenta" },
      content: "Texto original",
      created_at: createdAt,
    });
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([ownMessage]);
    mocks.editMessage.mockResolvedValue({
      ...ownMessage,
      content: "Texto actualizado",
      edited_at: "2026-12-14T12:05:00.000Z",
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Texto original");
    await user.click(screen.getByRole("button", { name: "Editar mensaje de Cuenta" }));

    const editor = screen.getByLabelText("Editar mensaje") as HTMLTextAreaElement;
    expect(editor).toHaveValue("Texto original");
    await user.clear(editor);
    await user.type(editor, "Texto actualizado");
    await user.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(mocks.editMessage).toHaveBeenCalledWith(44, "Texto actualizado"));
    expect(await screen.findByText("Texto actualizado")).toBeInTheDocument();
    expect(screen.queryByText("Texto original")).not.toBeInTheDocument();
    expect(screen.getByText("editado")).toHaveAttribute("title", expect.stringContaining("Editado"));
  });

  it("actualiza la vista previa de la lista al editar el último mensaje y usa un modal", async () => {
    const createdAt = new Date(Date.now() - 30_000).toISOString();
    const ownMessage = sampleMessage({
      id: 44,
      user_id: 1,
      user: { id: 1, name: "Cuenta" },
      content: "Texto original",
      created_at: createdAt,
    });
    const chatWithLatest = {
      ...directChat,
      latest_message: {
        id: 44, conversation_id: 10, user_id: 1, content: "Texto original", type: "text", created_at: createdAt,
      },
    };
    mocks.fetchChats.mockResolvedValue([chatWithLatest]);
    mocks.fetchMessages.mockResolvedValue([ownMessage]);
    mocks.editMessage.mockResolvedValue({
      ...ownMessage,
      content: "Texto nuevo del último",
      edited_at: "2026-12-14T12:05:00.000Z",
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findAllByText("Texto original");
    await user.click(screen.getByRole("button", { name: "Editar mensaje de Cuenta" }));
    expect(screen.getByRole("dialog", { name: "Edición de mensaje" })).toBeInTheDocument();

    const editor = screen.getByLabelText("Editar mensaje") as HTMLTextAreaElement;
    await user.clear(editor);
    await user.type(editor, "Texto nuevo del último");
    await user.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(mocks.editMessage).toHaveBeenCalledWith(44, "Texto nuevo del último"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edición de mensaje" })).not.toBeInTheDocument());
    // El mensaje y la vista previa de la lista muestran el texto actualizado.
    expect(screen.getAllByText("Texto nuevo del último").length).toBeGreaterThanOrEqual(2);
  });

  it("muestra un error accesible si editar responde 422 fuera de plazo y permite cancelar", async () => {
    const createdAt = new Date(Date.now() - 30_000).toISOString();
    const ownMessage = sampleMessage({
      id: 44,
      user_id: 1,
      user: { id: 1, name: "Cuenta" },
      content: "Texto original",
      created_at: createdAt,
    });
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([ownMessage]);
    mocks.editMessage.mockRejectedValue({ response: { status: 422 } });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Texto original");
    await user.click(screen.getByRole("button", { name: "Editar mensaje de Cuenta" }));
    const editor = screen.getByLabelText("Editar mensaje");
    await user.clear(editor);
    await user.type(editor, "Fuera de plazo");
    await user.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("el plazo de 5 minutos expiró");
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByText("Texto original")).toBeInTheDocument();
    expect(screen.queryByLabelText("Editar mensaje")).not.toBeInTheDocument();
  });

  it("oculta Editar fuera de plazo, en mensajes ajenos, view-once o archivados, y lo retira al vencer", async () => {
    const recent = new Date(Date.now() - 30_000).toISOString();
    const old = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ id: 41, user_id: 1, user: { id: 1, name: "Cuenta" }, content: "Antiguo", created_at: old }),
      sampleMessage({ id: 42, user_id: 8, content: "Ajeno", created_at: recent }),
      sampleMessage({ id: 43, user_id: 1, user: { id: 1, name: "Cuenta" }, content: "", created_at: recent, view_once: true, viewed: false }),
    ]);
    const user = userEvent.setup();
    const firstView = render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Antiguo");
    expect(screen.queryByRole("button", { name: /Editar mensaje/ })).not.toBeInTheDocument();
    expect(screen.getByText("Enviado · una sola vez")).toBeInTheDocument();
    firstView.unmount();

    const archivedChat = { ...directChat, archived_at: "2026-01-02T00:00:00Z" };
    mocks.fetchChats.mockResolvedValue([archivedChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ id: 44, user_id: 1, user: { id: 1, name: "Cuenta" }, content: "Reciente", created_at: recent }),
    ]);
    const secondView = render(<ChatDashboard onLogout={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Reciente");
    expect(screen.queryByRole("button", { name: /Editar mensaje/ })).not.toBeInTheDocument();
    secondView.unmount();

    // Vencimiento exacto del plazo con temporizador.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T12:00:00.000Z"));
    const almostExpired = new Date(Date.now() - (4 * 60 + 59) * 1000).toISOString();
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ id: 45, user_id: 1, user: { id: 1, name: "Cuenta" }, content: "Por vencer", created_at: almostExpired }),
    ]);
    render(<ChatDashboard onLogout={vi.fn()} />);
    await act(async () => { await Promise.resolve(); });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Ana Prueba/ }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText("Por vencer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar mensaje de Cuenta" })).toBeInTheDocument();

    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(screen.queryByRole("button", { name: "Editar mensaje de Cuenta" })).not.toBeInTheDocument();
  });

  it("actualiza contenido y edited_at con el evento message.edited y muestra «editado»", async () => {
    const { echo, handlers } = makeEchoMock();
    mocks.echo.mockReturnValue(echo);
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([sampleMessage({ id: 44, content: "Antes del evento" })]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await waitFor(() => expect(handlers.has("conversation.10:.message.edited")).toBe(true));
    const onEdited = handlers.get("conversation.10:.message.edited")!;

    // Otro chat o mensaje no cargado: se ignora.
    act(() => onEdited({ conversation_id: 99, message_id: 44, content: "Otro", edited_at: "2026-12-14T12:00:00Z" }));
    act(() => onEdited({ conversation_id: 10, message_id: 999, content: "Inexistente", edited_at: "2026-12-14T12:00:00Z" }));
    expect(screen.getByText("Antes del evento")).toBeInTheDocument();

    act(() => onEdited({
      conversation_id: 10,
      message_id: 44,
      content: "Después del evento",
      edited_at: "2026-12-14T12:01:00.000Z",
    }));

    expect(await screen.findByText("Después del evento")).toBeInTheDocument();
    expect(screen.queryByText("Antes del evento")).not.toBeInTheDocument();
    expect(screen.getByText("editado")).toHaveAttribute("title", expect.stringContaining("Editado"));
  });

  it("alterna view-once, envía texto con view_once y se desactiva tras enviar", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.sendMessage.mockResolvedValue(sampleMessage({
      id: 45,
      conversation_id: 10,
      user_id: 1,
      user: { id: 1, name: "Cuenta" },
      content: "",
      view_once: true,
      viewed: false,
    }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const toggle = screen.getByRole("button", { name: "Ver una sola vez" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Modo «Ver una sola vez» activo/)).toBeInTheDocument();

    await user.type(screen.getByLabelText("Escribe un mensaje"), "Solo una vez");
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledWith(10, {
      content: "Solo una vez",
      type: "text",
      view_once: true,
    }));
    await waitFor(() => expect(toggle).toHaveAttribute("aria-pressed", "false"));
    expect(screen.queryByText(/Modo «Ver una sola vez» activo/)).not.toBeInTheDocument();
    expect(await screen.findByText("Enviado · una sola vez")).toBeInTheDocument();
    expect(screen.queryByText("Solo una vez")).not.toBeInTheDocument();
  });

  it("envía una imagen view-once por multipart con view_once", async () => {
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn(() => "blob:foto"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.upload.mockResolvedValue(sampleMessage({
      id: 46,
      conversation_id: 10,
      user_id: 1,
      user: { id: 1, name: "Cuenta" },
      content: "",
      type: "image",
      view_once: true,
      viewed: false,
    }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(screen.getByRole("button", { name: "Ver una sola vez" }));
    const image = new File(["img"], "foto.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Adjuntar archivo"), image);
    await user.type(screen.getByLabelText("Escribe un mensaje"), "Mira");
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    await waitFor(() => expect(mocks.upload).toHaveBeenCalledWith(
      10,
      image,
      "Mira",
      undefined,
      expect.any(Function),
      undefined,
      true,
    ));
    expect(screen.getByRole("button", { name: "Ver una sola vez" })).toHaveAttribute("aria-pressed", "false");
  });

  it("rechaza adjuntos no imagen en view-once sin enviar", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const toggle = screen.getByRole("button", { name: "Ver una sola vez" });
    await user.click(toggle);
    const pdf = new File(["pdf"], "informe.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Adjuntar archivo"), pdf);
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("sólo permiten texto o una imagen");
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.sendMessage).not.toHaveBeenCalled();
    expect(toggle).toHaveAttribute("aria-pressed", "true");
  });

  it("muestra la tarjeta propia de view-once y actualiza Visto/No visto con el payload y message.viewed", async () => {
    const { echo, handlers } = makeEchoMock();
    mocks.echo.mockReturnValue(echo);
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ id: 44, user_id: 1, user: { id: 1, name: "Cuenta" }, content: "", view_once: true, viewed: false }),
      sampleMessage({ id: 45, user_id: 1, user: { id: 1, name: "Cuenta" }, content: "", view_once: true, viewed: true }),
    ]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const firstCard = (await screen.findByText("No visto")).closest("article")!;
    const secondCard = screen.getByText("Visto").closest("article")!;
    expect(within(firstCard).getByText("Enviado · una sola vez")).toBeInTheDocument();
    expect(within(secondCard).getByText("Enviado · una sola vez")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Editar mensaje/ })).not.toBeInTheDocument();

    await waitFor(() => expect(handlers.has("conversation.10:.message.viewed")).toBe(true));
    const onViewed = handlers.get("conversation.10:.message.viewed")!;
    act(() => onViewed({ conversation_id: 99, message_id: 44 }));
    expect(screen.getByText("No visto")).toBeInTheDocument();
    act(() => onViewed({ conversation_id: 10, message_id: 44 }));

    await waitFor(() => expect(screen.queryByText("No visto")).not.toBeInTheDocument());
    expect(screen.getAllByText("Visto")).toHaveLength(2);
  });

  it("revela un view-once recibido en modal con imagen diferida, cierra con Escape y no permite reabrirlo", async () => {
    const { echo, handlers } = makeEchoMock();
    mocks.echo.mockReturnValue(echo);
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({
        id: 44,
        user_id: 8,
        content: "",
        type: "image",
        view_once: true,
        viewed: false,
      }),
    ]);
    mocks.viewOnceMessage.mockResolvedValue({
      content: "Texto secreto",
      attachment: { name: "foto.png", mime_type: "image/png", size_bytes: 3, view_token: "tok" },
    });
    mocks.downloadViewOnceAttachment.mockResolvedValue(new Blob(["img"], { type: "image/png" }));
    const createObjectURL = vi.fn(() => "blob:view-once");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: createObjectURL, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectURL, configurable: true });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const reveal = await screen.findByRole("button", { name: "Mensaje de una sola vez · Toca para ver" });
    expect(mocks.viewOnceMessage).not.toHaveBeenCalled();
    expect(mocks.downloadViewOnceAttachment).not.toHaveBeenCalled();

    await user.click(reveal);
    await waitFor(() => expect(mocks.viewOnceMessage).toHaveBeenCalledWith(44));
    const dialog = await screen.findByRole("dialog", { name: "Mensaje de una sola vez" });
    expect(within(dialog).getByText("Texto secreto")).toBeInTheDocument();
    await waitFor(() => expect(mocks.downloadViewOnceAttachment).toHaveBeenCalledWith(44, "tok"));
    const image = await within(dialog).findByRole("img", { name: /foto.png/ });
    expect(image).toHaveAttribute("src", "blob:view-once");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText("Mensaje ya visto")).toBeInTheDocument();
    expect(screen.queryByText("Texto secreto")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mensaje de una sola vez · Toca para ver" })).not.toBeInTheDocument();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:view-once");
    expect(mocks.viewOnceMessage).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(handlers.has("conversation.10:.message.viewed")).toBe(true));
    // El evento de otro lector no oculta el view-once a un destinatario distinto.
    act(() => handlers.get("conversation.10:.message.viewed")?.({ conversation_id: 10, message_id: 44 }));
    expect(screen.getByText("Mensaje ya visto")).toBeInTheDocument();
  });

  it("muestra error accesible si el view-once ya fue visto o falla la petición", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ id: 44, user_id: 8, content: "", view_once: true, viewed: false }),
    ]);
    mocks.viewOnceMessage.mockRejectedValue({ response: { status: 422 } });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Mensaje de una sola vez · Toca para ver" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Este mensaje ya fue visto.");
    expect(await screen.findByText("Mensaje ya visto")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mensaje de una sola vez · Toca para ver" })).not.toBeInTheDocument();
  });

  it("en un grupo archivado permite ver un view-once pero no editar ni enviar", async () => {
    const archivedGroup = { ...groupChat, archived_at: "2026-01-02T00:00:00Z" };
    const recent = new Date(Date.now() - 30_000).toISOString();
    mocks.fetchChats.mockResolvedValue([archivedGroup]);
    mocks.fetchMessages.mockResolvedValue([
      sampleMessage({ id: 44, conversation_id: 30, user_id: 1, user: { id: 1, name: "Cuenta" }, content: "Texto propio reciente", created_at: recent }),
      sampleMessage({ id: 45, conversation_id: 30, user_id: 8, content: "", view_once: true, viewed: false }),
    ]);
    mocks.viewOnceMessage.mockResolvedValue({ content: "Secreto archivado", attachment: null });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo/ }));
    await screen.findByText("Texto propio reciente");
    expect(screen.queryByRole("button", { name: /Editar mensaje/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enviar mensaje" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver una sola vez" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Mensaje de una sola vez · Toca para ver" }));
    expect(await screen.findByRole("dialog", { name: "Mensaje de una sola vez" })).toHaveTextContent("Secreto archivado");
    await user.click(screen.getByRole("button", { name: "Cerrar mensaje de una sola vez" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText("Mensaje ya visto")).toBeInTheDocument();
  });

  it("agrupa los iconos del composer en un bloque compacto sin perder etiquetas accesibles", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const stickers = screen.getByRole("button", { name: "Stickers" });
    const attach = screen.getByRole("button", { name: "Adjuntar un archivo" });
    const emoji = screen.getByRole("button", { name: "Insertar emoji" });
    const mic = screen.getByRole("button", { name: "Grabar nota de voz" });
    const group = attach.parentElement!;

    expect(group.className).toContain("flex shrink-0 items-center gap-0 rounded-full border");
    for (const button of [stickers, attach, emoji, mic]) {
      expect(button.className).toContain("h-8 w-8");
      expect(group.contains(button)).toBe(true);
    }
    expect(screen.getByRole("button", { name: "Ver una sola vez" })).toBeInTheDocument();
  });

  it("muestra una etiqueta de tipo en la vista previa cuando el último mensaje no tiene texto", async () => {
    const base = { ...directChat, participants: [{ id: 1, name: "Cuenta", avatar_url: null }, { id: 8, name: "Ana Prueba", avatar_url: null }] };
    const makeChat = (id: number, name: string, latest: Record<string, unknown>) => ({
      ...base,
      id,
      name,
      participants: [{ id: 1, name: "Cuenta", avatar_url: null }, { id: 8, name, avatar_url: null }],
      latest_message: { id: id * 10, conversation_id: id, user_id: 8, content: "", type: "text", created_at: "2026-01-02T00:00:00Z", ...latest },
    });
    mocks.fetchChats.mockResolvedValue([
      makeChat(41, "Chat Imagen", { type: "image" }),
      makeChat(42, "Chat Video", { type: "video" }),
      makeChat(43, "Chat Audio", { type: "audio" }),
      makeChat(44, "Chat Documento", { type: "file" }),
      makeChat(45, "Chat Sticker", { type: "sticker", sticker: { id: 3, image_url: "/api/stickers/3/image", width: 512, height: 512 } }),
    ]);
    render(<ChatDashboard onLogout={vi.fn()} />);

    expect(await screen.findByText("Imagen")).toBeInTheDocument();
    expect(screen.getByText("Vídeo")).toBeInTheDocument();
    expect(screen.getByText("Audio")).toBeInTheDocument();
    expect(screen.getByText("Documento")).toBeInTheDocument();
    expect(screen.getByText("Sticker")).toBeInTheDocument();
  });

  it("abre un chat con no leídos desde el primer no leído, encadena after_id, pide contexto y no marca lectura al abrir", async () => {
    const unreadChat = { ...directChat, unread_count: 3 };
    const firstPage = pageOf(101, 50);
    const nextPage = pageOf(151, 2);
    const contextMessage = sampleMessage({ id: 100, content: "Contexto previo" });
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { fromUnread?: boolean; afterId?: number; beforeId?: number; limit?: number }) => {
      if (options?.fromUnread) return firstPage;
      if (options?.afterId === 150) return nextPage;
      if (options?.beforeId === 101) return [contextMessage];
      throw new Error("Llamada inesperada al flujo legado");
    });
    mocks.read.mockResolvedValue({ unread_count: 0 });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const separator = await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });
    await screen.findByText("Contexto previo");

    expect(mocks.fetchMessages).toHaveBeenNthCalledWith(1, 10, { fromUnread: true, limit: 50 });
    expect(mocks.fetchMessages).toHaveBeenNthCalledWith(2, 10, { afterId: 150, limit: 50 });
    expect(mocks.fetchMessages).toHaveBeenNthCalledWith(3, 10, { beforeId: 101, limit: 1 });
    expect(mocks.fetchMessages).toHaveBeenCalledTimes(3);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(screen.getByLabelText("3 mensajes sin leer")).toBeInTheDocument();

    // El separador queda después del contexto y justo antes del primer no leído.
    const contextEl = document.getElementById("message-100")!;
    const firstUnreadEl = document.getElementById("message-101")!;
    expect(contextEl.compareDocumentPosition(separator) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(separator.compareDocumentPosition(firstUnreadEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(separator).getByRole("button", { name: "Nuevos mensajes no leídos" })).toBeInTheDocument();
  });

  it("posiciona el scroll inicial cerca del separador y no al final", async () => {
    const unreadChat = { ...directChat, unread_count: 1 };
    const initial = deferred<Message[]>();
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation((_chatId: number, options?: { fromUnread?: boolean; beforeId?: number }) => {
      if (options?.fromUnread) return initial.promise;
      if (options?.beforeId) return Promise.resolve([sampleMessage({ id: 43, content: "Contexto" })]);
      return Promise.resolve([]);
    });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const rect = (top: number, height: number) => ({
        top, bottom: top + height, left: 0, right: 0, width: 0, height, x: 0, y: top, toJSON: () => ({}),
      }) as DOMRect;
      if (this.hasAttribute("data-unread-divider")) return rect(200, 30);
      if (this.getAttribute("data-slot") === "scroll-area-viewport") return rect(0, 300);
      return rect(0, 0);
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Cargando mensajes…");
    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    Object.defineProperty(viewport, "scrollHeight", { value: 1000, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 0, writable: true, configurable: true });
    const scrollTo = vi.fn();
    Object.defineProperty(viewport, "scrollTo", { value: scrollTo, configurable: true });

    await act(async () => { initial.resolve([sampleMessage({ id: 44, content: "No leído" })]); });
    await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });

    // 200 (offset del separador) - 8 de margen.
    expect(scrollTo).toHaveBeenCalledWith({ top: 192, behavior: "auto" });
    expect(scrollTo).not.toHaveBeenCalledWith({ top: 1000, behavior: "auto" });
    expect(scrollTo).not.toHaveBeenCalledWith({ top: 1000, behavior: "smooth" });
    expect(mocks.read).not.toHaveBeenCalled();
    rectSpy.mockRestore();
  });

  it("concatena páginas desde el primer no leído sin duplicados y sin más historial con contexto vacío", async () => {
    const unreadChat = { ...directChat, unread_count: 60 };
    const secondPage = [
      sampleMessage({ id: 150, content: "Mensaje 150" }),
      ...pageOf(151, 49),
    ];
    const thirdPage = pageOf(200, 3);
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { fromUnread?: boolean; afterId?: number; beforeId?: number }) => {
      if (options?.fromUnread) return pageOf(101, 50);
      if (options?.afterId === 150) return secondPage;
      if (options?.afterId === 199) return thirdPage;
      if (options?.beforeId === 101) return [];
      return [];
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });

    expect(mocks.fetchMessages).toHaveBeenNthCalledWith(1, 10, { fromUnread: true, limit: 50 });
    expect(mocks.fetchMessages).toHaveBeenNthCalledWith(2, 10, { afterId: 150, limit: 50 });
    expect(mocks.fetchMessages).toHaveBeenNthCalledWith(3, 10, { afterId: 199, limit: 50 });
    expect(mocks.fetchMessages).toHaveBeenNthCalledWith(4, 10, { beforeId: 101, limit: 1 });
    expect(document.querySelectorAll("article[id^='message-']")).toHaveLength(102);
    expect(screen.getAllByText("Mensaje 150")).toHaveLength(1);
    expect(await screen.findByText("No hay más mensajes")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cargar mensajes anteriores" })).not.toBeInTheDocument();
  });

  it("cae al flujo legado si from_unread devuelve vacío", async () => {
    const unreadChat = { ...directChat, unread_count: 2 };
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { fromUnread?: boolean }) => {
      if (options?.fromUnread) return [];
      return [sampleMessage({ id: 44, content: "Mensaje original" })];
    });
    mocks.read.mockResolvedValue({ unread_count: 0 });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Mensaje original");

    expect(mocks.fetchMessages).toHaveBeenNthCalledWith(1, 10, { fromUnread: true, limit: 50 });
    expect(mocks.fetchMessages).toHaveBeenNthCalledWith(2, 10);
    await waitFor(() => expect(mocks.read).toHaveBeenCalledWith(10));
    expect(screen.queryByRole("separator", { name: "Nuevos mensajes no leídos" })).not.toBeInTheDocument();
  });

  it("al llegar al final del scroll descarta el separador, confirma lectura y actualiza el contador", async () => {
    const unreadChat = { ...directChat, unread_count: 2 };
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { fromUnread?: boolean; beforeId?: number }) => {
      if (options?.fromUnread) return [sampleMessage({ id: 44, content: "No leído 1" }), sampleMessage({ id: 45, content: "No leído 2" })];
      if (options?.beforeId === 44) return [sampleMessage({ id: 43, content: "Contexto" })];
      return [];
    });
    mocks.read.mockResolvedValue({ unread_count: 0 });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });
    expect(mocks.read).not.toHaveBeenCalled();

    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    Object.defineProperty(viewport, "scrollHeight", { value: 1000, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 720, writable: true, configurable: true });
    fireEvent.scroll(viewport);

    await waitFor(() => expect(screen.queryByRole("separator", { name: "Nuevos mensajes no leídos" })).not.toBeInTheDocument());
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(mocks.read).toHaveBeenCalledWith(10);
    await waitFor(() => expect(screen.queryByLabelText("2 mensajes sin leer")).not.toBeInTheDocument());
    // Un scroll adicional no duplica la confirmación ni hace reaparecer el separador.
    fireEvent.scroll(viewport);
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("separator", { name: "Nuevos mensajes no leídos" })).not.toBeInTheDocument();
    expect(mocks.fetchMessages).toHaveBeenCalledTimes(2);
  });

  it("pulsar el separador de no leídos baja al final, lo elimina y confirma lectura", async () => {
    const unreadChat = { ...directChat, unread_count: 1 };
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { fromUnread?: boolean; beforeId?: number }) => {
      if (options?.fromUnread) return [sampleMessage({ id: 44, content: "No leído" })];
      if (options?.beforeId === 44) return [];
      return [];
    });
    mocks.read.mockResolvedValue({ unread_count: 0 });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const separator = await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });
    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    Object.defineProperty(viewport, "scrollHeight", { value: 1000, configurable: true });
    const scrollTo = vi.fn();
    Object.defineProperty(viewport, "scrollTo", { value: scrollTo, configurable: true });

    await user.click(within(separator).getByRole("button", { name: "Nuevos mensajes no leídos" }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 1000, behavior: "smooth" });
    await waitFor(() => expect(screen.queryByRole("separator", { name: "Nuevos mensajes no leídos" })).not.toBeInTheDocument());
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(mocks.read).toHaveBeenCalledWith(10);
  });

  it("el botón «Ir al último mensaje» con separador activo lo elimina y confirma lectura", async () => {
    const unreadChat = { ...directChat, unread_count: 1 };
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { fromUnread?: boolean; beforeId?: number }) => {
      if (options?.fromUnread) return [sampleMessage({ id: 44, content: "No leído" })];
      if (options?.beforeId === 44) return [];
      return [];
    });
    mocks.read.mockResolvedValue({ unread_count: 0 });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });
    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    Object.defineProperty(viewport, "scrollHeight", { value: 1000, configurable: true });
    const scrollTo = vi.fn();
    Object.defineProperty(viewport, "scrollTo", { value: scrollTo, configurable: true });

    const jumpButton = await screen.findByRole("button", { name: "Ir al último mensaje" });
    await user.click(jumpButton);
    expect(scrollTo).toHaveBeenCalledWith({ top: 1000, behavior: "smooth" });
    await waitFor(() => expect(screen.queryByRole("separator", { name: "Nuevos mensajes no leídos" })).not.toBeInTheDocument());
    expect(mocks.read).toHaveBeenCalledTimes(1);
  });

  it("cambiar de conversación limpia el separador de no leídos", async () => {
    const unreadChat = { ...directChat, unread_count: 1 };
    const otherChat = {
      ...directChat,
      id: 11,
      participants: [
        { id: 1, name: "Cuenta", avatar_url: null },
        { id: 9, name: "Luis", avatar_url: null },
      ],
    };
    mocks.fetchChats.mockResolvedValue([unreadChat, otherChat]);
    mocks.fetchMessages.mockImplementation(async (chatId: number, options?: { fromUnread?: boolean; beforeId?: number }) => {
      if (chatId === 10 && options?.fromUnread) return [sampleMessage({ id: 44, content: "No leído" })];
      if (chatId === 10 && options?.beforeId === 44) return [];
      if (chatId === 11) return [sampleMessage({ id: 70, conversation_id: 11, content: "Otro mensaje" })];
      return [];
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });

    await user.click(screen.getByRole("button", { name: /Luis/ }));
    await screen.findByText("Otro mensaje");
    expect(screen.queryByRole("separator", { name: "Nuevos mensajes no leídos" })).not.toBeInTheDocument();
  });

  it("un mensaje nuevo con separador de no leídos activo no confirma lectura y prevalece el separador de no leídos", async () => {
    const unreadChat = { ...directChat, unread_count: 2 };
    const { echo, handlers } = makeEchoMock();
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { fromUnread?: boolean; beforeId?: number }) => {
      if (options?.fromUnread) return [sampleMessage({ id: 44, content: "No leído 1" }), sampleMessage({ id: 45, content: "No leído 2" })];
      if (options?.beforeId === 44) return [sampleMessage({ id: 43, content: "Contexto" })];
      return [];
    });
    mocks.read.mockResolvedValue({ unread_count: 0 });
    mocks.echo.mockReturnValue(echo);
    const realSetInterval = window.setInterval;
    let readInterval: (() => void) | null = null;
    vi.spyOn(window, "setInterval").mockImplementation(
      ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
        if (timeout === 30_000 && typeof handler === "function") {
          readInterval = handler as () => void;
          return 0;
        }
        return realSetInterval(handler, timeout, ...args);
      }) as typeof window.setInterval,
    );
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });
    await waitFor(() => expect(handlers.has("user.1:.message.new")).toBe(true));

    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 10,
      unread_count: 3,
      message: sampleMessage({ id: 60, user_id: 8, content: "Mensaje entrante" }),
    }));
    expect(await screen.findByText("Mensaje entrante")).toBeInTheDocument();
    expect(screen.getByRole("separator", { name: "Nuevos mensajes no leídos" })).toBeInTheDocument();
    // Mientras el separador de no leídos siga activo no se duplica con el de
    // «Mensajes nuevos» ni con la burbuja de conteo del botón flotante.
    expect(screen.queryByRole("separator", { name: "Mensajes nuevos" })).not.toBeInTheDocument();
    expect(screen.queryByText("1 mensaje nuevo")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ir al último mensaje" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /nuevos\)/ })).not.toBeInTheDocument();

    // Ni el foco, ni el intervalo de 30 s ni el evento marcan lectura mientras
    // el separador siga activo.
    act(() => { window.dispatchEvent(new Event("focus")); });
    expect(readInterval).not.toBeNull();
    act(() => { readInterval?.(); });
    expect(mocks.read).not.toHaveBeenCalled();

    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    Object.defineProperty(viewport, "scrollHeight", { value: 1000, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 720, writable: true, configurable: true });
    fireEvent.scroll(viewport);

    await waitFor(() => expect(screen.queryByRole("separator", { name: "Nuevos mensajes no leídos" })).not.toBeInTheDocument());
    expect(screen.queryByRole("separator", { name: "Mensajes nuevos" })).not.toBeInTheDocument();
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(mocks.read).toHaveBeenCalledWith(10);
  });

  it("la reconexión durante la carga inicial de no leídos no llama al GET legado ni invalida la carga", async () => {
    const unreadChat = { ...directChat, unread_count: 2 };
    const { echo, connectionHandlers } = makeEchoMock();
    const initial = deferred<Message[]>();
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation((_chatId: number, options?: { fromUnread?: boolean; beforeId?: number }) => {
      if (options?.fromUnread) return initial.promise;
      if (options?.beforeId) return Promise.resolve([]);
      return Promise.reject(new Error("GET legado no permitido"));
    });
    mocks.read.mockResolvedValue({ unread_count: 0 });
    mocks.echo.mockReturnValue(echo);
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Cargando mensajes…");
    await waitFor(() => expect(connectionHandlers.has("connected")).toBe(true));
    act(() => { connectionHandlers.get("connected")?.(); });
    await waitFor(() => expect(mocks.fetchChats).toHaveBeenCalledTimes(2));
    // Sólo la petición from_unread en curso; ningún GET legado que marque lectura.
    expect(mocks.fetchMessages).toHaveBeenCalledTimes(1);
    expect(mocks.fetchMessages).toHaveBeenCalledWith(10, { fromUnread: true, limit: 50 });

    await act(async () => { initial.resolve([sampleMessage({ id: 44, content: "No leído" })]); });
    await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });
    expect(mocks.read).not.toHaveBeenCalled();

    // Al descartar el separador la supresión no queda atascada: confirma lectura.
    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    Object.defineProperty(viewport, "scrollHeight", { value: 1000, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 720, writable: true, configurable: true });
    fireEvent.scroll(viewport);
    await waitFor(() => expect(mocks.read).toHaveBeenCalledTimes(1));
    expect(mocks.read).toHaveBeenCalledWith(10);
  });

  it("un mensaje propio con separador activo lo elimina, baja al final y confirma lectura", async () => {
    const unreadChat = { ...directChat, unread_count: 1 };
    const { echo, handlers } = makeEchoMock();
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { fromUnread?: boolean; beforeId?: number }) => {
      if (options?.fromUnread) return [sampleMessage({ id: 44, content: "No leído" })];
      if (options?.beforeId === 44) return [];
      return [];
    });
    mocks.read.mockResolvedValue({ unread_count: 0 });
    mocks.echo.mockReturnValue(echo);
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });
    await waitFor(() => expect(handlers.has("user.1:.message.new")).toBe(true));
    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    Object.defineProperty(viewport, "scrollHeight", { value: 1000, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 0, writable: true, configurable: true });
    const scrollTo = vi.fn();
    Object.defineProperty(viewport, "scrollTo", { value: scrollTo, configurable: true });

    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 10,
      message: sampleMessage({
        id: 60,
        user_id: 1,
        user: { id: 1, name: "Cuenta" },
        content: "Mensaje propio",
      }),
    }));

    await waitFor(() => expect(document.getElementById("message-60")).toBeInTheDocument());
    expect(scrollTo).toHaveBeenCalledWith({ top: 1000, behavior: "smooth" });
    await waitFor(() => expect(screen.queryByRole("separator", { name: "Nuevos mensajes no leídos" })).not.toBeInTheDocument());
    await waitFor(() => expect(mocks.read).toHaveBeenCalledWith(10));
  });

  it("muestra las acciones del mensaje y la conexión sólo con iconos accesibles", async () => {
    const ownMessage = sampleMessage({
      id: 44,
      user_id: 1,
      user: { id: 1, name: "Cuenta" },
      content: "Mensaje propio reciente",
      created_at: new Date(Date.now() - 30_000).toISOString(),
    });
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([ownMessage]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Mensaje propio reciente");
    const labels = [
      "Reaccionar a mensaje de Cuenta",
      "Editar mensaje de Cuenta",
      "Fijar mensaje de Cuenta",
      "Responder a Cuenta",
    ];
    for (const label of labels) {
      const button = screen.getByRole("button", { name: label });
      expect(button).toHaveTextContent("");
      expect(button.querySelector("svg")).not.toBeNull();
      expect(button.className).toContain("h-7");
      expect(button.className).toContain("w-7");
    }
    const connection = screen.getByLabelText(/Tu conexión: (Conectado|Desconectado)/);
    expect(connection).toHaveTextContent("");
    expect(connection.querySelector("svg")).not.toBeNull();
    expect(screen.queryByText(/Tu conexión:/)).not.toBeInTheDocument();
  });

  it("conserva un mensaje entrante recibido durante la carga encadenada de no leídos", async () => {
    const unreadChat = { ...directChat, unread_count: 52 };
    const { echo, handlers } = makeEchoMock();
    const afterPending = deferred<Message[]>();
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation((_chatId: number, options?: { fromUnread?: boolean; afterId?: number; beforeId?: number }) => {
      if (options?.fromUnread) return Promise.resolve(pageOf(101, 50));
      if (options?.afterId === 150) return afterPending.promise;
      if (options?.beforeId === 101) return Promise.resolve([]);
      return Promise.resolve([]);
    });
    mocks.echo.mockReturnValue(echo);
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await waitFor(() => expect(mocks.fetchMessages).toHaveBeenCalledWith(10, { afterId: 150, limit: 50 }));
    await waitFor(() => expect(handlers.has("user.1:.message.new")).toBe(true));

    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 10,
      message: sampleMessage({ id: 999, user_id: 8, content: "Entrante durante carga" }),
    }));
    expect(within(document.getElementById("message-999") as HTMLElement).getByText("Entrante durante carga")).toBeInTheDocument();

    await act(async () => { afterPending.resolve(pageOf(151, 2)); });
    await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });
    expect(within(document.getElementById("message-999") as HTMLElement).getByText("Entrante durante carga")).toBeInTheDocument();
    expect(document.getElementById("message-999")).toBeInTheDocument();
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("un chat archivado con no leídos usa el flujo legado sin separador", async () => {
    const archivedChat = { ...directChat, unread_count: 3, archived_at: "2026-01-02T00:00:00Z" };
    mocks.fetchChats.mockResolvedValue([archivedChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { fromUnread?: boolean }) => {
      if (options?.fromUnread) throw new Error("No debe usar from_unread");
      return [sampleMessage({ id: 44, content: "Mensaje archivado" })];
    });
    mocks.read.mockResolvedValue({ unread_count: 0 });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Mensaje archivado");
    expect(mocks.fetchMessages).toHaveBeenCalledWith(10);
    expect(mocks.fetchMessages).not.toHaveBeenCalledWith(10, expect.objectContaining({ fromUnread: true }));
    expect(screen.queryByRole("separator", { name: "Nuevos mensajes no leídos" })).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.read).toHaveBeenCalledWith(10));
  });

  it("ignora eventos repetidos del scroll programático inicial y no descarta el separador", async () => {
    const unreadChat = { ...directChat, unread_count: 1 };
    const initial = deferred<Message[]>();
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation((_chatId: number, options?: { fromUnread?: boolean; beforeId?: number }) => {
      if (options?.fromUnread) return initial.promise;
      if (options?.beforeId) return Promise.resolve([]);
      return Promise.resolve([]);
    });
    mocks.read.mockResolvedValue({ unread_count: 0 });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const rect = (top: number, height: number) => ({
        top, bottom: top + height, left: 0, right: 0, width: 0, height, x: 0, y: top, toJSON: () => ({}),
      }) as DOMRect;
      if (this.hasAttribute("data-unread-divider")) return rect(200, 30);
      if (this.getAttribute("data-slot") === "scroll-area-viewport") return rect(0, 300);
      return rect(0, 0);
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByText("Cargando mensajes…");
    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    Object.defineProperty(viewport, "scrollHeight", { value: 1000, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 0, writable: true, configurable: true });
    const scrollTo = vi.fn();
    Object.defineProperty(viewport, "scrollTo", { value: scrollTo, configurable: true });
    await act(async () => { initial.resolve([sampleMessage({ id: 44, content: "No leído" })]); });
    await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });
    expect(scrollTo).toHaveBeenCalledWith({ top: 192, behavior: "auto" });
    rectSpy.mockRestore();

    // Varios eventos en la misma posición programática no cuentan como scroll real.
    viewport.scrollTop = 192;
    fireEvent.scroll(viewport);
    fireEvent.scroll(viewport);
    expect(screen.getByRole("separator", { name: "Nuevos mensajes no leídos" })).toBeInTheDocument();
    expect(mocks.read).not.toHaveBeenCalled();

    // Al bajar de verdad al final sí se descarta y confirma lectura.
    viewport.scrollTop = 720;
    fireEvent.scroll(viewport);
    await waitFor(() => expect(screen.queryByRole("separator", { name: "Nuevos mensajes no leídos" })).not.toBeInTheDocument());
    expect(mocks.read).toHaveBeenCalledTimes(1);
  });

  it("con contenido sin scroll posible el separador permanece hasta pulsarlo", async () => {
    const unreadChat = { ...directChat, unread_count: 1 };
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { fromUnread?: boolean; beforeId?: number }) => {
      if (options?.fromUnread) return [sampleMessage({ id: 44, content: "No leído" })];
      if (options?.beforeId === 44) return [];
      return [];
    });
    mocks.read.mockResolvedValue({ unread_count: 0 });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const separator = await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });
    const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    Object.defineProperty(viewport, "scrollHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 300, configurable: true });
    Object.defineProperty(viewport, "scrollTop", { value: 0, writable: true, configurable: true });

    // Un movimiento pequeño sin scroll real al final no descarta el separador.
    viewport.scrollTop = 5;
    fireEvent.scroll(viewport);
    expect(screen.getByRole("separator", { name: "Nuevos mensajes no leídos" })).toBeInTheDocument();
    expect(mocks.read).not.toHaveBeenCalled();

    const scrollTo = vi.fn();
    Object.defineProperty(viewport, "scrollTo", { value: scrollTo, configurable: true });
    await user.click(within(separator).getByRole("button", { name: "Nuevos mensajes no leídos" }));
    await waitFor(() => expect(screen.queryByRole("separator", { name: "Nuevos mensajes no leídos" })).not.toBeInTheDocument());
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(mocks.read).toHaveBeenCalledWith(10);
  });

  it("deduplica POST /read en vuelo entre el descarte del separador y el foco", async () => {
    const unreadChat = { ...directChat, unread_count: 1 };
    const readPending = deferred<{ unread_count: number }>();
    mocks.fetchChats.mockResolvedValue([unreadChat]);
    mocks.fetchMessages.mockImplementation(async (_chatId: number, options?: { fromUnread?: boolean; beforeId?: number }) => {
      if (options?.fromUnread) return [sampleMessage({ id: 44, content: "No leído" })];
      if (options?.beforeId === 44) return [];
      return [];
    });
    mocks.read.mockReturnValue(readPending.promise);
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const separator = await screen.findByRole("separator", { name: "Nuevos mensajes no leídos" });
    await user.click(within(separator).getByRole("button", { name: "Nuevos mensajes no leídos" }));
    expect(mocks.read).toHaveBeenCalledTimes(1);

    // Mientras el POST sigue en vuelo, foco y visibilidad no lanzan otro.
    act(() => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(mocks.read).toHaveBeenCalledTimes(1);

    await act(async () => { readPending.resolve({ unread_count: 0 }); });
    await waitFor(() => expect(screen.queryByLabelText(/mensajes sin leer/)).not.toBeInTheDocument());
  });
});
