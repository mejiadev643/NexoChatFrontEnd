import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatDashboard from "./chat-dashboard";
import StickerMessage from "./sticker-message";
import { useStore } from "@/hooks/store";
import type { Message } from "@/interfaces/MessageInterface";
import type { Sticker, StickerLibrary } from "@/services/stickers";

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
  fetchStickers: vi.fn(),
  fetchStickerImage: vi.fn(),
  createSticker: vi.fn(),
  updateSticker: vi.fn(),
  deleteSticker: vi.fn(),
  copySticker: vi.fn(),
  createStickerCollection: vi.fn(),
  deleteStickerCollection: vi.fn(),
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
  safeMessage: (message: Message) => message,
  addMessageReaction: mocks.addReaction,
  removeMessageReaction: mocks.removeReaction,
  pinMessage: mocks.pinMessage,
  unpinMessage: mocks.unpinMessage,
  deleteConversation: mocks.deleteConversation,
  editMessage: vi.fn(),
  viewOnceMessage: vi.fn(),
  downloadViewOnceAttachment: vi.fn(),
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

vi.mock("@/services/stickers", () => ({
  fetchStickers: mocks.fetchStickers,
  fetchStickerImage: mocks.fetchStickerImage,
  createSticker: mocks.createSticker,
  updateSticker: mocks.updateSticker,
  deleteSticker: mocks.deleteSticker,
  copySticker: mocks.copySticker,
  createStickerCollection: mocks.createStickerCollection,
  deleteStickerCollection: mocks.deleteStickerCollection,
}));

vi.mock("@/hooks/useEcho", () => ({ useEcho: () => mocks.echo() }));
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }),
}));
vi.mock("@/lib/notification-sound", () => ({
  playNotificationSound: mocks.playSound,
  playMentionSound: mocks.playMentionSound,
  unlockAudio: mocks.unlockAudio,
  isNotificationSoundEnabled: mocks.soundEnabled,
  setNotificationSoundEnabled: mocks.setSoundEnabled,
}));
vi.mock("./profile-view", () => ({
  default: () => <div>Perfil de prueba</div>,
}));

const directChat = {
  id: 10, name: null, is_group: false, avatar_url: null, created_by: 1,
  created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", unread_count: 0,
  pivot: { user_id: 1, conversation_id: 10, last_read_at: null },
  participants: [{ id: 1, name: "Cuenta", avatar_url: null }, { id: 8, name: "Ana Prueba", avatar_url: null }],
  latest_message: null,
};

const archivedGroup = {
  ...directChat,
  id: 30,
  name: "Equipo archivado",
  is_group: true,
  archived_at: "2026-01-02T00:00:00Z",
  participants: [
    { id: 1, name: "Cuenta", avatar_url: null },
    { id: 8, name: "Ana Prueba", avatar_url: null },
  ],
};

const favoriteSticker: Sticker = {
  id: 101,
  image_url: "/api/stickers/101/image",
  is_favorite: true,
  collection_id: null,
};

const collectionSticker: Sticker = {
  id: 102,
  image_url: "/api/stickers/102/image",
  is_favorite: false,
  collection_id: 5,
};

const initialLibrary: StickerLibrary = {
  favorites: [favoriteSticker],
  collections: [{
    id: 5,
    name: "Reacciones",
    stickers: [collectionSticker],
  }],
};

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

function stickerMessage(overrides: Partial<Message> = {}): Message {
  return sampleMessage({
    id: 70,
    content: "",
    type: "sticker",
    sticker: { id: 201, image_url: "/api/stickers/201/image" },
    ...overrides,
  });
}

function makeEchoMock() {
  const handlers = new Map<string, (event: any) => void>();
  const connection = {
    state: "connected",
    bind: vi.fn(),
    unbind: vi.fn(),
  };
  const echo = {
    connector: { pusher: { connection } },
    private: (name: string) => ({
      listen: (event: string, handler: (payload: any) => void) => { handlers.set(`${name}:${event}`, handler); },
      subscribed: () => undefined,
      stopListening: () => undefined,
    }),
    join: vi.fn(() => ({
      here: () => undefined,
      joining: () => undefined,
      leaving: () => undefined,
      stopListening: () => undefined,
    })),
    leave: vi.fn(),
  };
  return { echo, handlers };
}

let createObjectCounter = 0;
let canvasDrawImage: ReturnType<typeof vi.fn>;
let canvasClearRect: ReturnType<typeof vi.fn>;

beforeEach(() => {
  useStore.getState().setUser({ id: 1, name: "Cuenta", email: "cuenta@example.test", avatar_url: null, phone: null, email_verified_at: null });
  mocks.fetchChats.mockReset().mockResolvedValue([directChat]);
  mocks.fetchMessages.mockReset().mockResolvedValue([]);
  mocks.searchUsers.mockReset().mockResolvedValue([]);
  mocks.createChat.mockReset();
  mocks.sendMessage.mockReset().mockResolvedValue({ id: 1 });
  mocks.upload.mockReset();
  mocks.read.mockReset().mockResolvedValue({ unread_count: 0 });
  mocks.download.mockReset().mockResolvedValue(new Blob(["archivo"], { type: "image/png" }));
  mocks.fetchPreviewImage.mockReset().mockResolvedValue(new Blob(["preview"], { type: "image/png" }));
  mocks.addReaction.mockReset();
  mocks.removeReaction.mockReset();
  mocks.pinMessage.mockReset();
  mocks.unpinMessage.mockReset();
  mocks.deleteConversation.mockReset().mockResolvedValue(undefined);
  mocks.fetchUserAvatar.mockReset().mockResolvedValue(new Blob(["avatar"], { type: "image/png" }));
  mocks.fetchConversationAvatar.mockReset().mockResolvedValue(new Blob(["avatar"], { type: "image/png" }));
  mocks.profile.mockReset().mockResolvedValue(undefined);
  mocks.acceptTransfer.mockReset().mockResolvedValue(undefined);
  mocks.declineTransfer.mockReset().mockResolvedValue(undefined);
  mocks.playSound.mockReset();
  mocks.unlockAudio.mockReset();
  mocks.soundEnabled.mockReset().mockReturnValue(true);
  mocks.setSoundEnabled.mockReset();
  mocks.echo.mockReset().mockReturnValue(null);

  mocks.fetchStickers.mockReset().mockResolvedValue(initialLibrary);
  mocks.fetchStickerImage.mockReset().mockResolvedValue(new Blob(["sticker"], { type: "image/png" }));
  mocks.createSticker.mockReset();
  mocks.updateSticker.mockReset();
  mocks.deleteSticker.mockReset().mockResolvedValue(undefined);
  mocks.copySticker.mockReset();
  mocks.createStickerCollection.mockReset();
  mocks.deleteStickerCollection.mockReset().mockResolvedValue(undefined);

  createObjectCounter = 0;
  Object.defineProperty(URL, "createObjectURL", {
    value: vi.fn(() => `blob:sticker-${++createObjectCounter}`),
    configurable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
  Object.defineProperty(window, "PointerEvent", { value: MouseEvent, configurable: true, writable: true });

  canvasClearRect = vi.fn();
  canvasDrawImage = vi.fn();
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    value: vi.fn(() => ({ clearRect: canvasClearRect, drawImage: canvasDrawImage })),
    configurable: true,
  });
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", {
    value: vi.fn((callback: BlobCallback, type?: string) => {
      callback(new Blob(["sticker"], { type: type ?? "image/png" }));
    }),
    configurable: true,
  });

  vi.spyOn(document, "hasFocus").mockReturnValue(false);
});

afterEach(() => {
  vi.restoreAllMocks();
  delete (window as unknown as { PointerEvent?: unknown }).PointerEvent;
});

async function openDirectChat(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
  await screen.findByLabelText("Escribe un mensaje");
}

describe("panel de stickers", () => {
  it("muestra pestañas Favoritos y colecciones, cambia de pestaña y envía el sticker elegido", async () => {
    mocks.fetchMessages.mockResolvedValue([]);
    mocks.sendMessage.mockResolvedValue(stickerMessage({
      id: 90,
      conversation_id: 10,
      user_id: 1,
      user: { id: 1, name: "Cuenta" },
      sticker: { id: 101, image_url: "/api/stickers/101/image" },
    }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await openDirectChat(user);
    const trigger = screen.getByRole("button", { name: "Stickers" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await user.click(trigger);

    const panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(mocks.fetchStickers).toHaveBeenCalledTimes(1));

    expect(within(panel).getByRole("tab", { name: "Favoritos" })).toBeInTheDocument();
    expect(within(panel).getByRole("tab", { name: "Reacciones" })).toBeInTheDocument();
    const favoriteButton = await within(panel).findByRole("button", { name: "Enviar sticker 101" });
    expect(favoriteButton).toHaveClass("aspect-square");
    const favoriteImage = await within(panel).findByRole("img", { name: "Sticker 101" });
    expect(favoriteImage).toHaveClass("object-contain");
    expect(within(panel).queryByRole("button", { name: "Enviar sticker 102" })).not.toBeInTheDocument();

    await user.click(within(panel).getByRole("tab", { name: "Reacciones" }));
    expect(await within(panel).findByRole("button", { name: "Enviar sticker 102" })).toBeInTheDocument();

    await user.click(within(panel).getByRole("tab", { name: "Favoritos" }));
    await user.click(await within(panel).findByRole("button", { name: "Enviar sticker 101" }));

    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledWith(10, { sticker_id: 101 }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Panel de stickers" })).not.toBeInTheDocument());

    const stickerButton = await screen.findByRole("button", { name: "Abrir sticker de Cuenta" });
    expect(within(stickerButton).getByRole("img", { name: "Sticker de Cuenta" })).toBeInTheDocument();
    await waitFor(() => expect(mocks.fetchStickerImage).toHaveBeenCalledWith(101));

    // Sin burbuja de color: el contenedor del mensaje sticker no usa bg-primary.
    const article = screen.getByRole("article");
    expect(article.firstElementChild?.className).not.toContain("bg-primary");
  });

  it("no permite combinar el envío de sticker con texto ni con un adjunto", async () => {
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);
    await openDirectChat(user);

    await user.type(screen.getByLabelText("Escribe un mensaje"), "texto pendiente");
    await user.click(screen.getByRole("button", { name: "Stickers" }));
    let panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    await within(panel).findByRole("button", { name: "Enviar sticker 101" });
    await user.click(within(panel).getByRole("button", { name: "Enviar sticker 101" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Para enviar un sticker, borra el texto y quita el archivo adjunto.");
    expect(mocks.sendMessage).not.toHaveBeenCalled();

    // Al pulsar el composer el panel se cierra; se limpia y se adjunta antes de reabrirlo.
    await user.clear(screen.getByLabelText("Escribe un mensaje"));
    await user.upload(screen.getByLabelText("Adjuntar archivo"), new File(["img"], "foto.png", { type: "image/png" }));
    await screen.findByRole("img", { name: "Vista previa de foto.png" });
    if (screen.queryByRole("dialog", { name: "Panel de stickers" })) {
      await user.keyboard("{Escape}");
    }
    await user.click(screen.getByRole("button", { name: "Stickers" }));
    panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    await within(panel).findByRole("button", { name: "Enviar sticker 101" });
    await user.click(within(panel).getByRole("button", { name: "Enviar sticker 101" }));
    expect(mocks.sendMessage).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Para enviar un sticker, borra el texto y quita el archivo adjunto.");
  });

  it("muestra carga/error con reintento y cierra con Escape o clic fuera devolviendo el foco", async () => {
    mocks.fetchStickers
      .mockRejectedValueOnce({ response: { status: 500 } })
      .mockResolvedValueOnce({ favorites: [], collections: [] });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);
    await openDirectChat(user);

    const trigger = screen.getByRole("button", { name: "Stickers" });
    await user.click(trigger);
    const panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    expect(await within(panel).findByRole("alert")).toHaveTextContent("No se pudieron cargar los stickers. Inténtalo de nuevo.");
    expect(within(panel).getByRole("button", { name: "Cerrar panel de stickers" })).toHaveFocus();

    await user.click(within(panel).getByRole("button", { name: "Reintentar" }));
    expect(await within(panel).findByText(/Aún no tienes stickers favoritos/)).toBeInTheDocument();
    expect(within(panel).getByRole("tab", { name: "Favoritos" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Panel de stickers" })).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    expect(screen.getByLabelText("Escribe un mensaje")).toBeInTheDocument();

    await user.click(trigger);
    await screen.findByRole("dialog", { name: "Panel de stickers" });
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Panel de stickers" })).not.toBeInTheDocument());
  });

  it("crea una colección desde el panel, informa duplicados y muestra la nueva pestaña", async () => {
    mocks.fetchStickers
      .mockResolvedValueOnce(initialLibrary)
      .mockResolvedValue({
        ...initialLibrary,
        collections: [...initialLibrary.collections, { id: 9, name: "Nueva", stickers: [] }],
      });
    mocks.createStickerCollection
      .mockRejectedValueOnce({ response: { status: 422 } })
      .mockResolvedValueOnce({ id: 9, name: "Nueva" });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);
    await openDirectChat(user);

    await user.click(screen.getByRole("button", { name: "Stickers" }));
    const panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    await within(panel).findByRole("button", { name: "Enviar sticker 101" });

    await user.click(within(panel).getByRole("button", { name: "Nueva colección" }));
    const input = within(panel).getByLabelText("Nombre de la colección");
    await user.type(input, "Nueva");
    await user.click(within(panel).getByRole("button", { name: "Guardar colección" }));
    expect(await within(panel).findByRole("alert")).toHaveTextContent("Ya tienes una colección con ese nombre.");
    expect(mocks.createStickerCollection).toHaveBeenCalledWith("Nueva");

    await user.click(within(panel).getByRole("button", { name: "Guardar colección" }));
    expect(await within(panel).findByRole("tab", { name: "Nueva" })).toBeInTheDocument();
    expect(await within(panel).findByText("Esta colección aún no tiene stickers.")).toBeInTheDocument();
  });
});

describe("crear sticker con recorte cuadrado", () => {
  it("valida tipo y tamaño, recorta 1:1 con arrastre y zoom, y guarda en favoritos", async () => {
    mocks.createSticker.mockResolvedValue({
      id: 300,
      image_url: "/api/stickers/300/image",
      is_favorite: true,
      collection_id: null,
    });
    const user = userEvent.setup();
    const { container } = render(<ChatDashboard onLogout={vi.fn()} />);
    await openDirectChat(user);

    await user.click(screen.getByRole("button", { name: "Stickers" }));
    const panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    await within(panel).findByRole("button", { name: "Enviar sticker 101" });
    await user.click(within(panel).getByRole("button", { name: "Crear sticker" }));

    const dialog = await screen.findByRole("dialog", { name: "Crear sticker" });
    expect(screen.getByRole("button", { name: "Cerrar creación de sticker" })).toHaveFocus();
    const input = within(dialog).getByLabelText("Imagen para crear sticker");

    fireEvent.change(input, { target: { files: [new File(["vector"], "vector.svg", { type: "image/svg+xml" })] } });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Elige una imagen JPEG, PNG, WebP o GIF.");

    const huge = new File(["big"], "grande.png", { type: "image/png" });
    Object.defineProperty(huge, "size", { value: 2.5 * 1024 * 1024 + 1 });
    fireEvent.change(input, { target: { files: [huge] } });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("La imagen no puede superar 2.5 MiB.");
    expect(dialog.querySelector('img[data-sticker-source]')).toBeNull();

    const valid = new File(["img"], "foto.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [valid] } });
    const source = dialog.querySelector<HTMLImageElement>('img[data-sticker-source]')!;
    expect(source).not.toBeNull();
    Object.defineProperty(source, "naturalWidth", { value: 400, configurable: true });
    Object.defineProperty(source, "naturalHeight", { value: 300, configurable: true });
    fireEvent.load(source);

    const canvas = await within(dialog).findByLabelText("Vista previa del recorte");
    expect(canvas.tagName).toBe("CANVAS");
    expect(canvas).toHaveAttribute("width", "512");
    expect(canvas).toHaveAttribute("height", "512");
    await waitFor(() => expect(canvasDrawImage).toHaveBeenCalled());
    const firstDraw = canvasDrawImage.mock.calls[0];

    // Arrastre horizontal: mueve el recorte y vuelve a dibujar.
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 120, clientY: 100 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 120, clientY: 100 });
    await waitFor(() => expect(canvasDrawImage.mock.calls.length).toBeGreaterThan(1));
    const afterDrag = canvasDrawImage.mock.calls[canvasDrawImage.mock.calls.length - 1];
    expect(afterDrag[1]).not.toBe(firstDraw[1]);

    // Flechas también mueven el encuadre (accesibilidad por teclado).
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "ArrowLeft" });
    const zoom = within(dialog).getByLabelText("Zoom");
    fireEvent.change(zoom, { target: { value: "2" } });
    expect(zoom).toHaveValue("2");

    await user.click(within(dialog).getByRole("button", { name: "Guardar sticker" }));

    await waitFor(() => expect(mocks.createSticker).toHaveBeenCalledTimes(1));
    const [blob, options] = mocks.createSticker.mock.calls[0] as [Blob, { collectionId: number | null; isFavorite: boolean }];
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("image/png");
    expect(options).toEqual({ collectionId: null, isFavorite: true });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Crear sticker" })).not.toBeInTheDocument());
    expect(await screen.findByText("Sticker creado y guardado.")).toBeInTheDocument();
    expect(mocks.fetchStickers.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("permite elegir 9:16, recorta en 360×640 y exporta con esa proporción", async () => {
    mocks.createSticker.mockResolvedValue({
      id: 304,
      image_url: "/api/stickers/304/image",
      is_favorite: true,
      collection_id: null,
      width: 360,
      height: 640,
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);
    await openDirectChat(user);

    await user.click(screen.getByRole("button", { name: "Stickers" }));
    const panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    await within(panel).findByRole("button", { name: "Enviar sticker 101" });
    await user.click(within(panel).getByRole("button", { name: "Crear sticker" }));
    const dialog = await screen.findByRole("dialog", { name: "Crear sticker" });

    const input = within(dialog).getByLabelText("Imagen para crear sticker");
    fireEvent.change(input, { target: { files: [new File(["img"], "foto.png", { type: "image/png" })] } });
    const source = dialog.querySelector<HTMLImageElement>('img[data-sticker-source]')!;
    Object.defineProperty(source, "naturalWidth", { value: 400, configurable: true });
    Object.defineProperty(source, "naturalHeight", { value: 300, configurable: true });
    fireEvent.load(source);

    const aspectGroup = await within(dialog).findByRole("group", { name: "Proporción" });
    const square = within(aspectGroup).getByLabelText("4:4");
    const vertical = within(aspectGroup).getByLabelText("9:16");
    expect(square).toBeChecked();
    expect(vertical).not.toBeChecked();

    const canvas = within(dialog).getByLabelText("Vista previa del recorte");
    expect(canvas).toHaveAttribute("width", "512");
    expect(canvas).toHaveAttribute("height", "512");
    expect(canvas.className).toContain("aspect-square");

    await user.click(vertical);
    expect(vertical).toBeChecked();
    await waitFor(() => expect(canvas).toHaveAttribute("width", "360"));
    expect(canvas).toHaveAttribute("height", "640");
    expect(canvas.className).toContain("aspect-[9/16]");
    await waitFor(() => expect(canvasClearRect).toHaveBeenLastCalledWith(0, 0, 360, 640));

    await user.click(within(dialog).getByRole("button", { name: "Guardar sticker" }));
    await waitFor(() => expect(mocks.createSticker).toHaveBeenCalledTimes(1));
    const [blob, options] = mocks.createSticker.mock.calls[0] as [Blob, { collectionId: number | null; isFavorite: boolean }];
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("image/png");
    expect(options).toEqual({ collectionId: null, isFavorite: true });
  });

  it("ofrece las proporciones 4:4, 9:16 y 16:9 y recorta 16:9 en 640×360", async () => {
    mocks.createSticker.mockResolvedValue({
      id: 305,
      image_url: "/api/stickers/305/image",
      is_favorite: true,
      collection_id: null,
      width: 640,
      height: 360,
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);
    await openDirectChat(user);

    await user.click(screen.getByRole("button", { name: "Stickers" }));
    const panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    await within(panel).findByRole("button", { name: "Enviar sticker 101" });
    await user.click(within(panel).getByRole("button", { name: "Crear sticker" }));
    const dialog = await screen.findByRole("dialog", { name: "Crear sticker" });

    const input = within(dialog).getByLabelText("Imagen para crear sticker");
    fireEvent.change(input, { target: { files: [new File(["img"], "foto.png", { type: "image/png" })] } });
    const source = dialog.querySelector<HTMLImageElement>('img[data-sticker-source]')!;
    Object.defineProperty(source, "naturalWidth", { value: 640, configurable: true });
    Object.defineProperty(source, "naturalHeight", { value: 360, configurable: true });
    fireEvent.load(source);

    const aspectGroup = await within(dialog).findByRole("group", { name: "Proporción" });
    const square = within(aspectGroup).getByLabelText("4:4");
    const vertical = within(aspectGroup).getByLabelText("9:16");
    const horizontal = within(aspectGroup).getByLabelText("16:9");
    expect(square).toBeChecked();
    expect(vertical).not.toBeChecked();
    expect(horizontal).not.toBeChecked();
    expect(within(aspectGroup).getByText("640 × 360 px")).toBeInTheDocument();

    const canvas = within(dialog).getByLabelText("Vista previa del recorte");
    await user.click(horizontal);
    expect(horizontal).toBeChecked();
    await waitFor(() => expect(canvas).toHaveAttribute("width", "640"));
    expect(canvas).toHaveAttribute("height", "360");
    expect(canvas.className).toContain("aspect-video");
    expect(canvas.className).toContain("w-64");
    await waitFor(() => expect(canvasClearRect).toHaveBeenLastCalledWith(0, 0, 640, 360));

    await user.click(within(dialog).getByRole("button", { name: "Guardar sticker" }));
    await waitFor(() => expect(mocks.createSticker).toHaveBeenCalledTimes(1));
    const [blob, options] = mocks.createSticker.mock.calls[0] as [Blob, { collectionId: number | null; isFavorite: boolean }];
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("image/png");
    expect(options).toEqual({ collectionId: null, isFavorite: true });
  });

  it("guarda en una colección existente o nueva y permite cerrar con Escape", async () => {
    mocks.createSticker.mockResolvedValue({
      id: 301,
      image_url: "/api/stickers/301/image",
      is_favorite: false,
      collection_id: 5,
    });
    mocks.createStickerCollection.mockResolvedValue({ id: 12, name: "Nueva" });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);
    await openDirectChat(user);

    await user.click(screen.getByRole("button", { name: "Stickers" }));
    const panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    await within(panel).findByRole("button", { name: "Enviar sticker 101" });
    await user.click(within(panel).getByRole("button", { name: "Crear sticker" }));
    let dialog = await screen.findByRole("dialog", { name: "Crear sticker" });

    // Escape cierra sólo el modal de creación y conserva el panel.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Crear sticker" })).not.toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "Panel de stickers" })).toBeInTheDocument();

    await user.click(within(panel).getByRole("button", { name: "Crear sticker" }));
    dialog = await screen.findByRole("dialog", { name: "Crear sticker" });
    const input = within(dialog).getByLabelText("Imagen para crear sticker");
    fireEvent.change(input, { target: { files: [new File(["img"], "foto.png", { type: "image/png" })] } });
    const source = dialog.querySelector<HTMLImageElement>('img[data-sticker-source]')!;
    Object.defineProperty(source, "naturalWidth", { value: 300, configurable: true });
    Object.defineProperty(source, "naturalHeight", { value: 500, configurable: true });
    fireEvent.load(source);

    await within(dialog).findByLabelText("Vista previa del recorte");
    await user.click(within(dialog).getByLabelText("Reacciones"));
    await user.click(within(dialog).getByRole("button", { name: "Guardar sticker" }));
    await waitFor(() => expect(mocks.createSticker).toHaveBeenCalledWith(expect.any(Blob), { collectionId: 5, isFavorite: false }));

    // Segunda creación en colección nueva.
    await user.click(within(panel).getByRole("button", { name: "Crear sticker" }));
    dialog = await screen.findByRole("dialog", { name: "Crear sticker" });
    fireEvent.change(within(dialog).getByLabelText("Imagen para crear sticker"), {
      target: { files: [new File(["img2"], "foto2.png", { type: "image/png" })] },
    });
    const source2 = dialog.querySelector<HTMLImageElement>('img[data-sticker-source]')!;
    Object.defineProperty(source2, "naturalWidth", { value: 320, configurable: true });
    Object.defineProperty(source2, "naturalHeight", { value: 240, configurable: true });
    fireEvent.load(source2);
    await within(dialog).findByLabelText("Vista previa del recorte");
    await user.click(within(dialog).getByLabelText("Nueva colección"));
    await user.type(within(dialog).getByLabelText("Nombre de la nueva colección"), "Nueva");
    await user.click(within(dialog).getByRole("button", { name: "Guardar sticker" }));
    await waitFor(() => expect(mocks.createStickerCollection).toHaveBeenCalledWith("Nueva"));
    await waitFor(() => expect(mocks.createSticker).toHaveBeenLastCalledWith(expect.any(Blob), { collectionId: 12, isFavorite: false }));
  });

  it("sube un GIF animado sin recorte y permite guardarlo en favoritos", async () => {
    mocks.createSticker.mockResolvedValue({
      id: 302,
      image_url: "/api/stickers/302/image",
      is_favorite: true,
      collection_id: null,
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);
    await openDirectChat(user);

    await user.click(screen.getByRole("button", { name: "Stickers" }));
    const panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    await within(panel).findByRole("button", { name: "Enviar sticker 101" });
    await user.click(within(panel).getByRole("button", { name: "Crear sticker" }));
    const dialog = await screen.findByRole("dialog", { name: "Crear sticker" });
    const input = within(dialog).getByLabelText("Imagen para crear sticker");
    expect(input).toHaveAttribute("accept", ".jpg,.jpeg,.png,.webp,.gif");

    const gif = new File(["gif"], "animado.gif", { type: "image/gif" });
    fireEvent.change(input, { target: { files: [gif] } });
    const source = dialog.querySelector<HTMLImageElement>('img[data-sticker-source]')!;
    Object.defineProperty(source, "naturalWidth", { value: 400, configurable: true });
    Object.defineProperty(source, "naturalHeight", { value: 400, configurable: true });
    fireEvent.load(source);

    expect(await within(dialog).findByText("Los stickers animados se guardan sin recorte")).toBeInTheDocument();
    expect(await within(dialog).findByText("Proporción detectada: 4:4")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Vista previa del recorte")).not.toBeInTheDocument();
    const preview = within(dialog).getByRole("img", { name: "Vista previa del sticker animado" });
    expect(preview).toHaveAttribute("src", expect.stringContaining("blob:"));

    await user.click(within(dialog).getByRole("button", { name: "Guardar sticker" }));
    await waitFor(() => expect(mocks.createSticker).toHaveBeenCalledTimes(1));
    expect(mocks.createSticker.mock.calls[0][0]).toBe(gif);
    expect(mocks.createSticker.mock.calls[0][1]).toEqual({ collectionId: null, isFavorite: true });
  });

  it("rechaza un sticker animado con proporción fuera de 4:4, 9:16 o 16:9", async () => {
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);
    await openDirectChat(user);

    await user.click(screen.getByRole("button", { name: "Stickers" }));
    const panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    await within(panel).findByRole("button", { name: "Enviar sticker 101" });
    await user.click(within(panel).getByRole("button", { name: "Crear sticker" }));
    const dialog = await screen.findByRole("dialog", { name: "Crear sticker" });
    const input = within(dialog).getByLabelText("Imagen para crear sticker");

    const gif = new File(["gif"], "apaisado.gif", { type: "image/gif" });
    fireEvent.change(input, { target: { files: [gif] } });
    const source = dialog.querySelector<HTMLImageElement>('img[data-sticker-source]')!;
    Object.defineProperty(source, "naturalWidth", { value: 400, configurable: true });
    Object.defineProperty(source, "naturalHeight", { value: 300, configurable: true });
    fireEvent.load(source);

    expect(await within(dialog).findByText(/La proporción de la imagen \(4:3\) no es válida\. Usa una imagen 4:4, 9:16 o 16:9\./)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Guardar sticker" })).toBeDisabled();
    expect(within(dialog).queryByLabelText("Vista previa del recorte")).not.toBeInTheDocument();
    expect(mocks.createSticker).not.toHaveBeenCalled();
  });

  it("acepta un sticker animado 16:9 sin recorte", async () => {
    mocks.createSticker.mockResolvedValue({
      id: 306,
      image_url: "/api/stickers/306/image",
      is_favorite: true,
      collection_id: null,
      width: 640,
      height: 360,
    });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);
    await openDirectChat(user);

    await user.click(screen.getByRole("button", { name: "Stickers" }));
    const panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    await within(panel).findByRole("button", { name: "Enviar sticker 101" });
    await user.click(within(panel).getByRole("button", { name: "Crear sticker" }));
    const dialog = await screen.findByRole("dialog", { name: "Crear sticker" });
    const input = within(dialog).getByLabelText("Imagen para crear sticker");

    const gif = new File(["gif"], "horizontal.gif", { type: "image/gif" });
    fireEvent.change(input, { target: { files: [gif] } });
    const source = dialog.querySelector<HTMLImageElement>('img[data-sticker-source]')!;
    Object.defineProperty(source, "naturalWidth", { value: 640, configurable: true });
    Object.defineProperty(source, "naturalHeight", { value: 360, configurable: true });
    fireEvent.load(source);

    expect(await within(dialog).findByText("Proporción detectada: 16:9")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Vista previa del recorte")).not.toBeInTheDocument();
    const preview = within(dialog).getByRole("img", { name: "Vista previa del sticker animado" });
    expect(preview).toHaveClass("aspect-video", "w-64", "object-contain");
    await user.click(within(dialog).getByRole("button", { name: "Guardar sticker" }));

    await waitFor(() => expect(mocks.createSticker).toHaveBeenCalledTimes(1));
    expect(mocks.createSticker.mock.calls[0][0]).toBe(gif);
    expect(mocks.createSticker.mock.calls[0][1]).toEqual({ collectionId: null, isFavorite: true });
  });

  it("sube un WebP animado sin recorte a una colección existente", async () => {
    mocks.createSticker.mockResolvedValue({
      id: 303,
      image_url: "/api/stickers/303/image",
      is_favorite: false,
      collection_id: 5,
    });
    const bytes = new Uint8Array(30);
    bytes.set([0x52, 0x49, 0x46, 0x46], 0);
    bytes.set([0x57, 0x45, 0x42, 0x50], 8);
    bytes.set([0x56, 0x50, 0x38, 0x58], 12);
    bytes[20] = 0x02;
    const webp = new File([bytes.buffer as ArrayBuffer], "animado.webp", { type: "image/webp" });

    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);
    await openDirectChat(user);

    await user.click(screen.getByRole("button", { name: "Stickers" }));
    const panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    await within(panel).findByRole("button", { name: "Enviar sticker 101" });
    await user.click(within(panel).getByRole("button", { name: "Crear sticker" }));
    const dialog = await screen.findByRole("dialog", { name: "Crear sticker" });
    const input = within(dialog).getByLabelText("Imagen para crear sticker");

    fireEvent.change(input, { target: { files: [webp] } });
    const source = dialog.querySelector<HTMLImageElement>('img[data-sticker-source]')!;
    Object.defineProperty(source, "naturalWidth", { value: 360, configurable: true });
    Object.defineProperty(source, "naturalHeight", { value: 640, configurable: true });
    fireEvent.load(source);

    expect(await within(dialog).findByText("Los stickers animados se guardan sin recorte")).toBeInTheDocument();
    expect(await within(dialog).findByText("Proporción detectada: 9:16")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Vista previa del recorte")).not.toBeInTheDocument();
    const preview = within(dialog).getByRole("img", { name: "Vista previa del sticker animado" });
    expect(preview).toHaveClass("h-80", "w-auto", "object-contain");
    await user.click(within(dialog).getByLabelText("Reacciones"));
    await user.click(within(dialog).getByRole("button", { name: "Guardar sticker" }));

    await waitFor(() => expect(mocks.createSticker).toHaveBeenCalledTimes(1));
    expect(mocks.createSticker.mock.calls[0][0]).toBe(webp);
    expect(mocks.createSticker.mock.calls[0][1]).toEqual({ collectionId: 5, isFavorite: false });
  });
});

describe("render de stickers 4:4, 9:16 y 16:9", () => {
  it("muestra 9:16 vertical, 16:9 horizontal y 4:4 cuadrado en el mensaje y el visor sin deformar", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      stickerMessage({
        id: 75,
        user_id: 1,
        user: { id: 1, name: "Cuenta" },
        sticker: { id: 301, image_url: "/api/stickers/301/image", width: 360, height: 640 },
      }),
      stickerMessage({
        id: 76,
        user_id: 1,
        user: { id: 1, name: "Cuenta" },
        sticker: { id: 302, image_url: "/api/stickers/302/image", width: 512, height: 512 },
      }),
      stickerMessage({
        id: 77,
        user_id: 1,
        user: { id: 1, name: "Cuenta" },
        sticker: { id: 303, image_url: "/api/stickers/303/image", width: 640, height: 360 },
      }),
    ]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await screen.findByLabelText("Escribe un mensaje");

    const images = await screen.findAllByRole("img", { name: "Sticker de Cuenta" });
    expect(images).toHaveLength(3);
    expect(images[0]).toHaveClass("h-64", "w-auto", "object-contain");
    expect(images[1]).toHaveClass("h-40", "w-40", "object-contain");
    expect(images[2]).toHaveClass("h-36", "w-64", "object-contain");

    const openButtons = screen.getAllByRole("button", { name: "Abrir sticker de Cuenta" });
    await user.click(openButtons[0]);
    let viewer = await screen.findByRole("dialog", { name: "Visor de sticker de Cuenta" });
    let amplified = within(viewer).getByRole("img", { name: "Sticker ampliado de Cuenta" });
    expect(amplified.className).toContain("max-h-[80dvh]");
    expect(amplified.className).toContain("h-auto");
    expect(amplified.className).toContain("object-contain");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Visor de sticker de Cuenta" })).not.toBeInTheDocument());
    await user.click(screen.getAllByRole("button", { name: "Abrir sticker de Cuenta" })[1]);
    viewer = await screen.findByRole("dialog", { name: "Visor de sticker de Cuenta" });
    amplified = within(viewer).getByRole("img", { name: "Sticker ampliado de Cuenta" });
    expect(amplified.className).toContain("max-h-[80dvh]");
    expect(amplified.className).toContain("h-64");
    expect(amplified.className).toContain("w-64");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Visor de sticker de Cuenta" })).not.toBeInTheDocument());
    await user.click(screen.getAllByRole("button", { name: "Abrir sticker de Cuenta" })[2]);
    viewer = await screen.findByRole("dialog", { name: "Visor de sticker de Cuenta" });
    amplified = within(viewer).getByRole("img", { name: "Sticker ampliado de Cuenta" });
    expect(amplified.className).toContain("w-80");
    expect(amplified.className).toContain("max-w-[90vw]");
    expect(amplified.className).toContain("h-auto");
    expect(amplified.className).toContain("object-contain");
  });

  it("usa un esqueleto de carga acorde a la proporción", () => {
    mocks.fetchStickerImage.mockReturnValue(new Promise(() => {}));
    const props = {
      own: false,
      authorName: "Ana Prueba",
      archived: false,
      library: null,
      libraryLoading: false,
      libraryError: null,
      onLibraryChanged: vi.fn(),
      onSessionExpired: vi.fn(),
    };
    const first = render(
      <StickerMessage
        sticker={{ id: 401, image_url: "/api/stickers/401/image", width: 360, height: 640 }}
        {...props}
      />,
    );
    expect(screen.getByRole("status")).toHaveClass("h-64", "w-36");
    first.unmount();

    const second = render(
      <StickerMessage
        sticker={{ id: 403, image_url: "/api/stickers/403/image", width: 640, height: 360 }}
        {...props}
      />,
    );
    expect(screen.getByRole("status")).toHaveClass("h-36", "w-64");
    second.unmount();

    render(
      <StickerMessage
        sticker={{ id: 402, image_url: "/api/stickers/402/image", width: null, height: null }}
        {...props}
      />,
    );
    expect(screen.getByRole("status")).toHaveClass("h-40", "w-40");
  });
});

describe("visor de sticker", () => {
  it("propio: quita favorito, mueve a colección existente y crea una nueva; accesible con Escape y foco", async () => {
    let favorite = true;
    let collectionId: number | null = null;
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      stickerMessage({
        id: 70,
        user_id: 1,
        user: { id: 1, name: "Cuenta" },
        conversation_id: 10,
        sticker: { id: 101, image_url: "/api/stickers/101/image" },
      }),
    ]);
    mocks.fetchStickers.mockImplementation(async () => ({
      favorites: favorite ? [{ ...favoriteSticker, collection_id: collectionId }] : [],
      collections: [
        ...initialLibrary.collections,
        ...(collectionId === 12 ? [{ id: 12, name: "Otra", stickers: [] }] : []),
      ],
    }));
    mocks.updateSticker.mockImplementation(async (id: number, changes: { is_favorite?: boolean; collection_id?: number | null }) => {
      if (changes.is_favorite !== undefined) favorite = changes.is_favorite;
      if (changes.collection_id !== undefined) collectionId = changes.collection_id;
      return { id, image_url: "/api/stickers/101/image", is_favorite: favorite, collection_id: collectionId };
    });
    mocks.createStickerCollection.mockResolvedValue({ id: 12, name: "Otra" });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    const trigger = await screen.findByRole("button", { name: "Abrir sticker de Cuenta" });
    await user.click(trigger);

    const viewer = await screen.findByRole("dialog", { name: "Visor de sticker de Cuenta" });
    expect(within(viewer).getByRole("button", { name: "Cerrar visor" })).toHaveFocus();
    expect(within(viewer).getByRole("img", { name: "Sticker ampliado de Cuenta" })).toBeInTheDocument();
    const favoriteButton = await within(viewer).findByRole("button", { name: "Quitar de favoritos" });
    await user.click(favoriteButton);
    await waitFor(() => expect(mocks.updateSticker).toHaveBeenCalledWith(101, { is_favorite: false }));
    expect(await within(viewer).findByRole("button", { name: "Añadir a favoritos" })).toBeInTheDocument();
    expect(await within(viewer).findByText("Sticker quitado de favoritos.")).toBeInTheDocument();

    const moveSelect = within(viewer).getByLabelText("Mover a colección");
    await user.selectOptions(moveSelect, "5");
    await waitFor(() => expect(mocks.updateSticker).toHaveBeenCalledWith(101, { collection_id: 5 }));
    expect(await within(viewer).findByText("Sticker movido a Reacciones.")).toBeInTheDocument();

    await user.selectOptions(moveSelect, "new");
    const nameInput = await within(viewer).findByLabelText("Nombre de la nueva colección");
    await user.type(nameInput, "Otra");
    await user.click(within(viewer).getByRole("button", { name: "Crear y mover" }));
    await waitFor(() => expect(mocks.createStickerCollection).toHaveBeenCalledWith("Otra"));
    await waitFor(() => expect(mocks.updateSticker).toHaveBeenLastCalledWith(101, { collection_id: 12 }));

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Visor de sticker de Cuenta" })).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    // El chat no se cerró con el Escape del visor.
    expect(screen.getByLabelText("Escribe un mensaje")).toBeInTheDocument();
  });

  it("recibido: guarda en favoritos, en colección existente y en una colección nueva con copy", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      stickerMessage({
        id: 71,
        user_id: 8,
        user: { id: 8, name: "Ana Prueba" },
        conversation_id: 10,
        sticker: { id: 201, image_url: "/api/stickers/201/image" },
      }),
    ]);
    mocks.copySticker.mockImplementation(async (id: number, options: { collection_id?: number | null; is_favorite?: boolean }) => ({
      id: id + 1000,
      image_url: `/api/stickers/${id + 1000}/image`,
      is_favorite: Boolean(options.is_favorite),
      collection_id: options.collection_id ?? null,
    }));
    mocks.createStickerCollection.mockResolvedValue({ id: 13, name: "Favoritos raros" });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Abrir sticker de Ana Prueba" }));
    const viewer = await screen.findByRole("dialog", { name: "Visor de sticker de Ana Prueba" });

    expect(await within(viewer).findByRole("button", { name: "Guardar en favoritos" })).toBeInTheDocument();
    expect(within(viewer).queryByRole("button", { name: "Añadir a favoritos" })).not.toBeInTheDocument();
    expect(within(viewer).queryByLabelText("Mover a colección")).not.toBeInTheDocument();

    await user.click(within(viewer).getByRole("button", { name: "Guardar en favoritos" }));
    await waitFor(() => expect(mocks.copySticker).toHaveBeenCalledWith(201, { is_favorite: true }));
    expect(await within(viewer).findByText("Sticker guardado en favoritos.")).toBeInTheDocument();

    await user.click(within(viewer).getByRole("button", { name: "Guardar en colección" }));
    const collectionsGroup = await within(viewer).findByRole("group", { name: "Colecciones disponibles" });
    await user.click(await within(collectionsGroup).findByRole("button", { name: "Reacciones" }));
    await waitFor(() => expect(mocks.copySticker).toHaveBeenCalledWith(201, { collection_id: 5 }));
    expect(await within(viewer).findByText("Sticker guardado en Reacciones.")).toBeInTheDocument();

    await user.click(within(viewer).getByRole("button", { name: "Guardar en colección" }));
    const groupAgain = await within(viewer).findByRole("group", { name: "Colecciones disponibles" });
    await user.click(await within(groupAgain).findByRole("button", { name: "Nueva colección" }));
    await user.type(within(viewer).getByLabelText("Nombre de la nueva colección"), "Favoritos raros");
    await user.click(within(viewer).getByRole("button", { name: "Crear colección y guardar" }));
    await waitFor(() => expect(mocks.createStickerCollection).toHaveBeenCalledWith("Favoritos raros"));
    await waitFor(() => expect(mocks.copySticker).toHaveBeenLastCalledWith(201, { collection_id: 13 }));
  });

  it("muestra error accesible si falla la actualización de favorito", async () => {
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([
      stickerMessage({
        id: 70,
        user_id: 1,
        user: { id: 1, name: "Cuenta" },
        sticker: { id: 101, image_url: "/api/stickers/101/image" },
      }),
    ]);
    mocks.updateSticker.mockRejectedValue({ response: { status: 403 } });
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Ana Prueba/ }));
    await user.click(await screen.findByRole("button", { name: "Abrir sticker de Cuenta" }));
    const viewer = await screen.findByRole("dialog", { name: "Visor de sticker de Cuenta" });
    await user.click(await within(viewer).findByRole("button", { name: "Quitar de favoritos" }));

    expect(await within(viewer).findByRole("alert")).toHaveTextContent("No tienes permiso para realizar esta acción.");
    expect(within(viewer).getByRole("button", { name: "Quitar de favoritos" })).toBeInTheDocument();
  });
});

describe("stickers en grupos archivados, tiempo real y accesibilidad", () => {
  it("en un grupo archivado muestra el sticker pero no permite enviar ni modificar colecciones", async () => {
    mocks.fetchChats.mockResolvedValue([archivedGroup]);
    mocks.fetchMessages.mockResolvedValue([
      stickerMessage({
        id: 72,
        conversation_id: 30,
        user_id: 1,
        user: { id: 1, name: "Cuenta" },
        sticker: { id: 101, image_url: "/api/stickers/101/image" },
      }),
    ]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: /Equipo archivado/ }));
    expect(screen.queryByRole("button", { name: "Stickers" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enviar mensaje" })).not.toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "Abrir sticker de Cuenta" }));
    const viewer = await screen.findByRole("dialog", { name: "Visor de sticker de Cuenta" });
    expect(within(viewer).getByRole("img", { name: "Sticker ampliado de Cuenta" })).toBeInTheDocument();
    expect(within(viewer).getByRole("status")).toHaveTextContent("Grupo archivado");
    expect(within(viewer).queryByRole("button", { name: /favoritos/ })).not.toBeInTheDocument();
    expect(within(viewer).queryByLabelText("Mover a colección")).not.toBeInTheDocument();
    expect(within(viewer).queryByRole("button", { name: "Guardar en colección" })).not.toBeInTheDocument();
    expect(mocks.updateSticker).not.toHaveBeenCalled();
    expect(mocks.copySticker).not.toHaveBeenCalled();
  });

  it("muestra stickers recibidos por message.sent y message.new", async () => {
    const { echo, handlers } = makeEchoMock();
    mocks.echo.mockReturnValue(echo);
    mocks.fetchChats.mockResolvedValue([directChat]);
    mocks.fetchMessages.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await openDirectChat(user);
    await waitFor(() => expect(handlers.has("conversation.10:.message.sent")).toBe(true));
    await waitFor(() => expect(handlers.has("user.1:.message.new")).toBe(true));

    act(() => handlers.get("conversation.10:.message.sent")?.({
      message: stickerMessage({
        id: 80,
        user_id: 8,
        user: { id: 8, name: "Ana Prueba" },
        sticker: { id: 202, image_url: "/api/stickers/202/image", width: 360, height: 640 },
      }),
    }));
    const incomingButton = await screen.findByRole("button", { name: "Abrir sticker de Ana Prueba" });
    expect(within(incomingButton).getByRole("img", { name: "Sticker de Ana Prueba" }))
      .toHaveClass("h-64", "w-auto", "object-contain");

    act(() => handlers.get("user.1:.message.new")?.({
      conversation_id: 10,
      message: stickerMessage({
        id: 81,
        user_id: 8,
        user: { id: 8, name: "Ana Prueba" },
        sticker: { id: 203, image_url: "/api/stickers/203/image" },
      }),
    }));
    await waitFor(() => expect(mocks.fetchStickerImage).toHaveBeenCalledWith(203));
    expect(screen.getAllByRole("button", { name: "Abrir sticker de Ana Prueba" })).toHaveLength(2);
  });

  it("permite responder a un mensaje enviando un sticker y limpia la cita", async () => {
    mocks.fetchMessages.mockResolvedValue([sampleMessage({ id: 44, conversation_id: 10 })]);
    mocks.sendMessage.mockResolvedValue(stickerMessage({
      id: 91,
      conversation_id: 10,
      user_id: 1,
      reply_to_message_id: 44,
      user: { id: 1, name: "Cuenta" },
    }));
    const user = userEvent.setup();
    render(<ChatDashboard onLogout={vi.fn()} />);

    await openDirectChat(user);
    await screen.findByText("Mensaje original");
    await user.click(screen.getByRole("button", { name: "Responder a Ana Prueba" }));
    expect(screen.getByText(/Respondiendo a Ana Prueba/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Stickers" }));
    const panel = await screen.findByRole("dialog", { name: "Panel de stickers" });
    await user.click(await within(panel).findByRole("button", { name: "Enviar sticker 101" }));

    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledWith(10, {
      sticker_id: 101,
      reply_to_message_id: 44,
    }));
    await waitFor(() => expect(screen.queryByText(/Respondiendo a Ana Prueba/)).not.toBeInTheDocument());
  });
});
