"use client";

import type { ChangeEvent, ClipboardEvent as ReactClipboardEvent, FormEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, Check, Download, Eye, FilePlus2, ImagePlus, Lock, Pencil, Pin, PinOff, Plus, Reply, Send, Sticker as StickerIcon, Trash2, Users, Wifi, WifiOff, X } from "lucide-react";
import AppIcon from "./app-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useEcho } from "@/hooks/useEcho";
import { useStore } from "@/hooks/store";
import type { Chat, ChatParticipant, GroupProfile, UserSearchResult } from "@/interfaces/ChatInterface";
import type { Message, MessageMention, MessageReaction, ReactionEmoji, SendMessageResponse, ViewOnceAttachment } from "@/interfaces/MessageInterface";
import { normalizeLinkPreview } from "@/lib/link-preview";
import { renderFlagEmojis, renderMessageContent } from "@/lib/message-content";
import { applyReactionEvent, toggleReactionOptimistically } from "@/lib/reactions";
import { ATTACHMENT_ACCEPT, validateAttachment, withDerivedAttachmentName } from "@/lib/uploads";
import { stickerErrorMessage } from "@/lib/stickers";
import {
  acceptOwnershipTransfer,
  addMessageReaction,
  createChat,
  declineOwnershipTransfer,
  deleteConversation,
  downloadMessageAttachment,
  editMessage,
  fetchChats,
  fetchGroupProfile,
  fetchMessages,
  markMessagesAsRead,
  pinMessage,
  removeMessageReaction,
  safeMessage,
  searchUsers,
  sendMessage,
  unpinMessage,
  uploadMessageAttachment,
  viewOnceMessage,
} from "@/services/chats";
import { fetchStickers, type Sticker, type StickerLibrary } from "@/services/stickers";
import AudioAttachment from "./audio-attachment";
import MediaAttachment from "./media-attachment";
import AudioRecorder from "./audio-recorder";
import GroupProfilePanel from "./group-profile-panel";
import LinkPreviewCard from "./link-preview-card";
import { EMOJI_CATEGORIES, EmojiGlyph, MessageReactionChips, ReactionPicker } from "./message-reactions";
import ProfileView from "./profile-view";
import StickerCreateDialog from "./sticker-create-dialog";
import StickerMessage from "./sticker-message";
import StickerPanel from "./sticker-panel";
import { ThemeToggle } from "./theme-toggle";
import ProtectedAvatar from "./protected-avatar";
import ViewOnceDialog from "./view-once-dialog";
import {
  isNotificationSoundEnabled,
  playMentionSound,
  playNotificationSound,
  setNotificationSoundEnabled,
  unlockAudio,
} from "@/lib/notification-sound";

interface ChatDashboardProps { onLogout: () => void }
type View = "chat" | "profile";
interface TransferOffer {
  conversationId: number;
  groupName: string | null;
  requestedBy: { id: number; name: string; avatar_url?: string | null };
}
// Altura máxima del composer; a partir de aquí se hace scroll interno.
const COMPOSER_MAX_HEIGHT = 160;
// El backend limita el historial a 50 mensajes por página.
const MESSAGES_PAGE_SIZE = 50;
// Distancia al inicio (px) que dispara la carga automática de anteriores.
const HISTORY_SCROLL_THRESHOLD = 120;
// Ventana de edición de mensajes propios (spec 017).
const EDIT_WINDOW_MS = 5 * 60 * 1000;
const VIEW_ONCE_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

// Sólo el autor, en texto normal no view-once, dentro de 5 minutos desde
// created_at y con la conversación sin archivar.
function canEditMessage(
  message: Message,
  chat: Chat | null,
  userId: number | undefined,
  now: number,
): boolean {
  if (!chat || !userId || chat.archived_at) return false;
  if (message.user_id !== userId || message.type !== "text" || message.view_once) return false;
  const createdAt = new Date(message.created_at).getTime();
  if (!Number.isFinite(createdAt)) return false;
  return now - createdAt < EDIT_WINDOW_MS;
}

function editErrorMessage(error: unknown): string {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 401) return "Tu sesión terminó. Vuelve a iniciar sesión.";
  if (status === 422) return "No se pudo editar: el plazo de 5 minutos expiró o el texto no es válido.";
  if (status === 403) return "No puedes editar este mensaje.";
  if (status === 404) return "El mensaje ya no está disponible.";
  return "No se pudo editar el mensaje. Comprueba la conexión e inténtalo de nuevo.";
}

function viewOnceErrorMessage(error: unknown): string {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 401) return "Tu sesión terminó. Vuelve a iniciar sesión.";
  if (status === 422) return "Este mensaje ya fue visto.";
  if (status === 403) return "No puedes ver este mensaje de una sola vez.";
  if (status === 404) return "El mensaje ya no está disponible.";
  return "No se pudo abrir el mensaje de una sola vez. Inténtalo de nuevo.";
}

function editedTitle(editedAt: string): string {
  const date = new Date(editedAt);
  const label = Number.isNaN(date.getTime()) ? editedAt : date.toLocaleString("es-ES");
  return `Editado: ${label}`;
}

export function mergeGroupProfile(chat: Chat, profile: GroupProfile): Chat {
  return { ...chat, ...profile };
}

function presenceText(isOnline?: boolean | null): string {
  if (isOnline === true) return "En línea";
  if (isOnline === false) return "Desconectado";
  return "";
}

// El canal de presencia entrega `{id, name}`; sólo se usa el id como fuente de
// verdad para no confiar en datos de presentación ajenos.
function presenceUserId(member: unknown): number | null {
  if (!member || typeof member !== "object") return null;
  const candidate = (member as { id?: unknown; user_id?: unknown }).id
    ?? (member as { user_id?: unknown }).user_id;
  const id = Number(candidate);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function presenceUserIds(members: unknown): number[] {
  if (!Array.isArray(members)) return [];
  const ids = new Set<number>();
  for (const member of members) {
    const id = presenceUserId(member);
    if (id !== null) ids.add(id);
  }
  return [...ids];
}

// Permisos de fijado según la spec 008: en grupos sólo creador/admin; en
// directos cualquier miembro. Un grupo archivado es de sólo lectura.
function canPinMessages(chat: Chat | null, userId?: number): boolean {
  if (!chat || !userId || chat.archived_at) return false;
  if (!chat.is_group) return true;
  if (chat.created_by === userId) return true;
  const membership = chat.participants.find((person) => person.id === userId);
  return membership?.role === "creator" || membership?.role === "admin";
}

function errorMessage(error: unknown): string {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 401) return "Tu sesión terminó. Vuelve a iniciar sesión.";
  if (status === 403) return "No tienes permiso para consultar esta conversación.";
  if (status === 422) return "La solicitud no es válida. Revisa los datos e inténtalo de nuevo.";
  return "No se pudo completar la solicitud. Comprueba la conexión e inténtalo de nuevo.";
}

// Mensaje propio del borrado (spec 009): distinto de «Salir del grupo» y sin
// sugerir que afecte a los demás participantes.
function deleteErrorMessage(error: unknown): string {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 401) return "Tu sesión terminó. Vuelve a iniciar sesión.";
  if (status === 403) return "No tienes permiso para eliminar esta conversación.";
  if (status === 404) return "Esta conversación ya no está disponible.";
  return "No se pudo eliminar la conversación. Comprueba la conexión e inténtalo de nuevo.";
}

function offerFromProfile(profile: GroupProfile, userId: number): TransferOffer | null {
  const pending = profile.pending_transfer;
  if (!pending || pending.target_id !== userId) return null;
  const requester = profile.participants.find((person) => person.id === pending.requested_by_id);
  return {
    conversationId: profile.id,
    groupName: profile.name,
    requestedBy: {
      id: pending.requested_by_id,
      name: requester?.name ?? "Creador",
      avatar_url: requester?.avatar_url ?? null,
    },
  };
}

function pendingTransferInvolvesUser(profile: GroupProfile, userId: number): boolean {
  const pending = profile.pending_transfer;
  return Boolean(pending && (pending.requested_by_id === userId || pending.target_id === userId));
}

function uniqueMessages(messages: Message[]): Message[] {
  const byId = new Map<number, Message>();
  messages.forEach((message) => byId.set(message.id, safeMessage(message)));
  return [...byId.values()].sort((first, second) => first.id - second.id);
}

function chatPreviewText(
  message: { content?: string | null; type?: string | null; view_once?: boolean; sticker?: unknown } | null | undefined,
  fallback: string,
): string {
  if (!message) return fallback;
  if (message.view_once) return "Mensaje de una sola vez";
  const content = message.content?.trim();
  if (content) return content;
  if (message.sticker || message.type === "sticker") return "Sticker";
  switch (message.type) {
    case "image": return "Imagen";
    case "video": return "Vídeo";
    case "audio": return "Audio";
    case "file": return "Documento";
    default: return fallback;
  }
}

function formatChatTime(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Ayer";
  return date.toLocaleDateString([], { day: "2-digit", month: "2-digit" });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

interface MentionTrigger {
  start: number;
  end: number;
  query: string;
}

// Opción del autocompletado: miembro concreto o mención global @todos.
type MentionCandidate =
  | { kind: "all" }
  | { kind: "person"; person: ChatParticipant };

function mentionCandidateOptionId(candidate: MentionCandidate | undefined): string {
  if (!candidate) return "";
  return candidate.kind === "all" ? "all" : String(candidate.person.id);
}

// Normaliza el texto tras `@` para comparar sin distinguir mayúsculas ni acentos.
function normalizeMentionQuery(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es");
}

// Medición de scroll ligada a una carga concreta de mensajes anteriores. Así
// un mensaje entrante o una reacción no consumen la compensación del prepend.
interface PreservedScroll {
  chatId: number;
  requestId: number;
  beforeId: number;
  height: number;
  top: number;
}

// Devuelve la mención que se está escribiendo justo antes del cursor. Exige
// inicio de texto o un carácter que no forme palabra para no activarse dentro
// de algo como `correo@dominio`.
function mentionTriggerAt(text: string, cursor: number): MentionTrigger | null {
  const safeCursor = Math.max(0, Math.min(cursor, text.length));
  const beforeCursor = text.slice(0, safeCursor);
  const match = /(?:^|[^\p{L}\p{N}_@])@([^\s@]*)$/u.exec(beforeCursor);
  if (!match) return null;
  const query = match[1];
  return { start: safeCursor - query.length - 1, end: safeCursor, query };
}

// Categorías Unicode de palabra (letras/números de cualquier alfabeto y guion
// bajo) iguales a las del backend para `@todos` y menciones.
const MENTION_WORD_PATTERN = "\\p{L}\\p{N}_";
// Una mención válida empieza al inicio o tras un separador (nunca dentro de
// `correo@Ana`) y termina en frontera de palabra (nunca `@Ana` dentro de
// `@Anabel`). El separador se conserva al renderizar.
function mentionPatternSource(name: string): string {
  return `(^|[^${MENTION_WORD_PATTERN}@])(@${escapeRegExp(name)})(?![${MENTION_WORD_PATTERN}])`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function textContainsMention(text: string, name: string): boolean {
  return new RegExp(mentionPatternSource(name), "u").test(text);
}

// Sólo se envían menciones cuyo texto siga presente como mención completa: si
// se borró el `@Nombre` o pasó a formar parte de otra palabra (`@Anabel`), esa
// persona ya no debe recibir el aviso.
function mentionIdsStillPresent(text: string, mentions: MessageMention[]): number[] {
  return mentions
    .filter((mention) => textContainsMention(text, mention.name))
    .map((mention) => mention.id);
}

// Sólo `@todos` en minúsculas exactas y con fronteras de mención activa la
// mención global (spec 019); `@Todos`, `@todos2` o `correo@todos` no cuentan.
function textContainsMentionAllToken(text: string): boolean {
  return textContainsMention(text, "todos");
}

export default function ChatDashboard({ onLogout }: ChatDashboardProps) {
  const { user } = useStore();
  const userId = user?.id;
  const echo = useEcho();
  const [chats, setChats] = useState<Chat[]>([]);
  const [selectedChat, setSelectedChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [view, setView] = useState<View>("chat");
  const [loadingChats, setLoadingChats] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [chatsError, setChatsError] = useState<string | null>(null);
  const [messageError, setMessageError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [connected, setConnected] = useState(false);
  // Presencia global por WebSocket. Hasta el primer `here` se usa el valor REST
  // de cada persona como respaldo; después el conjunto del canal manda.
  const [onlineUserIds, setOnlineUserIds] = useState<Set<number>>(() => new Set());
  const [presenceReady, setPresenceReady] = useState(false);
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupQuery, setGroupQuery] = useState("");
  const [groupResults, setGroupResults] = useState<UserSearchResult[]>([]);
  const [groupSelection, setGroupSelection] = useState<number[]>([]);
  const [groupCreating, setGroupCreating] = useState(false);
  const [groupCreateError, setGroupCreateError] = useState<string | null>(null);
  const [groupPanelOpen, setGroupPanelOpen] = useState(false);
  const [composer, setComposer] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [viewOnce, setViewOnce] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  // Edición inline (spec 017): sólo un mensaje a la vez.
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editClock, setEditClock] = useState(0);
  // Revelado de mensajes view-once recibidos: el contenido sólo vive mientras
  // el modal está abierto y se descarta al cerrar.
  const [viewOnceModal, setViewOnceModal] = useState<{
    messageId: number;
    content: string;
    attachment: ViewOnceAttachment | null;
  } | null>(null);
  const [viewOnceRevealId, setViewOnceRevealId] = useState<number | null>(null);
  const [viewOnceError, setViewOnceError] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [stickerPanelOpen, setStickerPanelOpen] = useState(false);
  const [stickerCreateOpen, setStickerCreateOpen] = useState(false);
  const [stickerLibrary, setStickerLibrary] = useState<StickerLibrary | null>(null);
  const [stickerLibraryLoading, setStickerLibraryLoading] = useState(false);
  const [stickerLibraryError, setStickerLibraryError] = useState<string | null>(null);
  const [stickerNotice, setStickerNotice] = useState<string | null>(null);
  const [selectedMentions, setSelectedMentions] = useState<MessageMention[]>([]);
  const [mentionAllIntent, setMentionAllIntent] = useState(false);
  const [mentionTrigger, setMentionTrigger] = useState<MentionTrigger | null>(null);
  const [mentionActiveIndex, setMentionActiveIndex] = useState(0);
  const [atBottom, setAtBottom] = useState(true);
  // Paginación del historial: si quedan anteriores y si hay una carga en curso.
  const [hasMoreHistory, setHasMoreHistory] = useState(true);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  // Object URL de la vista previa local del adjunto seleccionado.
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [downloadingError, setDownloadingError] = useState<string | null>(null);
  const [reactionBusyIds, setReactionBusyIds] = useState<Set<number>>(() => new Set());
  const [reactionError, setReactionError] = useState<string | null>(null);
  // Overlay del picker de reacciones: bloquea el cierre del chat con Escape.
  const [reactionPickerOpen, setReactionPickerOpen] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [transferOffer, setTransferOffer] = useState<TransferOffer | null>(null);
  const [pendingTransferConversationIds, setPendingTransferConversationIds] = useState<number[]>([]);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferVersion, setTransferVersion] = useState(0);
  const [transferNotice, setTransferNotice] = useState<string | null>(null);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  // Primer mensaje recibido mientras se leía historial: separador «mensajes nuevos».
  const [newMessagesMarker, setNewMessagesMarker] = useState<{ messageId: number; count: number } | null>(null);
  // Separador de no leídos (spec 020): se muestra antes del primer no leído al
  // abrir un chat con `unread_count > 0` y se descarta al llegar al final.
  const [unreadSeparator, setUnreadSeparator] = useState<{ firstUnreadId: number } | null>(null);
  const unreadSeparatorRef = useRef<{ firstUnreadId: number } | null>(null);
  const unreadScrollPendingRef = useRef(false);
  // Chat cuyo primer no leído se está cargando: suprime lecturas automáticas.
  const unreadLoadingChatIdRef = useRef<number | null>(null);
  // Petición dueña de la carga de no leídos para limpiar el flag sólo si sigue vigente.
  const unreadLoadingRequestRef = useRef<number | null>(null);
  // Evita dos POST /read simultáneos para la misma conversación.
  const readInFlightRef = useRef(new Map<number, { version: number; sequence: number }>());
  const unreadSeparatorDismissedRef = useRef(false);
  const unreadDividerRef = useRef<HTMLDivElement>(null);
  const dismissUnreadSeparatorRef = useRef<((conversationId: number) => Promise<void> | void) | null>(null);
  // Scroll programático inicial: evita interpretar su evento como scroll real.
  const programmaticScrollTopRef = useRef<number | null>(null);
  const pendingComposerCaretRef = useRef<number | null>(null);
  // Evita pedir historial de forma concurrente o repetida tras agotarlo.
  const hasMoreHistoryRef = useRef(true);
  const loadingEarlierRef = useRef(false);
  // Cada carga completa o refresco invalida las respuestas anteriores.
  const loadSequenceRef = useRef(0);
  // Cada carga de anteriores tiene su propio id para no limpiar flags ajenos.
  const earlierRequestSequenceRef = useRef(0);
  // Altura, scroll y petición que originó la inserción superior.
  const preserveScrollRef = useRef<PreservedScroll | null>(null);
  const messagesRef = useRef<Message[]>([]);
  const loadEarlierRef = useRef<(() => void) | null>(null);
  const previousChatIdRef = useRef<number | null>(null);
  const viewOnceModalRef = useRef<{ messageId: number; content: string; attachment: ViewOnceAttachment | null } | null>(null);
  const viewOnceRequestRef = useRef(0);

  const selectedChatRef = useRef(selectedChat);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const groupNameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const emojiPanelRef = useRef<HTMLDivElement>(null);
  const stickerPanelRef = useRef<HTMLDivElement>(null);
  const stickerTriggerRef = useRef<HTMLButtonElement>(null);
  const stickerLibraryRequestRef = useRef(0);
  const mentionContainerRef = useRef<HTMLDivElement>(null);
  const searchRequestRef = useRef(0);
  const chatsRequestSequenceRef = useRef(0);
  const initialHydratedUserIdRef = useRef<number | null>(null);
  const initialHydrationInProgressRef = useRef(false);
  const transferEventSequenceRef = useRef(0);
  const unreadVersionsRef = useRef(new Map<number, number>());
  const unreadCountsRef = useRef(new Map<number, number>());
  const readRequestSequencesRef = useRef(new Map<number, number>());
  const reactionBusyRef = useRef(new Set<number>());
  const isActive = useCallback(() => document.visibilityState === "visible" && document.hasFocus(), []);
  // Mientras el separador de no leídos está activo (o cargando el chat con
  // no leídos) no se confirma lectura desde foco, intervalo, refresco ni eventos.
  const shouldSuppressAutoRead = useCallback((conversationId: number) => (
    unreadLoadingChatIdRef.current === conversationId
    || (unreadSeparatorRef.current !== null && selectedChatRef.current?.id === conversationId)
  ), []);
  selectedChatRef.current = selectedChat;
  messagesRef.current = messages;
  viewOnceModalRef.current = viewOnceModal;
  unreadSeparatorRef.current = unreadSeparator;

  // Presencia ajena: el Set del canal `online` es la fuente de verdad una vez
  // llega `here`; antes se conserva el `is_online` que devolvió la API.
  const isPersonOnline = useCallback((person?: { id: number; is_online?: boolean | null } | null): boolean | null => {
    if (!person) return null;
    if (presenceReady) return onlineUserIds.has(person.id);
    return person.is_online ?? null;
  }, [onlineUserIds, presenceReady]);

  useEffect(() => {
    setPresenceReady(false);
    setOnlineUserIds(new Set());
    if (!echo || !userId || typeof echo.join !== "function") return;

    let channel: any;
    try {
      channel = echo.join("online");
    } catch {
      return;
    }
    if (!channel) return;

    const addMember = (member: unknown) => {
      const id = presenceUserId(member);
      if (id === null) return;
      setOnlineUserIds((previous) => {
        if (previous.has(id)) return previous;
        const next = new Set(previous);
        next.add(id);
        return next;
      });
    };
    const removeMember = (member: unknown) => {
      const id = presenceUserId(member);
      if (id === null) return;
      setOnlineUserIds((previous) => {
        if (!previous.has(id)) return previous;
        const next = new Set(previous);
        next.delete(id);
        return next;
      });
    };

    channel.here?.((members: unknown) => {
      setOnlineUserIds(new Set(presenceUserIds(members)));
      setPresenceReady(true);
    });
    channel.joining?.((member: unknown) => addMember(member));
    channel.leaving?.((member: unknown) => removeMember(member));

    return () => {
      // Se desmontan los listeners lógicos y también los eventos internos de
      // Pusher antes de abandonar el canal para no dejar referencias.
      channel.stopListening?.(".here");
      channel.stopListening?.(".joining");
      channel.stopListening?.(".leaving");
      channel.stopListening?.("pusher:subscription_succeeded");
      channel.stopListening?.("pusher:member_added");
      channel.stopListening?.("pusher:member_removed");
      echo.leave("online");
    };
  }, [echo, userId]);

  // El textarea crece sólo lo necesario hasta COMPOSER_MAX_HEIGHT y luego
  // muestra scroll interno, para no ocupar media pantalla en móvil.
  const adjustComposerHeight = useCallback(() => {
    const input = textAreaRef.current;
    if (!input) return;
    input.style.height = "auto";
    if (!input.scrollHeight) return;
    const nextHeight = Math.min(input.scrollHeight, COMPOSER_MAX_HEIGHT);
    input.style.height = `${nextHeight}px`;
    input.style.overflowY = input.scrollHeight > COMPOSER_MAX_HEIGHT ? "auto" : "hidden";
  }, []);

  useEffect(() => {
    adjustComposerHeight();
  }, [composer, selectedChat?.id, adjustComposerHeight]);

  // Restaura el cursor justo después de cada cambio del composer (emojis,
  // menciones, Alt+Enter) sin carreras con la escritura del usuario.
  useLayoutEffect(() => {
    const caret = pendingComposerCaretRef.current;
    if (caret === null) return;
    pendingComposerCaretRef.current = null;
    const input = textAreaRef.current;
    if (!input) return;
    input.focus();
    input.setSelectionRange(caret, caret);
  }, [composer]);

  // Vista previa local del adjunto. Imagen y vídeo usan un object URL que se
  // revoca al quitar/enviar el archivo, cambiar de conversación o desmontar.
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const previewable = selectedFile.type.startsWith("image/") || selectedFile.type.startsWith("video/");
    if (!previewable) {
      setPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  const clearSelectedFile = useCallback(() => {
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const handleSessionExpired = useCallback(() => {
    setSessionExpired(true);
  }, []);

  // Si la sesión ya venció, «Reintentar» no debe repetir la petición: vuelve
  // al inicio de sesión. Si no, ejecuta la acción de recarga normal.
  const retryOrLogin = useCallback((retry: () => void) => {
    if (sessionExpired) {
      void onLogout();
      return;
    }
    retry();
  }, [sessionExpired, onLogout]);

  // Biblioteca de stickers (favoritos y colecciones). Cada petición tiene
  // secuencia para descartar respuestas viejas si se recarga varias veces.
  const loadStickerLibrary = useCallback(async () => {
    const requestId = ++stickerLibraryRequestRef.current;
    setStickerLibraryLoading(true);
    setStickerLibraryError(null);
    try {
      const library = await fetchStickers();
      if (stickerLibraryRequestRef.current !== requestId) return;
      setStickerLibrary(library);
      setSessionExpired(false);
    } catch (requestError) {
      if (stickerLibraryRequestRef.current !== requestId) return;
      if ((requestError as { response?: { status?: number } })?.response?.status === 401) {
        setSessionExpired(true);
      }
      setStickerLibraryError(stickerErrorMessage(
        requestError,
        "No se pudieron cargar los stickers. Inténtalo de nuevo.",
      ));
    } finally {
      if (stickerLibraryRequestRef.current === requestId) {
        setStickerLibraryLoading(false);
      }
    }
  }, []);

  const closeStickerPanel = useCallback((restoreFocus = false) => {
    setStickerPanelOpen(false);
    if (restoreFocus) stickerTriggerRef.current?.focus();
  }, []);

  const handleCloseStickerPanel = useCallback(() => closeStickerPanel(true), [closeStickerPanel]);
  const closeStickerCreate = useCallback(() => setStickerCreateOpen(false), []);

  const handleStickerCreated = useCallback(async () => {
    setStickerNotice("Sticker creado y guardado.");
    await loadStickerLibrary();
  }, [loadStickerLibrary]);

  // Al cambiar de conversación se descarta el adjunto pendiente para no
  // enviarlo al chat equivocado (la vista previa revoca su URL al limpiarse).
  useEffect(() => {
    const chatId = selectedChat?.id ?? null;
    if (previousChatIdRef.current === chatId) return;
    previousChatIdRef.current = chatId;
    setSelectedFile(null);
    setViewOnce(false);
    setEditingId(null);
    setEditDraft("");
    setEditError(null);
    setEditSaving(false);
    viewOnceRequestRef.current += 1;
    setViewOnceRevealId(null);
    setViewOnceError(null);
    setViewOnceModal(null);
    setStickerPanelOpen(false);
    setStickerCreateOpen(false);
    setStickerNotice(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [selectedChat?.id]);

  // Preferencia de sonido tras montar (evita desajuste de hidratación) y
  // desbloqueo del audio en el primer gesto del usuario.
  useEffect(() => {
    setSoundEnabled(isNotificationSoundEnabled());
  }, []);

  useEffect(() => {
    const unlock = () => unlockAudio();
    // El navegador suspende el AudioContext tras inactividad o al ocultar la
    // pestaña; al volver se reanuda para que el aviso no llegue con retraso.
    const resume = () => {
      if (document.visibilityState === "visible") unlockAudio();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    window.addEventListener("touchstart", unlock, { once: true });
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchstart", unlock);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
    };
  }, []);

  const toggleSound = () => {
    setSoundEnabled((previous) => {
      const next = !previous;
      setNotificationSoundEnabled(next);
      // Al activarlo se reproduce el tono para comprobar el volumen.
      if (next) {
        unlockAudio();
        playNotificationSound();
      }
      return next;
    });
  };

  // Scroll de mensajes: se sigue el final sólo si la persona ya estaba abajo
  // (o envió el mensaje). Así se puede leer historial sin saltos por mensajes
  // entrantes.
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  // Límite visual del selector de reacciones: no debe invadir la barra lateral.
  const messagesSectionRef = useRef<HTMLElement>(null);
  const autoScrollRef = useRef(true);
  const lastMessageIdRef = useRef<number | null>(null);

  const getMessagesViewport = useCallback(() => (
    messagesScrollRef.current?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]') ?? null
  ), []);

  const scrollMessagesToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const viewport = getMessagesViewport();
    if (!viewport) return;
    // jsdom no implementa Element.scrollTo; en navegador se usa para animar.
    if (typeof viewport.scrollTo === "function") {
      viewport.scrollTo({ top: viewport.scrollHeight, behavior });
    } else {
      viewport.scrollTop = viewport.scrollHeight;
    }
    autoScrollRef.current = true;
    setAtBottom(true);
    setNewMessagesMarker(null);
  }, [getMessagesViewport]);

  // Carga una página anterior usando el mensaje más antiguo visible como
  // `before_id`. Los refs bloquean cargas concurrentes y el estado `hasMore`
  // evita repetir la última página cuando el backend ya no devuelve nada.
  const loadEarlierMessages = useCallback(async () => {
    const chat = selectedChatRef.current;
    if (!chat || loadingEarlierRef.current || !hasMoreHistoryRef.current) return;
    const currentMessages = messagesRef.current;
    if (!currentMessages.length) return;

    const oldestId = currentMessages[0].id;
    const requestId = ++earlierRequestSequenceRef.current;
    const viewport = getMessagesViewport();
    // Se mide antes de insertar y se liga a esta petición y conversación: sólo
    // esa inserción consumirá la compensación de scroll.
    preserveScrollRef.current = viewport
      ? {
        chatId: chat.id,
        requestId,
        beforeId: oldestId,
        height: viewport.scrollHeight,
        top: viewport.scrollTop,
      }
      : null;
    loadingEarlierRef.current = true;
    setLoadingEarlier(true);
    setHistoryError(null);
    try {
      const earlier = await fetchMessages(chat.id, {
        beforeId: oldestId,
        limit: MESSAGES_PAGE_SIZE,
      });
      // Si se cambió de chat o hay otra carga más nueva, se descarta por completo.
      if (
        selectedChatRef.current?.id !== chat.id
        || earlierRequestSequenceRef.current !== requestId
      ) return;
      // Menos de una página completa indica que ya no quedan anteriores.
      const more = earlier.length >= MESSAGES_PAGE_SIZE;
      hasMoreHistoryRef.current = more;
      setHasMoreHistory(more);
      if (earlier.length > 0) {
        setMessages((previous) => uniqueMessages([...earlier, ...previous]));
      } else {
        preserveScrollRef.current = null;
      }
    } catch (requestError) {
      if (
        selectedChatRef.current?.id !== chat.id
        || earlierRequestSequenceRef.current !== requestId
      ) return;
      if (preserveScrollRef.current?.requestId === requestId) preserveScrollRef.current = null;
      const status = (requestError as { response?: { status?: number } })?.response?.status;
      if (status === 401) {
        setSessionExpired(true);
      }
      if (status === 404) {
        // Un 404 en la página anterior equivale a fin de historial: no se deja
        // el botón reintentando una petición que ya no puede funcionar.
        hasMoreHistoryRef.current = false;
        setHasMoreHistory(false);
        setHistoryError(null);
      } else {
        setHistoryError(errorMessage(requestError));
      }
    } finally {
      // Sólo la petición vigente del chat actual puede liberar sus flags. Evita
      // que una respuesta antigua reactive o bloquee la carga del chat nuevo.
      if (
        selectedChatRef.current?.id === chat.id
        && earlierRequestSequenceRef.current === requestId
      ) {
        loadingEarlierRef.current = false;
        setLoadingEarlier(false);
      }
    }
  }, [getMessagesViewport]);
  loadEarlierRef.current = loadEarlierMessages;

  // Después de insertar mensajes arriba, se compensa el incremento de altura
  // para que el mensaje que se estaba leyendo no salte de posición.
  useLayoutEffect(() => {
    const pending = preserveScrollRef.current;
    if (!pending) return;
    if (
      selectedChatRef.current?.id !== pending.chatId
      || earlierRequestSequenceRef.current !== pending.requestId
    ) {
      preserveScrollRef.current = null;
      return;
    }
    // Un mensaje entrante o una reacción también cambian `messages`, pero no
    // insertan nada antes de `beforeId`; en esos casos la medición se conserva
    // hasta que llegue realmente la página anterior.
    const firstId = messages[0]?.id;
    if (firstId === undefined || firstId >= pending.beforeId) return;
    preserveScrollRef.current = null;
    const viewport = getMessagesViewport();
    if (!viewport) return;
    const growth = viewport.scrollHeight - pending.height;
    if (growth !== 0) viewport.scrollTop = pending.top + growth;
  }, [messages, getMessagesViewport]);

  // Al abrir con separador de no leídos, coloca el viewport cerca del
  // separador (no al final) una vez renderizado el separador.
  useLayoutEffect(() => {
    if (!unreadScrollPendingRef.current || !unreadSeparator) return;
    if (unreadSeparatorDismissedRef.current) return;
    const viewport = getMessagesViewport();
    const divider = unreadDividerRef.current;
    if (!viewport || !divider) return;
    unreadScrollPendingRef.current = false;
    autoScrollRef.current = false;
    setAtBottom(false);
    const viewportRect = viewport.getBoundingClientRect();
    const dividerRect = divider.getBoundingClientRect();
    const maxScroll = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    // Margen pequeño para que el separador quede cerca del inicio visible.
    const desiredTop = viewport.scrollTop + (dividerRect.top - viewportRect.top) - 8;
    const targetTop = Math.min(maxScroll, Math.max(0, desiredTop));
    programmaticScrollTopRef.current = targetTop;
    // jsdom no implementa Element.scrollTo; en navegador se usa behavior auto.
    if (typeof viewport.scrollTo === "function") {
      viewport.scrollTo({ top: targetTop, behavior: "auto" });
    } else {
      viewport.scrollTop = targetTop;
    }
  }, [messages, unreadSeparator, getMessagesViewport]);

  useEffect(() => {
    const viewport = getMessagesViewport();
    if (!viewport) return;
    const updateAutoScroll = () => {
      const distance = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
      const nextAtBottom = distance <= 80;
      const canScroll = viewport.scrollHeight - viewport.clientHeight > 80;
      if (unreadSeparatorRef.current) {
        // Con el separador activo no se auto-desplaza; sólo un scroll real
        // hasta el final (con scroll posible) lo descarta y confirma lectura.
        if (nextAtBottom && canScroll) {
          const currentChatId = selectedChatRef.current?.id;
          autoScrollRef.current = true;
          setAtBottom(true);
          setNewMessagesMarker(null);
          if (currentChatId) void dismissUnreadSeparatorRef.current?.(currentChatId);
          return;
        }
        autoScrollRef.current = false;
        setAtBottom(false);
        return;
      }
      autoScrollRef.current = nextAtBottom;
      setAtBottom(nextAtBottom);
      if (nextAtBottom) setNewMessagesMarker(null);
    };
    // Sólo en un scroll real: al montar no se pide historial automáticamente.
    const handleScroll = () => {
      // Mientras el scrollTop siga en la posición programática inicial se
      // ignoran sus eventos (pueden llegar repetidos); sólo al cambiar >1px
      // se interpreta como scroll real de la persona.
      if (programmaticScrollTopRef.current !== null) {
        if (Math.abs(viewport.scrollTop - programmaticScrollTopRef.current) <= 1) return;
        programmaticScrollTopRef.current = null;
      }
      updateAutoScroll();
      if (viewport.scrollTop <= HISTORY_SCROLL_THRESHOLD) loadEarlierRef.current?.();
    };
    // Con separador activo no se recalcula al montar: la posición inicial la
    // fija el layout effect y no hay que marcar lectura.
    if (!unreadSeparatorRef.current) updateAutoScroll();
    viewport.addEventListener("scroll", handleScroll, { passive: true });
    return () => viewport.removeEventListener("scroll", handleScroll);
  }, [getMessagesViewport, selectedChat?.id, loadingMessages]);

  // Al cambiar de conversación se descartan menciones pendientes de otra
  // conversación y se restablece el estado del botón de scroll. El separador
  // de no leídos se limpia en `loadConversation` y al desmontar.
  useEffect(() => {
    setMentionTrigger(null);
    setSelectedMentions([]);
    setMentionAllIntent(false);
    setAtBottom(true);
  }, [selectedChat?.id]);

  // Al desmontar se limpian refs del separador y se invalidan cargas en vuelo.
  useEffect(() => () => {
    unreadSeparatorRef.current = null;
    unreadScrollPendingRef.current = false;
    unreadLoadingChatIdRef.current = null;
    unreadLoadingRequestRef.current = null;
    readInFlightRef.current.clear();
    unreadSeparatorDismissedRef.current = false;
    programmaticScrollTopRef.current = null;
    dismissUnreadSeparatorRef.current = null;
    loadSequenceRef.current += 1;
    earlierRequestSequenceRef.current += 1;
  }, []);

  // La acción «Editar» desaparece en cuanto vence el plazo de 5 minutos. Se
  // programa un timeout para el próximo vencimiento en vez de refrescar cada
  // segundo; al dispararse se fuerza un render y se recalcula con Date.now.
  useEffect(() => {
    const now = Date.now();
    const expirations = messages
      .filter((message) => (
        message.user_id === userId && message.type === "text" && !message.view_once
      ))
      .map((message) => new Date(message.created_at).getTime() + EDIT_WINDOW_MS)
      .filter((expiresAt) => Number.isFinite(expiresAt) && expiresAt > now);
    if (expirations.length === 0) return;
    const delay = Math.min(...expirations) - now + 25;
    const timer = window.setTimeout(() => setEditClock((value) => value + 1), delay);
    return () => window.clearTimeout(timer);
  }, [messages, userId, editClock]);

  // El autocompletado se cierra al pulsar fuera del composer y la lista.
  useEffect(() => {
    if (!mentionTrigger) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && mentionContainerRef.current?.contains(event.target)) return;
      setMentionTrigger(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [mentionTrigger]);

  useEffect(() => {
    const lastMessage = messages[messages.length - 1];
    if (!messages.length) {
      lastMessageIdRef.current = null;
      return;
    }
    const previousLastId = lastMessageIdRef.current;
    lastMessageIdRef.current = lastMessage.id;
    const ownMessage = lastMessage.user_id === userId;
    // Carga inicial: mostrar el final sin animación salvo con separador de no
    // leídos activo, que posiciona el layout effect cerca del separador.
    if (previousLastId === null) {
      if (unreadSeparatorRef.current) return;
      scrollMessagesToBottom("auto");
      return;
    }
    if (lastMessage.id === previousLastId) return;
    // Al enviar un mensaje propio se baja al final y se elimina el separador
    // de no leídos (ya se está participando en la conversación actual).
    if (unreadSeparatorRef.current) {
      if (ownMessage) {
        scrollMessagesToBottom();
        const currentChatId = selectedChatRef.current?.id;
        if (currentChatId) void dismissUnreadSeparatorRef.current?.(currentChatId);
      }
      return;
    }
    if (ownMessage || autoScrollRef.current) scrollMessagesToBottom();
  }, [messages, userId, scrollMessagesToBottom]);

  const loadChats = useCallback(async (): Promise<Chat[] | null> => {
    const requestSequence = ++chatsRequestSequenceRef.current;
    setLoadingChats(true);
    setChatsError(null);
    const unreadVersionsAtRequest = new Map(unreadVersionsRef.current);
    try {
      const list = await fetchChats();
      if (chatsRequestSequenceRef.current !== requestSequence) return null;
      const reconciledList = list.map((chat) => {
        const requestVersion = unreadVersionsAtRequest.get(chat.id) ?? 0;
        const currentVersion = unreadVersionsRef.current.get(chat.id) ?? 0;
        if (currentVersion !== requestVersion) {
          return {
            ...chat,
            unread_count: unreadCountsRef.current.get(chat.id) ?? chat.unread_count,
          };
        }
        unreadCountsRef.current.set(chat.id, chat.unread_count);
        return chat;
      });
      setChats(reconciledList);
      setSessionExpired(false);
      const currentSelectedChat = selectedChatRef.current;
      if (currentSelectedChat) {
        const updated = reconciledList.find((chat) => chat.id === currentSelectedChat.id);
        if (updated) setSelectedChat(updated);
      }
      return reconciledList;
    } catch (requestError) {
      if (chatsRequestSequenceRef.current !== requestSequence) return null;
      const status = (requestError as { response?: { status?: number } })?.response?.status;
      if (status === 401) setSessionExpired(true);
      setChatsError(errorMessage(requestError));
      return null;
    } finally {
      if (chatsRequestSequenceRef.current === requestSequence) setLoadingChats(false);
    }
  }, []);

  useEffect(() => {
    const query = search.trim();
    const requestId = ++searchRequestRef.current;
    setSearchError(null);
    if (!query) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const results = await searchUsers(query);
        if (searchRequestRef.current === requestId) setSearchResults(results.slice(0, 10));
      } catch (requestError) {
        if (searchRequestRef.current === requestId) {
          if ((requestError as { response?: { status?: number } }).response?.status === 401) setSessionExpired(true);
          setSearchError(errorMessage(requestError));
        }
      } finally {
        if (searchRequestRef.current === requestId) setSearching(false);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const query = groupQuery.trim();
    if (!query) { setGroupResults([]); return; }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const results = await searchUsers(query);
        if (!cancelled) setGroupResults(results.slice(0, 10));
      } catch {
        if (!cancelled) setGroupCreateError("No se pudo buscar personas. Comprueba la conexión e inténtalo de nuevo.");
      }
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [groupQuery]);

  const applyReadCount = useCallback((conversationId: number, unreadCount: number) => {
    const normalizedCount = Math.max(0, unreadCount);
    unreadVersionsRef.current.set(conversationId, (unreadVersionsRef.current.get(conversationId) ?? 0) + 1);
    unreadCountsRef.current.set(conversationId, normalizedCount);
    setChats((previous) => previous.map((chat) => chat.id === conversationId
      ? { ...chat, unread_count: normalizedCount }
      : chat));
    setSelectedChat((current) => current?.id === conversationId
      ? { ...current, unread_count: normalizedCount }
      : current);
  }, []);

  const confirmRead = useCallback(async (conversationId: number) => {
    if (!isActive()) return;
    // Un único POST /read en vuelo por conversación: foco, intervalo, evento o
    // descarte del separador pueden coincidir y no deben duplicarlo. Si otra
    // llamada llega mientras tanto, se actualiza la versión esperada para que
    // el resultado del POST siga siendo válido frente al estado local actual.
    const inFlight = readInFlightRef.current.get(conversationId);
    if (inFlight) {
      inFlight.version = unreadVersionsRef.current.get(conversationId) ?? 0;
      return;
    }
    const track = {
      version: unreadVersionsRef.current.get(conversationId) ?? 0,
      sequence: (readRequestSequencesRef.current.get(conversationId) ?? 0) + 1,
    };
    readRequestSequencesRef.current.set(conversationId, track.sequence);
    readInFlightRef.current.set(conversationId, track);
    try {
      const result = await markMessagesAsRead(conversationId);
      if (
        readRequestSequencesRef.current.get(conversationId) === track.sequence
        && (unreadVersionsRef.current.get(conversationId) ?? 0) === track.version
      ) {
        applyReadCount(conversationId, result.unread_count);
      }
      setReadError(null);
    } catch (requestError) {
      const status = (requestError as { response?: { status?: number } })?.response?.status;
      if (status === 401) setSessionExpired(true);
      setReadError(errorMessage(requestError));
    } finally {
      if (readInFlightRef.current.get(conversationId) === track) {
        readInFlightRef.current.delete(conversationId);
      }
    }
  }, [applyReadCount, isActive]);

  // Descarta el separador de no leídos una sola vez y confirma lectura si el
  // chat sigue activo y no está archivado. El ref se limpia antes del await
  // para que eventos concurrentes no dupliquen la operación.
  const dismissUnreadSeparator = useCallback(async (conversationId: number) => {
    if (!unreadSeparatorRef.current) return;
    const currentChat = selectedChatRef.current;
    if (!currentChat || currentChat.id !== conversationId) return;
    unreadSeparatorRef.current = null;
    unreadSeparatorDismissedRef.current = true;
    unreadScrollPendingRef.current = false;
    programmaticScrollTopRef.current = null;
    setUnreadSeparator(null);
    setNewMessagesMarker(null);
    autoScrollRef.current = true;
    setAtBottom(true);
    if (!currentChat.archived_at) await confirmRead(conversationId);
  }, [confirmRead]);
  dismissUnreadSeparatorRef.current = dismissUnreadSeparator;

  // Baja al final y, si había separador de no leídos, lo descarta y confirma lectura.
  const jumpToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    scrollMessagesToBottom(behavior);
    const currentChat = selectedChatRef.current;
    if (unreadSeparatorRef.current && currentChat) {
      void dismissUnreadSeparator(currentChat.id);
    }
  }, [scrollMessagesToBottom, dismissUnreadSeparator]);

  // Carga la apertura desde el primer no leído (spec 020) si hay no leídos; si
  // `from_unread` viene vacío o falla, cae al flujo legado. Las respuestas de
  // otra carga o chat se descartan.
  const loadConversation = useCallback(async (chat: Chat, preserveGroupPanel = false) => {
    // Secuencia de cargas: cualquier respuesta que no sea la última se descarta.
    const requestId = ++loadSequenceRef.current;
    // Invalida también cargas de historial de la conversación anterior.
    earlierRequestSequenceRef.current += 1;
    // Limpia cualquier estado/ref del separador de no leídos anterior. Los
    // chats archivados usan el flujo legado aunque tengan no leídos.
    const useUnreadFlow = chat.unread_count > 0 && !chat.archived_at;
    unreadSeparatorRef.current = null;
    unreadScrollPendingRef.current = false;
    unreadSeparatorDismissedRef.current = false;
    unreadLoadingChatIdRef.current = useUnreadFlow ? chat.id : null;
    unreadLoadingRequestRef.current = useUnreadFlow ? requestId : null;
    programmaticScrollTopRef.current = null;
    setUnreadSeparator(null);
    setNewMessagesMarker(null);
    selectedChatRef.current = chat;
    setSelectedChat(chat);
    setMessages([]);
    setMessageError(null);
    setReadError(null);
    setReactionError(null);
    setPinError(null);
    setViewOnceError(null);
    viewOnceRequestRef.current += 1;
    setViewOnceRevealId(null);
    setViewOnceModal(null);
    setLoadingMessages(true);
    // Cada carga reinicia la paginación: la respuesta inicial trae los últimos 50.
    hasMoreHistoryRef.current = true;
    loadingEarlierRef.current = false;
    preserveScrollRef.current = null;
    setHasMoreHistory(true);
    setLoadingEarlier(false);
    setHistoryError(null);
    setView("chat");
    if (!preserveGroupPanel) setGroupPanelOpen(false);
    setSearch("");
    const isStale = () => (
      loadSequenceRef.current !== requestId || selectedChatRef.current?.id !== chat.id
    );
    // Sólo limpia la supresión si esta petición sigue siendo su dueña.
    const clearUnreadLoading = () => {
      if (unreadLoadingRequestRef.current === requestId) {
        unreadLoadingRequestRef.current = null;
        unreadLoadingChatIdRef.current = null;
      }
    };
    try {
      if (useUnreadFlow) {
        let unreadMessages: Message[] | null = null;
        let firstUnreadId: number | null = null;
        let context: Message[] = [];
        try {
          const firstPage = await fetchMessages(chat.id, {
            fromUnread: true,
            limit: MESSAGES_PAGE_SIZE,
          });
          if (isStale()) return;
          if (firstPage.length > 0) {
            const byId = new Map<number, Message>();
            const addPage = (page: Message[]) => {
              const sizeBefore = byId.size;
              page.forEach((message) => {
                if (!byId.has(message.id)) byId.set(message.id, message);
              });
              return byId.size > sizeBefore;
            };
            addPage(firstPage);
            let currentPage = firstPage;
            let cursor = firstPage[firstPage.length - 1].id;
            // Encadena `after_id` mientras la página venga completa y avance.
            while (currentPage.length >= MESSAGES_PAGE_SIZE) {
              const nextPage = await fetchMessages(chat.id, {
                afterId: cursor,
                limit: MESSAGES_PAGE_SIZE,
              });
              if (isStale()) return;
              if (nextPage.length === 0) break;
              const addedNew = addPage(nextPage);
              const nextCursor = nextPage[nextPage.length - 1]?.id;
              if (
                !addedNew
                || nextCursor === undefined
                || nextCursor <= cursor
              ) break;
              cursor = nextCursor;
              currentPage = nextPage;
            }
            const firstUnreadIdValue = Math.min(...Array.from(byId.keys()));
            firstUnreadId = firstUnreadIdValue;
            // Un mensaje de contexto anterior al primer no leído (si existe).
            context = await fetchMessages(chat.id, {
              beforeId: firstUnreadIdValue,
              limit: 1,
            });
            if (isStale()) return;
            unreadMessages = [...byId.values()];
          }
        } catch {
          if (isStale()) return;
          unreadMessages = null;
          firstUnreadId = null;
          context = [];
        }
        if (isStale()) return;
        if (unreadMessages && firstUnreadId !== null) {
          const ordered = uniqueMessages([...context, ...unreadMessages]);
          // Fusión funcional: conserva `message.new` recibidos durante la carga.
          setMessages((previous) => uniqueMessages([...previous, ...ordered]));
          // Sólo hay historial anterior si se obtuvo el mensaje de contexto.
          const more = context.length > 0;
          hasMoreHistoryRef.current = more;
          setHasMoreHistory(more);
          unreadSeparatorRef.current = { firstUnreadId };
          unreadLoadingChatIdRef.current = null;
          unreadLoadingRequestRef.current = null;
          unreadScrollPendingRef.current = true;
          autoScrollRef.current = false;
          setAtBottom(false);
          setUnreadSeparator({ firstUnreadId });
          setSessionExpired(false);
          // No se marca lectura al abrir mientras el separador esté activo.
          return;
        }
      }
      // Flujo legado (chat sin no leídos o fallback si `from_unread` viene vacío).
      const loaded = await fetchMessages(chat.id);
      // Otra carga más nueva o otro chat seleccionado: no tocar estado ni lectura.
      if (isStale()) return;
      setMessages(uniqueMessages(loaded));
      // Si la primera página viene incompleta no hay historial anterior.
      const more = loaded.length >= MESSAGES_PAGE_SIZE;
      hasMoreHistoryRef.current = more;
      setHasMoreHistory(more);
      clearUnreadLoading();
      applyReadCount(chat.id, 0);
      setSessionExpired(false);
      if (isActive()) await confirmRead(chat.id);
    } catch (requestError) {
      if (isStale()) return;
      const status = (requestError as { response?: { status?: number } })?.response?.status;
      if (status === 401) setSessionExpired(true);
      setMessageError(errorMessage(requestError));
    } finally {
      clearUnreadLoading();
      if (loadSequenceRef.current === requestId && selectedChatRef.current?.id === chat.id) {
        setLoadingMessages(false);
      }
    }
  }, [applyReadCount, confirmRead, isActive]);

  // Tras reconectar, pide la última página y la fusiona con lo ya cargado. No
  // reinicia páginas antiguas, no borra mensajes ni fuerza scroll al final: sólo
  // añade lo que faltaba, con el mismo orden y deduplicación. Con el separador
  // de no leídos activo usa `after_id` para no marcar lectura en backend.
  const refreshConversationMessages = useCallback(async (chat: Chat) => {
    const suppressRead = shouldSuppressAutoRead(chat.id);
    const lastKnownId = messagesRef.current[messagesRef.current.length - 1]?.id;
    const afterId = suppressRead ? lastKnownId : undefined;
    // Durante la carga inicial de no leídos aún no hay último id: no se llama
    // al GET legado (marcaría lectura) ni se invalida la carga en curso.
    if (suppressRead && afterId === undefined) return;
    const requestId = ++loadSequenceRef.current;
    try {
      const latest = afterId !== undefined
        ? await fetchMessages(chat.id, { afterId, limit: MESSAGES_PAGE_SIZE })
        : await fetchMessages(chat.id);
      if (loadSequenceRef.current !== requestId || selectedChatRef.current?.id !== chat.id) return;
      setMessages((previous) => uniqueMessages([...previous, ...latest]));
      setMessageError(null);
      setSessionExpired(false);
      if (!suppressRead && isActive()) await confirmRead(chat.id);
    } catch (requestError) {
      if (loadSequenceRef.current !== requestId || selectedChatRef.current?.id !== chat.id) return;
      const status = (requestError as { response?: { status?: number } })?.response?.status;
      if (status === 401) setSessionExpired(true);
      setMessageError(errorMessage(requestError));
    } finally {
      // Si el refresco invalida una carga completa en vuelo, también deja de
      // mostrarse su indicador de carga.
      if (loadSequenceRef.current === requestId && selectedChatRef.current?.id === chat.id) {
        setLoadingMessages(false);
      }
    }
  }, [confirmRead, isActive, shouldSuppressAutoRead]);

  const acceptTransferOffer = useCallback(async () => {
    if (!transferOffer) return;
    setTransferBusy(true); setTransferError(null); setTransferNotice(null);
    try {
      await acceptOwnershipTransfer(transferOffer.conversationId);
      const list = await loadChats();
      const updated = list?.find((chat) => chat.id === transferOffer.conversationId);
      if (updated && selectedChat?.id === updated.id) await loadConversation(updated);
      setTransferOffer(null);
      setTransferVersion((version) => version + 1);
      setTransferNotice("Ahora eres creador del grupo.");
    } catch (requestError) {
      setTransferError(errorMessage(requestError));
    } finally {
      setTransferBusy(false);
    }
  }, [transferOffer, loadChats, selectedChat?.id, loadConversation]);

  const declineTransferOffer = useCallback(async () => {
    if (!transferOffer) return;
    setTransferBusy(true); setTransferError(null); setTransferNotice(null);
    try {
      await declineOwnershipTransfer(transferOffer.conversationId);
      setTransferOffer(null);
      setTransferVersion((version) => version + 1);
      setTransferNotice("Oferta de transferencia rechazada. Los roles no cambiaron.");
    } catch (requestError) {
      setTransferError(errorMessage(requestError));
    } finally {
      setTransferBusy(false);
    }
  }, [transferOffer]);

  const reconcilePendingTransfer = useCallback(async (
    list: Chat[],
    conversationId?: number,
    expectedSequence?: number,
  ): Promise<boolean> => {
    if (!userId) return false;
    const groups = list.filter((chat) => chat.is_group && (!conversationId || chat.id === conversationId));
    if (conversationId && groups.length === 0) {
      if (expectedSequence === undefined || transferEventSequenceRef.current === expectedSequence) {
        setPendingTransferConversationIds((previous) => previous.filter((id) => id !== conversationId));
        setTransferOffer((previous) => previous?.conversationId === conversationId ? null : previous);
      }
      return true;
    }
    if (groups.length === 0) {
      if (expectedSequence === undefined || transferEventSequenceRef.current === expectedSequence) {
        setPendingTransferConversationIds([]);
        setTransferOffer(null);
      }
      return true;
    }
    const profiles = await Promise.allSettled(groups.map((chat) => fetchGroupProfile(chat.id)));
    if (expectedSequence !== undefined && transferEventSequenceRef.current !== expectedSequence) return false;
    const successfulProfiles = profiles.flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []);
    const successfulIds = new Set(successfulProfiles.map((profile) => profile.id));
    const failedIds = new Set(groups.filter((_, index) => (
      profiles[index].status === "rejected"
      || !profiles[index].value
    )).map((chat) => chat.id));
    const relevantOffers = successfulProfiles
      .map((profile) => offerFromProfile(profile, userId))
      .filter((offer): offer is TransferOffer => offer !== null);

    setPendingTransferConversationIds((previous) => {
      const next = new Set(previous);
      if (!conversationId) {
        const listedGroupIds = new Set(groups.map((chat) => chat.id));
        for (const id of next) if (!listedGroupIds.has(id)) next.delete(id);
      }
      for (const profile of successfulProfiles) {
        if (pendingTransferInvolvesUser(profile, userId)) next.add(profile.id);
        else next.delete(profile.id);
      }
      return next.size === previous.length && [...next].every((id) => previous.includes(id))
        ? previous
        : [...next].sort((first, second) => first - second);
    });

    if (relevantOffers.length > 0) {
      setTransferOffer(relevantOffers[0]);
    } else if (conversationId !== undefined && successfulIds.has(conversationId)) {
      setTransferOffer((previous) => previous?.conversationId === conversationId ? null : previous);
    } else if (!conversationId && failedIds.size === 0) {
      setTransferOffer(null);
    } else if (!conversationId) {
      setTransferOffer((previous) => (
        previous && successfulIds.has(previous.conversationId)
          ? null
          : previous
      ));
    }
    // Un resultado parcial no se trata como confirmación de los grupos que fallaron.
    return successfulProfiles.length === groups.length;
  }, [userId]);

  const applyPendingTransferProfile = useCallback((profile: GroupProfile) => {
    if (!userId) return;
    if (pendingTransferInvolvesUser(profile, userId)) {
      setPendingTransferConversationIds((previous) => previous.includes(profile.id)
        ? previous
        : [...previous, profile.id].sort((first, second) => first - second));
    } else {
      setPendingTransferConversationIds((previous) => previous.filter((id) => id !== profile.id));
    }
    const offer = offerFromProfile(profile, userId);
    if (offer) setTransferOffer(offer);
    else setTransferOffer((previous) => previous?.conversationId === profile.id ? null : previous);
  }, [userId]);

  const refreshTransferState = useCallback(async (
    conversationId: number,
    notice: string,
    refreshConversation = false,
  ) => {
    const sequence = ++transferEventSequenceRef.current;
    if (groupPanelOpen && selectedChat?.is_group && selectedChat.id === conversationId) {
      setTransferVersion((version) => version + 1);
    }
    const list = await loadChats();
    if (!list || transferEventSequenceRef.current !== sequence) return;
    if (refreshConversation && selectedChat?.id === conversationId) {
      const updated = list.find((chat) => chat.id === conversationId) ?? selectedChat;
      await loadConversation(updated, groupPanelOpen);
    }
    const reconciled = await reconcilePendingTransfer(list, conversationId, sequence);
    if (!reconciled || transferEventSequenceRef.current !== sequence) return;
    setTransferNotice(notice);
  }, [groupPanelOpen, loadChats, loadConversation, reconcilePendingTransfer, selectedChat]);

  const refreshPendingTransferProfile = useCallback(async (conversationId: number) => {
    const sequence = ++transferEventSequenceRef.current;
    if (groupPanelOpen && selectedChat?.is_group && selectedChat.id === conversationId) {
      setTransferVersion((version) => version + 1);
    }
    try {
      const profile = await fetchGroupProfile(conversationId);
      if (transferEventSequenceRef.current !== sequence) return;
      applyPendingTransferProfile(profile);
    } catch (requestError) {
      if (transferEventSequenceRef.current !== sequence) return;
      if ((requestError as { response?: { status?: number } })?.response?.status === 401) {
        setSessionExpired(true);
      }
      // Si falla la reconciliación, se conserva la oferta previamente confirmada.
      setTransferError(errorMessage(requestError));
    }
  }, [applyPendingTransferProfile, groupPanelOpen, selectedChat]);

  const hydrateInitialTransferState = useCallback(async () => {
    if (
      !userId
      || initialHydratedUserIdRef.current === userId
      || initialHydrationInProgressRef.current
    ) return;
    initialHydrationInProgressRef.current = true;
    const sequence = ++transferEventSequenceRef.current;
    try {
      const list = await loadChats();
      if (!list) return;
      if (transferEventSequenceRef.current !== sequence) {
        setTransferError("La sincronización quedó desactualizada. Vuelve a intentarlo.");
        return;
      }
      const reconciled = await reconcilePendingTransfer(list, undefined, sequence);
      if (!reconciled || transferEventSequenceRef.current !== sequence) {
        setTransferError("No se pudo actualizar el estado de las transferencias. Comprueba la conexión e inténtalo de nuevo.");
        return;
      }
      initialHydratedUserIdRef.current = userId;
      setTransferError(null);
    } finally {
      initialHydrationInProgressRef.current = false;
    }
  }, [userId, loadChats, reconcilePendingTransfer]);

  const retryInitialTransferHydration = useCallback(async () => {
    initialHydratedUserIdRef.current = null;
    await hydrateInitialTransferState();
  }, [hydrateInitialTransferState]);

  useEffect(() => {
    void hydrateInitialTransferState();
  }, [userId, hydrateInitialTransferState]);

  useEffect(() => {
    if (!selectedChat || view !== "chat") return;
    const onActive = () => {
      // Con separador de no leídos activo o cargando no se confirma lectura.
      if (shouldSuppressAutoRead(selectedChat.id)) return;
      if (isActive()) void confirmRead(selectedChat.id);
    };
    document.addEventListener("visibilitychange", onActive);
    window.addEventListener("focus", onActive);
    window.addEventListener("blur", onActive);
    const interval = window.setInterval(onActive, 30_000);
    onActive();
    return () => {
      document.removeEventListener("visibilitychange", onActive);
      window.removeEventListener("focus", onActive);
      window.removeEventListener("blur", onActive);
      window.clearInterval(interval);
    };
  }, [selectedChat?.id, view, confirmRead, isActive, shouldSuppressAutoRead]);

  const addIncomingMessage = useCallback((message: Message) => {
    if (!message?.id) return;
    // Los eventos también pasan por la allowlist: no se inserta ningún campo
    // fuera del contrato aunque el payload de Reverb venga completo.
    const normalized = safeMessage(message);
    setMessages((previous) => uniqueMessages([...previous, normalized]));
    setChats((previous) => previous.map((chat) => chat.id === normalized.conversation_id
      ? {
        ...chat,
        latest_message: {
          id: normalized.id,
          conversation_id: normalized.conversation_id,
          user_id: normalized.user_id,
          content: normalized.view_once ? "" : normalized.content,
          type: normalized.type,
          created_at: normalized.created_at,
          edited_at: normalized.edited_at ?? null,
          view_once: normalized.view_once === true,
          viewed: normalized.viewed === true,
          reactions: normalized.reactions ?? [],
          sticker: normalized.sticker ?? null,
        },
      }
      : chat));
  }, []);

  // Envío exclusivo: `sticker_id` no se combina con texto ni adjunto.
  const handleSendSticker = useCallback(async (sticker: Sticker) => {
    const chat = selectedChatRef.current;
    if (!chat || chat.archived_at || sending) return;
    if (viewOnce) {
      setComposerError("Los mensajes de una sola vez no admiten stickers.");
      return;
    }
    if (composer.trim() || selectedFile) {
      setComposerError("Para enviar un sticker, borra el texto y quita el archivo adjunto.");
      return;
    }
    setSending(true);
    setComposerError(null);
    setStickerNotice(null);
    try {
      const payload: SendMessageResponse = { sticker_id: sticker.id };
      if (replyTo) payload.reply_to_message_id = replyTo.id;
      const sentMessage = await sendMessage(chat.id, payload);
      if (sentMessage?.id) addIncomingMessage(sentMessage);
      setStickerPanelOpen(false);
      setReplyTo(null);
      setMentionAllIntent(false);
      void loadChats();
      window.requestAnimationFrame(() => textAreaRef.current?.focus());
    } catch (requestError) {
      if ((requestError as { response?: { status?: number } })?.response?.status === 401) {
        setSessionExpired(true);
      }
      setComposerError(stickerErrorMessage(
        requestError,
        "No se pudo enviar el sticker. Inténtalo de nuevo.",
        "El sticker no se puede enviar en esta conversación.",
      ));
    } finally {
      setSending(false);
    }
  }, [composer, selectedFile, sending, replyTo, addIncomingMessage, loadChats, viewOnce]);

  const startEdit = useCallback((message: Message) => {
    setEditingId(message.id);
    setEditDraft(message.content);
    setEditError(null);
    setEditSaving(false);
    setViewOnceError(null);
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
    setEditDraft("");
    setEditError(null);
    setEditSaving(false);
  }, []);

  const handleSaveEdit = useCallback(async (event: FormEvent, message: Message) => {
    event.preventDefault();
    if (editSaving) return;
    const content = editDraft.trim();
    if (!content) {
      setEditError("El mensaje no puede estar vacío.");
      return;
    }
    if (content.length > 1000) {
      setEditError("El mensaje no puede superar los 1000 caracteres.");
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const updated = await editMessage(message.id, content);
      if (updated?.id) {
        setMessages((previous) => previous.map((item) => item.id === message.id ? updated : item));
        // El último mensaje y el fijado también se actualizan (preview incluida).
        const applyEdit = (chat: Chat): Chat => {
          const nextLatest = chat.latest_message?.id === updated.id
            ? { ...chat.latest_message, content: updated.content, edited_at: updated.edited_at ?? null }
            : chat.latest_message;
          const nextPinned = chat.pinned_message?.id === updated.id ? updated : chat.pinned_message;
          if (nextLatest === chat.latest_message && nextPinned === chat.pinned_message) return chat;
          return { ...chat, latest_message: nextLatest, pinned_message: nextPinned };
        };
        setChats((previous) => previous.map(applyEdit));
        setSelectedChat((current) => (current ? applyEdit(current) : current));
      }
      setEditingId(null);
      setEditDraft("");
    } catch (requestError) {
      if ((requestError as { response?: { status?: number } })?.response?.status === 401) {
        setSessionExpired(true);
      }
      setEditError(editErrorMessage(requestError));
    } finally {
      setEditSaving(false);
    }
  }, [editDraft, editSaving]);

  const revealViewOnce = useCallback(async (message: Message) => {
    if (!message.view_once || message.viewed) return;
    if (!userId || message.user_id === userId) return;
    if (viewOnceRevealId === message.id) return;
    const requestId = ++viewOnceRequestRef.current;
    setViewOnceRevealId(message.id);
    setViewOnceError(null);
    try {
      const result = await viewOnceMessage(message.id);
      if (
        viewOnceRequestRef.current !== requestId
        || selectedChatRef.current?.id !== message.conversation_id
      ) return;
      setViewOnceModal({
        messageId: message.id,
        content: result.content,
        attachment: result.attachment,
      });
    } catch (requestError) {
      if (viewOnceRequestRef.current !== requestId) return;
      const status = (requestError as { response?: { status?: number } })?.response?.status;
      if (status === 401) setSessionExpired(true);
      if (status === 422) {
        // Ya fue visto en otro cliente: la tarjeta pasa a no interactiva.
        setMessages((previous) => previous.map((item) => (
          item.id === message.id ? { ...item, viewed: true } : item
        )));
      }
      setViewOnceError(viewOnceErrorMessage(requestError));
    } finally {
      if (viewOnceRequestRef.current === requestId) setViewOnceRevealId(null);
    }
  }, [userId, viewOnceRevealId]);

  const closeViewOnceModal = useCallback(() => {
    const current = viewOnceModalRef.current;
    if (current) {
      setMessages((previous) => previous.map((item) => (
        item.id === current.messageId ? { ...item, viewed: true } : item
      )));
    }
    viewOnceModalRef.current = null;
    setViewOnceModal(null);
  }, []);

  const updateMessageReactions = useCallback((
    messageId: number,
    update: (current: MessageReaction[]) => MessageReaction[],
  ) => {
    setMessages((previous) => previous.map((message) => (
      message.id === messageId
        ? { ...message, reactions: update(message.reactions ?? []) }
        : message
    )));
  }, []);

  // Actualización optimista con rollback. El backend es la fuente de verdad:
  // la respuesta REST o el evento `message.reaction` reconcilian el agregado.
  const handleReaction = useCallback(async (message: Message, emoji: ReactionEmoji) => {
    if (selectedChatRef.current?.archived_at) return;
    if (reactionBusyRef.current.has(message.id)) return;

    const previous = message.reactions ?? [];
    const removing = previous.some((reaction) => reaction.reacted_by_me && reaction.emoji === emoji);

    reactionBusyRef.current.add(message.id);
    setReactionBusyIds((current) => new Set(current).add(message.id));
    setReactionError(null);
    updateMessageReactions(message.id, () => toggleReactionOptimistically(previous, emoji));

    try {
      const response = removing
        ? await removeMessageReaction(message.id)
        : await addMessageReaction(message.id, emoji);
      updateMessageReactions(message.id, () => response.reactions);
    } catch (requestError) {
      updateMessageReactions(message.id, () => previous);
      const status = (requestError as { response?: { status?: number } })?.response?.status;
      if (status === 401) setSessionExpired(true);
      setReactionError("No se pudo guardar tu reacción. Inténtalo de nuevo.");
    } finally {
      reactionBusyRef.current.delete(message.id);
      setReactionBusyIds((current) => {
        const next = new Set(current);
        next.delete(message.id);
        return next;
      });
    }
  }, [updateMessageReactions]);

  // El backend es la fuente de verdad del fijado (spec 008): sólo se refleja su
  // respuesta en la lista y en la conversación abierta, sin tocar contadores.
  const applyPinnedMessage = useCallback((conversationId: number, pinned: Message | null) => {
    setChats((previous) => previous.map((chat) => chat.id === conversationId
      ? { ...chat, pinned_message: pinned }
      : chat));
    setSelectedChat((current) => current?.id === conversationId
      ? { ...current, pinned_message: pinned }
      : current);
  }, []);

  const handlePin = useCallback(async (message: Message) => {
    const chat = selectedChatRef.current;
    if (!chat || chat.archived_at || pinBusy) return;
    if (!canPinMessages(chat, userId)) return;
    // Si el mensaje ya es el fijado, la misma acción lo quita.
    const removing = chat.pinned_message?.id === message.id;
    setPinBusy(true);
    setPinError(null);
    try {
      const result = removing
        ? await unpinMessage(chat.id)
        : await pinMessage(chat.id, message.id);
      if (selectedChatRef.current?.id !== chat.id) return;
      applyPinnedMessage(chat.id, result.pinned);
    } catch (requestError) {
      const status = (requestError as { response?: { status?: number } })?.response?.status;
      if (status === 401) setSessionExpired(true);
      setPinError(status === 403
        ? "No tienes permiso para fijar mensajes en esta conversación."
        : "No se pudo actualizar el mensaje fijado. Inténtalo de nuevo.");
    } finally {
      setPinBusy(false);
    }
  }, [applyPinnedMessage, pinBusy, userId]);

  // Borrado sólo para mi lista (spec 009). Se confirma antes de llamar; si la
  // petición falla se conserva la conversación y se muestra el error.
  const handleDeleteConversation = useCallback(async () => {
    const chat = selectedChatRef.current;
    if (!chat || deleteBusy) return;
    const confirmed = window.confirm("¿Eliminar esta conversación de tu lista? Los demás participantes seguirán viéndola");
    if (!confirmed) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteConversation(chat.id);
      // Sólo desaparece de mi lista: el backend conserva el historial ajeno y
      // el chat reaparece si llega un mensaje nuevo.
      setChats((previous) => previous.filter((item) => item.id !== chat.id));
      setPendingTransferConversationIds((previous) => previous.filter((id) => id !== chat.id));
      setTransferOffer((previous) => (previous?.conversationId === chat.id ? null : previous));
      selectedChatRef.current = null;
      setSelectedChat(null);
      setMessages([]);
      setLoadingMessages(false);
      setLoadingEarlier(false);
      setMessageError(null);
      setReadError(null);
      setReactionError(null);
      setPinError(null);
      setComposerError(null);
      setHistoryError(null);
      setDownloadingError(null);
      setViewOnceError(null);
      setViewOnce(false);
      setEditingId(null);
      setEditDraft("");
      setEditError(null);
      viewOnceRequestRef.current += 1;
      setViewOnceModal(null);
      setReplyTo(null);
      setGroupPanelOpen(false);
      setStickerPanelOpen(false);
      setStickerCreateOpen(false);
      setStickerNotice(null);
      clearSelectedFile();
      setView("chat");
    } catch (requestError) {
      const status = (requestError as { response?: { status?: number } })?.response?.status;
      if (status === 401) setSessionExpired(true);
      setDeleteError(deleteErrorMessage(requestError));
    } finally {
      setDeleteBusy(false);
    }
  }, [clearSelectedFile, deleteBusy]);

  // Atajo de ratón: doble clic en la burbuja abre «Responder». Se ignora en
  // controles interactivos y en grupos archivados. No se mira la selección de
  // texto porque el propio doble clic selecciona una palabra en el navegador.
  const handleBubbleDoubleClick = (
    event: ReactMouseEvent<HTMLDivElement>,
    message: Message,
  ) => {
    if (selectedChat?.archived_at) return;
    const target = event.target;
    if (target instanceof Element && target.closest('button, a, audio, input, textarea, select, [role="button"]')) return;
    setReplyTo(message);
    textAreaRef.current?.focus();
  };

  useEffect(() => {
    if (!echo || !userId) return;
    const connection = echo.connector.pusher.connection;
    const onConnected = () => {
      setConnected(true);
      const sequence = ++transferEventSequenceRef.current;
      if (groupPanelOpen && selectedChat?.is_group) {
        // El GET de grupo reconcilia roles y ofertas que pudieron cambiar offline.
        setTransferVersion((version) => version + 1);
      }
      void (async () => {
        const list = await loadChats();
        // Se lee la selección actual (no la del cierre del efecto) para no
        // refrescar una conversación que la persona ya abandonó.
        const currentConversation = selectedChatRef.current;
        if (list && currentConversation) {
          const refreshedSelected = list.find((chat) => chat.id === currentConversation.id);
          if (refreshedSelected) void refreshConversationMessages(refreshedSelected);
        }
        // Al reconectar, la oferta pendiente se reconcilia con el backend.
        if (list && await reconcilePendingTransfer(list, undefined, sequence)) {
          initialHydratedUserIdRef.current = userId;
          setTransferError(null);
        }
      })();
    };
    // Sin WebSocket no se inventa presencia: se vuelve al respaldo REST hasta
    // que el canal de presencia confirme de nuevo con `here`.
    const onDisconnected = () => {
      setConnected(false);
      setPresenceReady(false);
      setOnlineUserIds(new Set());
    };
    const onError = () => {
      setConnected(false);
      setPresenceReady(false);
      setOnlineUserIds(new Set());
    };
    connection.bind("connected", onConnected);
    connection.bind("disconnected", onDisconnected);
    connection.bind("error", onError);
    setConnected(connection.state === "connected");

    const personalChannel = echo.private(`user.${userId}`);
    const onNewMessage = (event: { message?: Message; conversation_id?: number; unread_count?: number }) => {
      const conversationId = Number(event.conversation_id ?? event.message?.conversation_id);
      if (!conversationId) return;
      if (event.message && selectedChat?.id === conversationId) {
        const incoming = event.message;
        addIncomingMessage(incoming);
        if (incoming.user_id !== userId && !autoScrollRef.current && !unreadSeparatorRef.current) {
          setNewMessagesMarker((previous) => previous
            ? { ...previous, count: previous.count + 1 }
            : { messageId: incoming.id, count: 1 });
        }
        if (isActive() && !shouldSuppressAutoRead(conversationId)) void confirmRead(conversationId);
      }
      // Las menciones personales o globales suenan con el tono largo aunque se
      // esté leyendo ese chat; el resto usa el tono normal sólo fuera del chat
      // activo. Los mensajes propios nunca suenan.
      const readingThisChat = selectedChat?.id === conversationId && isActive();
      const ownMessage = event.message?.user_id === userId;
      const mentionedMe = Boolean(event.message?.mentions?.some((mention) => mention.id === userId));
      const mentionAll = event.message?.mention_all === true;
      if (!ownMessage) {
        if (mentionedMe || mentionAll) playMentionSound();
        else if (!readingThisChat) playNotificationSound();
      }
      if (typeof event.unread_count === "number") applyReadCount(conversationId, event.unread_count);
      void loadChats();
    };
    const onMessageRead = (event: { conversation_id: number; user_id: number; unread_count: number }) => {
      if (event.user_id === userId && Number.isFinite(event.unread_count)) {
        applyReadCount(event.conversation_id, event.unread_count);
      }
    };
    const onTransferOffered = (event: { conversation_id: number }) => {
      const conversationId = Number(event.conversation_id);
      if (!Number.isInteger(conversationId) || conversationId <= 0) return;
      setTransferNotice(null);
      setTransferError(null);
      setPendingTransferConversationIds((previous) => previous.includes(conversationId)
        ? previous
        : [...previous, conversationId].sort((first, second) => first - second));
      void refreshPendingTransferProfile(conversationId);
    };
    const onTransferCancelled = (event: { conversation_id: number }) => {
      void refreshTransferState(
        Number(event.conversation_id),
        "Se actualizó el estado de transferencia y se comprobó la oferta vigente.",
      );
    };
    const onTransferDeclined = (event: { conversation_id: number }) => {
      void refreshTransferState(
        Number(event.conversation_id),
        "Se actualizó el estado de transferencia y se comprobó la oferta vigente.",
      );
    };
    personalChannel.listen(".message.new", onNewMessage);
    personalChannel.listen(".message.read", onMessageRead);
    personalChannel.listen(".ownership.transfer.offered", onTransferOffered);
    personalChannel.listen(".ownership.transfer.cancelled", onTransferCancelled);
    personalChannel.listen(".ownership.transfer.declined", onTransferDeclined);

    const conversationChannels = new Map<number, ReturnType<typeof echo.private>>();
    if (selectedChat) {
      const channel = echo.private(`conversation.${selectedChat.id}`);
      conversationChannels.set(selectedChat.id, channel);
      channel.listen(".message.sent", (event: { message?: Message }) => {
        if (event.message?.conversation_id === selectedChat.id) addIncomingMessage(event.message);
      });
      channel.listen(".message.reaction", (event: {
        conversation_id?: number;
        message_id?: number;
        user_id?: number;
        emoji?: unknown;
        reactions?: unknown;
      }) => {
        if (Number(event.conversation_id) !== selectedChat.id) return;
        const messageId = Number(event.message_id);
        if (!Number.isInteger(messageId)) return;
        setMessages((previous) => previous.map((message) => (
          message.id === messageId
            ? { ...message, reactions: applyReactionEvent(message.reactions, event, userId) }
            : message
        )));
      });
      // El evento sólo trae ids: si el mensaje ya está cargado se usa tal cual y
      // no se recarga nada; si no, se reconcilia la lista para obtener el
      // `pinned_message` serializado. Nunca se mueve el scroll ni el contador.
      channel.listen(".message.pinned", (event: {
        conversation_id?: number;
        message_id?: number;
        pinned_by?: number;
      }) => {
        if (Number(event.conversation_id) !== selectedChat.id) return;
        const messageId = Number(event.message_id);
        if (!Number.isInteger(messageId)) return;
        const loaded = messagesRef.current.find((message) => message.id === messageId);
        if (loaded) applyPinnedMessage(selectedChat.id, loaded);
        else void loadChats();
      });
      // La vista previa llega tras el trabajo asíncrono del backend (spec 011).
      // Se ignoran eventos de otras conversaciones o de mensajes no cargados.
      channel.listen(".message.preview", (event: {
        conversation_id?: number;
        message_id?: number;
        link_preview?: unknown;
      }) => {
        if (Number(event.conversation_id) !== selectedChat.id) return;
        const messageId = Number(event.message_id);
        if (!Number.isInteger(messageId) || messageId <= 0) return;
        const linkPreview = normalizeLinkPreview(event.link_preview);
        setMessages((previous) => previous.map((message) => (
          message.id === messageId ? { ...message, link_preview: linkPreview } : message
        )));
      });
      channel.listen(".message.unpinned", (event: {
        conversation_id?: number;
        message_id?: number;
        pinned_by?: number;
      }) => {
        if (Number(event.conversation_id) !== selectedChat.id) return;
        applyPinnedMessage(selectedChat.id, null);
      });
      // Edición de un mensaje de texto (spec 017): actualiza los mensajes ya
      // cargados del chat activo sin recargar historial. Los view-once nunca
      // aceptan contenido por evento.
      channel.listen(".message.edited", (event: {
        conversation_id?: number;
        message_id?: number;
        content?: unknown;
        edited_at?: unknown;
      }) => {
        if (Number(event.conversation_id) !== selectedChat.id) return;
        const messageId = Number(event.message_id);
        if (!Number.isInteger(messageId) || typeof event.content !== "string") return;
        const editedAt = typeof event.edited_at === "string" ? event.edited_at : null;
        setMessages((previous) => previous.map((message) => (
          message.id === messageId && !message.view_once
            ? { ...message, content: event.content as string, edited_at: editedAt }
            : message
        )));
        const applyEditedPreview = (chat: Chat): Chat => (
          chat.latest_message?.id === messageId
            ? { ...chat, latest_message: { ...chat.latest_message, content: event.content as string, edited_at: editedAt } }
            : chat
        );
        setChats((previous) => previous.map(applyEditedPreview));
        setSelectedChat((current) => (current ? applyEditedPreview(current) : current));
      });
      // Aviso de visualización: para el autor marca «Visto» en su tarjeta. El
      // evento no identifica al lector, así que no se aplica a mensajes ajenos
      // (ocultaría a otros destinatarios un view-once que aún no abrieron).
      channel.listen(".message.viewed", (event: {
        conversation_id?: number;
        message_id?: number;
      }) => {
        if (Number(event.conversation_id) !== selectedChat.id) return;
        const messageId = Number(event.message_id);
        if (!Number.isInteger(messageId)) return;
        setMessages((previous) => previous.map((message) => (
          message.id === messageId && message.user_id === userId
            ? { ...message, viewed: true }
            : message
        )));
      });
    }

    const pendingConversationIds = new Set([
      ...pendingTransferConversationIds,
      ...(selectedChat ? [selectedChat.id] : []),
    ]);
    for (const conversationId of pendingConversationIds) {
      let channel = conversationChannels.get(conversationId);
      if (!channel) {
        channel = echo.private(`conversation.${conversationId}`);
        conversationChannels.set(conversationId, channel);
      }
      channel.listen(".ownership.transfer.accepted", (event: { conversation_id: number }) => {
        if (Number(event.conversation_id) !== conversationId) return;
        void refreshTransferState(
          conversationId,
          "La propiedad del grupo cambió. Los roles ya están actualizados.",
          true,
        );
      });
      if (pendingTransferConversationIds.includes(conversationId)) {
        channel.subscribed(() => {
          // La confirmación del handshake cierra la ventana entre el GET inicial y la suscripción al canal.
          void refreshPendingTransferProfile(conversationId);
        });
      }
    }

    return () => {
      personalChannel.stopListening(".message.new");
      personalChannel.stopListening(".message.read");
      personalChannel.stopListening(".ownership.transfer.offered");
      personalChannel.stopListening(".ownership.transfer.cancelled");
      personalChannel.stopListening(".ownership.transfer.declined");
      echo.leave(`user.${userId}`);
      for (const [conversationId, channel] of conversationChannels) {
        if (selectedChat?.id === conversationId) {
          channel.stopListening(".message.sent");
          channel.stopListening(".message.reaction");
          channel.stopListening(".message.pinned");
          channel.stopListening(".message.unpinned");
          channel.stopListening(".message.preview");
          channel.stopListening(".message.edited");
          channel.stopListening(".message.viewed");
        }
        channel.stopListening(".ownership.transfer.accepted");
        echo.leave(`conversation.${conversationId}`);
      }
      connection.unbind("connected", onConnected);
      connection.unbind("disconnected", onDisconnected);
      connection.unbind("error", onError);
    };
  }, [echo, userId, selectedChat?.id, selectedChat, pendingTransferConversationIds, groupPanelOpen, applyReadCount, addIncomingMessage, confirmRead, isActive, shouldSuppressAutoRead, loadChats, refreshConversationMessages, reconcilePendingTransfer, refreshPendingTransferProfile, refreshTransferState, applyPinnedMessage]);

  useEffect(() => {
    const unread = chats.reduce((total, chat) => total + Math.max(0, chat.unread_count), 0);
    document.title = unread ? `NexoChat (${unread})` : "NexoChat";
    return () => { document.title = "NexoChat"; };
  }, [chats]);

  useEffect(() => {
    if (!newGroupOpen) return;
    groupNameInputRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setNewGroupOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [newGroupOpen]);

  useEffect(() => {
    if (!emojiOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !emojiPanelRef.current?.contains(event.target)) setEmojiOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setEmojiOpen(false); };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [emojiOpen]);

  useEffect(() => {
    if (!stickerPanelOpen) return;
    void loadStickerLibrary();
  }, [stickerPanelOpen, loadStickerLibrary]);

  // El panel se cierra al pulsar fuera o con Escape; mientras el modal de
  // creación está abierto esos gestos pertenecen al modal.
  useEffect(() => {
    if (!stickerPanelOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (stickerCreateOpen) return;
      if (event.target instanceof Node && stickerPanelRef.current?.contains(event.target)) return;
      setStickerPanelOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || stickerCreateOpen) return;
      closeStickerPanel(true);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [stickerPanelOpen, stickerCreateOpen, closeStickerPanel]);

  // Escape global (spec 008): cada overlay conserva su propio Escape; sólo se
  // cierra la conversación cuando no hay ninguno abierto ni una respuesta
  // citada en curso. En la vista de perfil, Escape vuelve a los chats.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (view === "profile") {
        setView("chat");
        return;
      }
      if (view !== "chat") return;
      if (newGroupOpen || groupPanelOpen || emojiOpen || stickerPanelOpen || stickerCreateOpen || mentionTrigger || reactionPickerOpen) return;
      if (editingId !== null || viewOnceModal !== null) return;
      if (replyTo) return;
      if (!selectedChatRef.current) return;
      selectedChatRef.current = null;
      setSelectedChat(null);
      setMessages([]);
      setMessageError(null);
      setPinError(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [view, newGroupOpen, groupPanelOpen, emojiOpen, stickerPanelOpen, stickerCreateOpen, mentionTrigger, reactionPickerOpen, editingId, viewOnceModal, replyTo]);

  const directChatFor = useCallback((personId: number) => chats.find((chat) => !chat.is_group && chat.participants.some((participant) => participant.id === personId)), [chats]);

  const selectPerson = async (person: UserSearchResult) => {
    const existing = directChatFor(person.id);
    if (existing) { await loadConversation(existing); return; }
    if (!userId) return;
    setSearching(true);
    setSearchError(null);
    try {
      // La lista oculta conversaciones vacías, así que abrimos directamente la
      // conversación creada por el backend; aparecerá en la lista al primer mensaje.
      const created = await createChat([person.id, userId]);
      setSearch("");
      await loadConversation(created);
      void loadChats();
    } catch (requestError) {
      setSearchError(errorMessage(requestError));
    } finally { setSearching(false); }
  };

  const toggleGroupSelection = (personId: number) => {
    setGroupSelection((previous) => previous.includes(personId)
      ? previous.filter((id) => id !== personId)
      : previous.length < 99 ? [...new Set([...previous, personId])] : previous);
    setGroupCreateError(null);
  };

  const createGroup = async (event: FormEvent) => {
    event.preventDefault();
    if (groupSelection.length === 0 || !groupName.trim()) {
      setGroupCreateError("Escribe un nombre y selecciona al menos a otra persona.");
      return;
    }
    if (groupSelection.length > 99) {
      setGroupCreateError("Un grupo admite hasta 100 participantes, incluido el creador.");
      return;
    }
    setGroupCreating(true); setGroupCreateError(null);
    try {
      const created = await createChat([...new Set(groupSelection)], groupName.trim(), true);
      const updatedChats = await fetchChats();
      setChats(updatedChats);
      const group = updatedChats.find((chat) => chat.id === created.id) ?? created;
      setNewGroupOpen(false); setGroupName(""); setGroupQuery(""); setGroupSelection([]); setGroupResults([]);
      await loadConversation(group);
    } catch (requestError) { setGroupCreateError(errorMessage(requestError)); }
    finally { setGroupCreating(false); }
  };

  const handleSend = async (event?: FormEvent) => {
    event?.preventDefault();
    if (sending) return;
    if (!selectedChat || selectedChat.archived_at || (!composer.trim() && !selectedFile)) return;
    const text = composer.trim();
    // View-once sólo admite texto y/o una imagen JPEG, PNG o WebP (spec 017).
    if (viewOnce && selectedFile && !VIEW_ONCE_IMAGE_MIMES.has(selectedFile.type)) {
      setComposerError("Los mensajes de una sola vez sólo permiten texto o una imagen JPEG, PNG o WebP.");
      return;
    }
    const activeGroup = selectedChat.is_group && !selectedChat.archived_at;
    const mentionIds = selectedChat.is_group ? mentionIdsStillPresent(text, selectedMentions) : [];
    const mentionAll = Boolean(activeGroup && mentionAllIntent && textContainsMentionAllToken(text));
    const uploadMentions = mentionIds.length ? mentionIds : undefined;
    setSending(true); setComposerError(null); setUploadProgress(selectedFile ? 0 : null);
    try {
      let sentMessage: Message;
      if (selectedFile) {
        if (mentionAll) {
          sentMessage = viewOnce
            ? await uploadMessageAttachment(
              selectedChat.id,
              selectedFile,
              text,
              replyTo?.id,
              setUploadProgress,
              uploadMentions,
              true,
              true,
            )
            : await uploadMessageAttachment(
              selectedChat.id,
              selectedFile,
              text,
              replyTo?.id,
              setUploadProgress,
              uploadMentions,
              false,
              true,
            );
        } else {
          sentMessage = viewOnce
            ? await uploadMessageAttachment(
              selectedChat.id,
              selectedFile,
              text,
              replyTo?.id,
              setUploadProgress,
              uploadMentions,
              true,
            )
            : await uploadMessageAttachment(
              selectedChat.id,
              selectedFile,
              text,
              replyTo?.id,
              setUploadProgress,
              uploadMentions,
            );
        }
      } else {
        const payload: SendMessageResponse = { content: text, type: "text" };
        if (replyTo) payload.reply_to_message_id = replyTo.id;
        if (mentionIds.length) payload.mentions = mentionIds;
        if (mentionAll) payload.mention_all = true;
        if (viewOnce) payload.view_once = true;
        sentMessage = await sendMessage(selectedChat.id, payload);
      }
      if (sentMessage?.id) addIncomingMessage(sentMessage);
      setComposer(""); setSelectedFile(null); setReplyTo(null); setUploadProgress(null);
      setSelectedMentions([]); setMentionAllIntent(false); setMentionTrigger(null);
      if (viewOnce) setViewOnce(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      // Al primer mensaje el chat deja de estar vacío y debe aparecer en la lista.
      void loadChats();
    } catch (requestError) {
      setComposerError(errorMessage(requestError));
      setUploadProgress(null);
    } finally {
      setSending(false);
      // Mantener el foco en el composer tras Enter (antes se perdía al deshabilitarlo).
      window.requestAnimationFrame(() => textAreaRef.current?.focus());
    }
  };

  const handleSendAudio = async (file: File) => {
    if (!selectedChat || selectedChat.archived_at) {
      throw new Error("No se puede enviar audio en esta conversación.");
    }
    if (viewOnce) {
      setComposerError("Los mensajes de una sola vez sólo permiten texto o una imagen.");
      throw new Error("Los mensajes de una sola vez sólo permiten texto o una imagen.");
    }
    const text = composer.trim();
    const activeGroup = selectedChat.is_group && !selectedChat.archived_at;
    const mentionIds = selectedChat.is_group ? mentionIdsStillPresent(text, selectedMentions) : [];
    const mentionAll = Boolean(activeGroup && mentionAllIntent && textContainsMentionAllToken(text));
    const uploadMentions = mentionIds.length ? mentionIds : undefined;
    setSending(true);
    setComposerError(null);
    setUploadProgress(0);
    setDownloadingError(null);
    try {
      const sentMessage = mentionAll
        ? await uploadMessageAttachment(
          selectedChat.id,
          file,
          text,
          replyTo?.id,
          setUploadProgress,
          uploadMentions,
          false,
          true,
        )
        : await uploadMessageAttachment(
          selectedChat.id,
          file,
          text,
          replyTo?.id,
          setUploadProgress,
          uploadMentions,
        );
      if (sentMessage?.id) addIncomingMessage(sentMessage);
      setComposer("");
      setReplyTo(null);
      setUploadProgress(null);
      setSelectedMentions([]);
      setMentionAllIntent(false);
      setMentionTrigger(null);
      void loadChats();
    } catch (requestError) {
      setComposerError(errorMessage(requestError));
      setUploadProgress(null);
      throw requestError;
    } finally {
      setSending(false);
    }
  };

  // Reemplaza un rango concreto del composer y devuelve el cursor al final del
  // texto insertado. Usa el valor actual del textarea (puede ir por delante del
  // estado por la escritura rápida) para no perder caracteres.
  const replaceComposerRange = (start: number, end: number, text: string) => {
    const input = textAreaRef.current;
    const base = input?.value ?? composer;
    const safeStart = Math.max(0, Math.min(start, base.length));
    const safeEnd = Math.max(safeStart, Math.min(end, base.length));
    pendingComposerCaretRef.current = safeStart + text.length;
    setComposer(`${base.slice(0, safeStart)}${text}${base.slice(safeEnd)}`);
  };

  // Inserta texto en el cursor. Se usa para emojis y para el salto de línea de
  // Alt+Enter, que algunos navegadores no aplican por sí mismos.
  const insertComposerText = (text: string) => {
    const input = textAreaRef.current;
    const start = input?.selectionStart ?? composer.length;
    const end = input?.selectionEnd ?? start;
    replaceComposerRange(start, end, text);
  };

  const updateMentionTrigger = (value: string, cursor: number | null) => {
    if (!selectedChat?.is_group || selectedChat.archived_at) {
      setMentionTrigger(null);
      return;
    }
    const nextTrigger = mentionTriggerAt(value, cursor ?? value.length);
    setMentionTrigger(nextTrigger);
    if (nextTrigger) setMentionActiveIndex(0);
  };

  const selectMention = (candidate: MentionCandidate | undefined) => {
    if (!mentionTrigger || !candidate) return;
    if (candidate.kind === "all") {
      replaceComposerRange(mentionTrigger.start, mentionTrigger.end, "@todos ");
      setMentionAllIntent(true);
    } else {
      const person = candidate.person;
      replaceComposerRange(mentionTrigger.start, mentionTrigger.end, `@${person.name} `);
      setSelectedMentions((previous) => {
        const withoutPerson = previous.filter((mention) => mention.id !== person.id);
        return [...withoutPerson, { id: person.id, name: person.name }];
      });
    }
    setMentionTrigger(null);
    setMentionActiveIndex(0);
  };

  const handleComposerChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;
    setComposer(value);
    updateMentionTrigger(value, event.target.selectionStart);
  };

  // Enter envía; Alt+Enter inserta un salto de línea (comportamiento habitual
  // de mensajería). Con el autocompletado abierto, flechas y Tab navegan/confirman
  // y Enter selecciona. Se ignora durante la composición de IME.
  const handleComposerKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionListOpen) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setMentionActiveIndex((index) => (index + 1) % mentionCandidates.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setMentionActiveIndex((index) => (index - 1 + mentionCandidates.length) % mentionCandidates.length);
        return;
      }
      if ((event.key === "Enter" || event.key === "Tab") && !event.nativeEvent.isComposing) {
        // Tab confirma la persona resaltada sin mover el foco fuera del composer.
        event.preventDefault();
        selectMention(mentionCandidates[activeMentionIndex]);
        return;
      }
    }
    if (event.key === "Escape" && mentionTrigger) {
      event.preventDefault();
      setMentionTrigger(null);
      return;
    }
    // Tab con la lista cerrada (o sin coincidencias) cierra y deja avanzar el foco.
    if (event.key === "Tab" && mentionTrigger) {
      setMentionTrigger(null);
      return;
    }
    const isEnter = event.key === "Enter" || event.code === "Enter" || event.keyCode === 13;
    if (!isEnter || event.nativeEvent.isComposing) return;
    if (event.altKey || event.shiftKey) {
      // Salto de línea explícito: Alt+Enter (o Shift+Enter) no dependen de la
      // acción por defecto del navegador, que varía entre plataformas.
      event.preventDefault();
      insertComposerText("\n");
      return;
    }
    event.preventDefault();
    if (sending) return;
    void handleSend();
  };

  const chooseAttachment = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const issue = validateAttachment(file);
    if (issue) { setComposerError(issue); event.target.value = ""; return; }
    setComposerError(null);
    setSelectedFile(file);
  };

  // Pegar una imagen del portapapeles la adjunta como único archivo. Si el
  // portapapeles no trae imagen no se intercepta: el texto se pega normal.
  const handleComposerPaste = (event: ReactClipboardEvent<HTMLTextAreaElement>) => {
    if (selectedChat?.archived_at) return;
    const clipboard = event.clipboardData;
    let imageFile: File | null = null;
    if (clipboard?.items) {
      for (const item of Array.from(clipboard.items)) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const candidate = item.getAsFile();
          if (candidate) { imageFile = candidate; break; }
        }
      }
    }
    if (!imageFile && clipboard?.files) {
      imageFile = Array.from(clipboard.files).find((file) => file.type.startsWith("image/")) ?? null;
    }
    if (!imageFile) return;
    // Hay una imagen: se evita pegar datos binarios/HTML dentro del textarea.
    event.preventDefault();
    // Mientras se envía no se acepta otro adjunto.
    if (sending) return;
    // Un adjunto por mensaje: se avisa en lugar de ignorar la imagen en silencio.
    if (selectedFile) {
      setComposerError("Ya hay un archivo adjunto; quítalo para pegar otro");
      return;
    }
    const namedFile = withDerivedAttachmentName(imageFile);
    const issue = validateAttachment(namedFile);
    if (issue) { setComposerError(issue); return; }
    setComposerError(null);
    setSelectedFile(namedFile);
  };

  const insertEmoji = (emoji: string) => {
    insertComposerText(emoji);
    setEmojiOpen(false);
  };

  const downloadAttachment = async (message: Message) => {
    setDownloadingId(message.id); setDownloadingError(null);
    try {
      const blob = await downloadMessageAttachment(message.id);
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      // Nombre original del adjunto; si el backend no lo envía, un fallback seguro.
      anchor.download = message.attachment?.name?.trim() || "archivo";
      anchor.rel = "noopener noreferrer";
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (requestError) { setDownloadingError(errorMessage(requestError)); }
    finally { setDownloadingId(null); }
  };

  const moveToMessage = (messageId: number) => {
    document.getElementById(`message-${messageId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const selectedIds = useMemo(() => new Set(groupSelection), [groupSelection]);
  // Sólo grupos activos: opción global @todos para cualquier miembro y
  // miembros distintos del autor, filtrados por prefijo.
  const mentionCandidates = useMemo<MentionCandidate[]>(() => {
    if (!selectedChat?.is_group || selectedChat.archived_at || !mentionTrigger) return [];
    const query = mentionTrigger.query.toLocaleLowerCase("es");
    const normalizedQuery = normalizeMentionQuery(mentionTrigger.query);
    const people: MentionCandidate[] = selectedChat.participants
      .filter((person) => person.id !== userId)
      .filter((person) => person.name.toLocaleLowerCase("es").startsWith(query))
      .slice(0, 8)
      .map((person) => ({ kind: "person" as const, person }));
    return "todos".startsWith(normalizedQuery)
      ? [{ kind: "all" as const }, ...people]
      : people;
  }, [selectedChat, userId, mentionTrigger]);
  const mentionListOpen = Boolean(mentionTrigger && mentionCandidates.length > 0);
  const activeMentionIndex = mentionCandidates.length
    ? Math.min(mentionActiveIndex, mentionCandidates.length - 1)
    : 0;
  const currentTitle = selectedChat?.name ?? selectedChat?.participants.find((person) => person.id !== userId)?.name ?? "Conversación";
  const archived = Boolean(selectedChat?.archived_at);
  // Franja de fijado y permisos de la conversación abierta.
  const pinnedMessage = selectedChat?.pinned_message ?? null;
  const pinnedMessageId = pinnedMessage?.id ?? null;
  const pinnedAuthor = pinnedMessage?.user?.name ?? "Participante";
  const pinnedExcerpt = pinnedMessage
    ? (pinnedMessage.view_once
      ? "Mensaje de una sola vez"
      : pinnedMessage.sticker
        ? "Sticker"
        : (pinnedMessage.content?.trim() || pinnedMessage.attachment?.name || "Archivo adjunto"))
    : "";
  const canPin = canPinMessages(selectedChat, userId);
  // Se evalúa en cada render; el timeout de vencimiento fuerza renders para que
  // «Editar» desaparezca en cuanto se cumplen los 5 minutos.
  const editNow = Date.now();

  if (view === "profile") return <ProfileView onBack={() => setView("chat")} onLogout={onLogout} />;

  return (
    <main className="flex h-[100dvh] min-h-0 overflow-hidden bg-background">
      <aside className={`w-full flex-col border-r border-border/70 bg-card md:flex md:w-80 md:flex-shrink-0 ${selectedChat ? "hidden" : "flex"}`} aria-label="Conversaciones">
        <header className="space-y-4 border-b border-border/60 px-4 pb-4 pt-5">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10">
              <AppIcon name="home" className="h-7 w-7" />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold leading-tight">NexoChat</h1>
              <span className="mt-0.5 inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">Mensajería privada</span>
            </div>
          </div>
          <div className="flex items-center justify-around gap-1 rounded-full border border-border/70 bg-muted/40 p-1">
            <ThemeToggle className="h-9 w-9 rounded-full" />
            <Button type="button" variant="ghost" size="icon" className="h-9 w-9 rounded-full" onClick={toggleSound} aria-pressed={soundEnabled} aria-label={soundEnabled ? "Silenciar sonido de notificaciones" : "Activar sonido de notificaciones"}>
              <span className="relative inline-flex">
                <AppIcon name="notificacion" className={`h-5 w-5 ${soundEnabled ? "" : "opacity-50"}`} />
                {!soundEnabled && <span aria-hidden="true" className="absolute left-1/2 top-1/2 h-[2px] w-6 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded bg-current" />}
              </span>
            </Button>
            <Button type="button" variant="ghost" size="icon" className="h-9 w-9 rounded-full" onClick={() => { setNewGroupOpen(true); setGroupCreateError(null); }} aria-label="Nuevo grupo"><AppIcon name="grupo" className="h-5 w-5" /></Button>
            <Button type="button" variant="ghost" size="icon" className="h-9 w-9 rounded-full" onClick={() => setView("profile")} aria-label="Abrir perfil"><AppIcon name="perfil" className="h-5 w-5" /></Button>
          </div>
          <div>
            <label className="sr-only" htmlFor="chat-search">Buscar personas por nombre o correo</label>
            <div className="relative">
              <AppIcon name="buscar" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
              <Input id="chat-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar personas o mensajes…" className="h-10 rounded-full border-border/70 bg-muted/40 pl-9" autoComplete="off" />
            </div>
            <p className="sr-only">La búsqueda acepta nombre o correo. En resultados sólo se muestra el nombre, la foto y el estado.</p>
          </div>
        </header>
        {!connected && <p role="status" className="border-b bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">Sin conexión en tiempo real. Se actualizará al reconectar.</p>}
        {search.trim() ? <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2" aria-live="polite">
          {searching && <p role="status" className="p-3 text-sm text-muted-foreground">Buscando…</p>}
          {searchError && <div className="p-3"><p role="alert" className="text-sm">{searchError}</p><Button variant="link" onClick={() => retryOrLogin(() => setSearch(`${search} `))}>Reintentar búsqueda</Button></div>}
          {!searching && !searchError && searchResults.length === 0 && <p className="p-3 text-sm text-muted-foreground">No encontramos personas con esa búsqueda.</p>}
          <ul className="divide-y divide-border/50">{searchResults.map((person) => <li key={person.id}><button type="button" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-muted/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => void selectPerson(person)}>
            <ProtectedAvatar scope="user" resourceId={person.id} avatarUrl={person.avatar_url} className="h-11 w-11" fallback={person.name.slice(0, 1)} />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{person.name}</span><span className="mt-0.5 block text-xs text-muted-foreground">{presenceText(isPersonOnline(person)) || "Estado no disponible"}</span></span>
          </button></li>)}</ul>
        </div> : <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {loadingChats && <p role="status" className="p-3 text-sm text-muted-foreground">Cargando conversaciones…</p>}
          {chatsError && <div className="p-3"><p role="alert" className="text-sm">{chatsError}</p><Button variant="link" onClick={() => retryOrLogin(() => void retryInitialTransferHydration())}>Reintentar</Button></div>}
          {!loadingChats && !chatsError && chats.length === 0 && <div className="px-4 py-10 text-center"><AppIcon name="conversacion" className="mx-auto mb-3 h-11 w-11" /><p className="font-medium">Aún no tienes conversaciones</p><p className="mt-1 text-sm text-muted-foreground">Busca a una persona o crea un grupo para empezar.</p></div>}
          <ul className="divide-y divide-border/50">{chats.map((chat) => {
            const other = chat.participants.find((person) => person.id !== userId);
            const title = chat.name ?? other?.name ?? "Conversación";
            const preview = chatPreviewText(chat.latest_message, chat.is_group ? `${chat.participants.length} participantes` : presenceText(isPersonOnline(other)));
            const time = formatChatTime(chat.latest_message?.created_at);
            return <li key={chat.id}><button type="button" onClick={() => void loadConversation(chat)} aria-current={selectedChat?.id === chat.id ? "page" : undefined} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-muted/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${selectedChat?.id === chat.id ? "bg-muted/80" : ""}`}>
              <ProtectedAvatar scope={chat.is_group ? "conversation" : "user"} resourceId={chat.is_group ? chat.id : other?.id ?? chat.id} avatarUrl={chat.is_group ? chat.avatar_url : other?.avatar_url} className="h-11 w-11" fallback={chat.is_group ? <AppIcon name="grupo" className="h-6 w-6" /> : title.slice(0, 1)} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-semibold">{title}</span>
                  {time && <span className="shrink-0 text-[11px] text-muted-foreground">{time}</span>}
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-2">
                  <span className="block min-w-0 flex-1 truncate text-xs text-muted-foreground">{renderFlagEmojis(preview)}</span>
                  {chat.unread_count > 0 && <Badge aria-label={`${chat.unread_count} mensajes sin leer`} className="h-5 min-w-5 justify-center rounded-full px-1.5 text-[11px]">{chat.unread_count}</Badge>}
                </span>
              </span>
            </button></li>;
          })}</ul>
        </div>}
        {user && <div className="mt-auto flex items-center gap-3 border-t border-border/60 px-4 py-3">
          <ProtectedAvatar scope="user" resourceId={user.id} avatarUrl={user.avatar_url} className="h-9 w-9" fallback={user.name.slice(0, 1)} />
          <div className="min-w-0"><p className="truncate text-sm font-medium">{user.name}</p><p className="text-xs text-muted-foreground">Tu cuenta</p></div>
        </div>}
      </aside>

      <section ref={messagesSectionRef} className={`min-w-0 flex-1 flex-col ${selectedChat ? "flex" : "hidden md:flex"}`} aria-label="Mensajes">
        {sessionExpired && <div role="alert" className="border-b border-destructive/30 bg-destructive/5 p-3 text-sm">Tu sesión terminó. <button className="underline" onClick={onLogout}>Volver al inicio de sesión</button></div>}
        {transferOffer && <div role="alert" className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <p><strong>{transferOffer.requestedBy.name}</strong> propuso transferirte la propiedad del grupo <strong>{transferOffer.groupName ?? "sin nombre"}</strong>. Los roles cambian sólo si aceptas.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={transferBusy} onClick={() => void acceptTransferOffer()}>Aceptar transferencia</Button>
            <Button type="button" size="sm" variant="outline" disabled={transferBusy} onClick={() => void declineTransferOffer()}>Rechazar transferencia</Button>
          </div>
        </div>}
        {transferNotice && <p role="status" className="border-b bg-emerald-50 px-4 py-2 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">{transferNotice}</p>}
        {transferError && <div className="border-b bg-destructive/5 px-4 py-2 text-sm"><p role="alert">{transferError}</p>{userId && initialHydratedUserIdRef.current !== userId && <Button type="button" variant="link" onClick={() => retryOrLogin(() => void retryInitialTransferHydration())}>Reintentar sincronización</Button>}</div>}
        {selectedChat ? <>
          <header className="flex items-center justify-between gap-3 border-b bg-card px-3 py-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <Button type="button" variant="ghost" size="icon" className="md:hidden" onClick={() => setSelectedChat(null)} aria-label="Volver a conversaciones"><ArrowLeft className="h-5 w-5" /></Button>
              <ProtectedAvatar scope={selectedChat.is_group ? "conversation" : "user"} resourceId={selectedChat.is_group ? selectedChat.id : selectedChat.participants.find((person) => person.id !== userId)?.id ?? selectedChat.id} avatarUrl={selectedChat.is_group ? selectedChat.avatar_url : selectedChat.participants.find((person) => person.id !== userId)?.avatar_url} className="h-10 w-10" fallback={selectedChat.is_group ? <AppIcon name="grupo" className="h-6 w-6" /> : currentTitle.slice(0, 1)} />
              <div className="min-w-0"><h2 className="truncate font-semibold">{currentTitle}</h2><p className="text-xs text-muted-foreground">{selectedChat.is_group ? `${selectedChat.participants.length} participantes` : presenceText(isPersonOnline(selectedChat.participants.find((person) => person.id !== userId))) || "Conversación privada"}{archived ? " · solo lectura" : ""}</p></div>
            </div>
            <div className="flex items-center gap-2">
              <ThemeToggle />
              {selectedChat.is_group && <Button type="button" variant="outline" size="sm" onClick={() => setGroupPanelOpen(true)}>Ver grupo</Button>}
              {/* Acción independiente de «Salir del grupo»: sólo quita el chat de mi lista. */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Eliminar conversación"
                disabled={deleteBusy}
                onClick={() => void handleDeleteConversation()}
              >
                <Trash2 className="h-5 w-5" aria-hidden="true" />
              </Button>
              <span
                className={`inline-flex h-9 w-9 items-center justify-center ${connected ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}
                role="status"
                aria-label={`Tu conexión: ${connected ? "Conectado" : "Desconectado"}`}
                title={`Tu conexión: ${connected ? "Conectado" : "Desconectado"}`}
              >
                {connected
                  ? <Wifi className="h-5 w-5" aria-hidden="true" />
                  : <WifiOff className="h-5 w-5" aria-hidden="true" />}
              </span>
            </div>
          </header>
          {archived && <p role="status" className="border-b bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">Grupo archivado. Puedes consultar y descargar el historial, pero no enviar mensajes.</p>}
          {readError && <p role="status" className="border-b bg-amber-50 px-4 py-2 text-sm dark:bg-amber-950/40 dark:text-amber-200">{readError}</p>}
          {deleteError && <p role="alert" className="border-b bg-destructive/5 px-4 py-2 text-sm text-destructive">{deleteError}</p>}
          {reactionError && <p role="alert" className="border-b bg-destructive/5 px-4 py-2 text-sm text-destructive">{reactionError}</p>}
          {pinError && <p role="alert" className="border-b bg-destructive/5 px-4 py-2 text-sm text-destructive">{pinError}</p>}
          {viewOnceError && <p role="alert" className="border-b bg-destructive/5 px-4 py-2 text-sm text-destructive">{viewOnceError}</p>}
          <div className="relative flex min-h-0 flex-1 flex-col">
          {pinnedMessage && (
            <div
              role="status"
              aria-label="Mensaje fijado"
              className="flex items-center gap-2 border-b bg-muted/60 px-3 py-2 sm:px-5"
            >
              <Pin className="h-4 w-4 flex-shrink-0 text-primary" aria-hidden="true" />
              <button
                type="button"
                onClick={() => moveToMessage(pinnedMessage.id)}
                aria-label={`Ir al mensaje fijado de ${pinnedAuthor}`}
                className="min-w-0 flex-1 rounded-md text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span className="block truncate text-xs font-semibold">Fijado · {pinnedAuthor}</span>
                <span className="block truncate text-xs text-muted-foreground">{renderFlagEmojis(pinnedExcerpt)}</span>
              </button>
              {canPin && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 flex-shrink-0"
                  aria-label="Quitar mensaje fijado"
                  disabled={pinBusy}
                  onClick={() => void handlePin(pinnedMessage)}
                >
                  <PinOff className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </div>
          )}
          <ScrollArea ref={messagesScrollRef} className="min-h-0 flex-1">
            <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-3 p-4 sm:p-6" aria-live="polite" aria-relevant="additions text">
              {loadingMessages && <p role="status" className="py-8 text-center text-sm text-muted-foreground">Cargando mensajes…</p>}
              {messageError && <div className="rounded-lg border border-destructive/40 p-4 text-center"><p role="alert" className="text-sm">{messageError}</p><Button className="mt-3" variant="outline" onClick={() => retryOrLogin(() => void loadConversation(selectedChat))}>Reintentar</Button></div>}
              {!loadingMessages && !messageError && messages.length === 0 && <p className="py-12 text-center text-sm text-muted-foreground">Todavía no hay mensajes. Puedes iniciar la conversación.</p>}
              {!loadingMessages && !messageError && messages.length > 0 && (
                <div className="flex flex-col items-center gap-1 py-1">
                  {hasMoreHistory ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void loadEarlierMessages()}
                      disabled={loadingEarlier}
                      aria-label="Cargar mensajes anteriores"
                    >
                      {loadingEarlier ? "Cargando…" : "Cargar mensajes anteriores"}
                    </Button>
                  ) : (
                    <p role="status" className="text-xs text-muted-foreground">No hay más mensajes</p>
                  )}
                  {historyError && <p role="alert" className="text-xs text-destructive">{historyError}</p>}
                </div>
              )}
              {messages.map((message) => {
                const own = message.user_id === userId;
                const ownerName = message.user?.name ?? "participante";
                const isViewOnce = message.view_once === true;
                const canEdit = canEditMessage(message, selectedChat, userId, editNow);
                const stickerMessage = !isViewOnce && (Boolean(message.sticker) || message.type === "sticker");
                const viewOnceBusy = viewOnceRevealId === message.id;
                const isPinned = pinnedMessageId === message.id;
                const quoted = message.reply_to_message_id
                  ? messages.find((candidate) => candidate.id === message.reply_to_message_id)
                  : undefined;
                // Fallback: el backend ya autoriza y entrega la cita aunque el original no esté en la página cargada.
                const quotedAuthor = quoted?.user?.name ?? message.reply_to?.user?.name ?? "Participante";
                const quotedText = quoted?.content ?? message.reply_to?.excerpt ?? "";
                const quoteAvailable = Boolean(quoted || message.reply_to);
                const showNewMarker = !unreadSeparator && newMessagesMarker?.messageId === message.id;
                const showUnreadDivider = unreadSeparator?.firstUnreadId === message.id;
                return <Fragment key={message.id}>
                  {showNewMarker && <div role="separator" aria-label="Mensajes nuevos" className="flex items-center gap-3 py-1">
                    <span aria-hidden="true" className="h-px flex-1 bg-primary/40" />
                    <button
                      type="button"
                      onClick={() => jumpToBottom()}
                      className="rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      {newMessagesMarker!.count === 1 ? "1 mensaje nuevo" : `${newMessagesMarker!.count} mensajes nuevos`}
                    </button>
                    <span aria-hidden="true" className="h-px flex-1 bg-primary/40" />
                  </div>}
                  {showUnreadDivider && <div
                    ref={unreadDividerRef}
                    data-unread-divider=""
                    role="separator"
                    aria-label="Nuevos mensajes no leídos"
                    className="flex items-center gap-2 py-1 sm:gap-3"
                  >
                    <span aria-hidden="true" className="h-px flex-1 bg-primary/40" />
                    <button
                      type="button"
                      onClick={() => jumpToBottom()}
                      className="max-w-full rounded-full bg-primary px-3 py-1 text-center text-xs font-medium text-primary-foreground shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      Nuevos mensajes no leídos
                    </button>
                    <span aria-hidden="true" className="h-px flex-1 bg-primary/40" />
                  </div>}
                <article id={`message-${message.id}`} className={`group flex ${own ? "justify-end" : "justify-start"}`}>
                  <div
                    onDoubleClick={(event) => handleBubbleDoubleClick(event, message)}
                    className={stickerMessage
                      ? `flex max-w-[88%] flex-col ${own ? "items-end" : "items-start"} text-foreground sm:max-w-[75%]`
                      : `max-w-[88%] rounded-2xl px-4 py-3 sm:max-w-[75%] ${own ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted text-foreground"}`}
                  >
                    {!own && <p className="mb-1 text-xs font-semibold">{message.user?.name ?? "Participante"}</p>}
                    {message.reply_to_message_id && <button type="button" onClick={() => quoted && moveToMessage(quoted.id)} className={`mb-2 block w-full rounded-md border-l-2 px-2 py-1 text-left text-xs ${stickerMessage ? "border-primary bg-background/70" : own ? "border-primary-foreground/60 bg-primary-foreground/10" : "border-primary bg-background/70"}`}>
                      {quoteAvailable ? <><span className="block font-semibold">{quotedAuthor}</span><span className="line-clamp-2">{renderFlagEmojis(quotedText)}</span></> : <span>Mensaje citado no disponible</span>}
                    </button>}
                    {isViewOnce ? (
                      own ? (
                        <div className="space-y-1 text-sm">
                          <p className="flex items-center gap-2 font-medium">
                            <Eye className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                            <span>Enviado · una sola vez</span>
                          </p>
                          <p className="text-xs opacity-80">{message.viewed ? "Visto" : "No visto"}</p>
                        </div>
                      ) : message.viewed ? (
                        <p className="flex items-center gap-2 text-sm opacity-80">
                          <Eye className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                          <span>Mensaje ya visto</span>
                        </p>
                      ) : (
                        <button
                          type="button"
                          aria-label="Mensaje de una sola vez · Toca para ver"
                          aria-busy={viewOnceBusy || undefined}
                          disabled={viewOnceBusy}
                          onClick={() => void revealViewOnce(message)}
                          className="flex items-center gap-2 rounded-md border border-current/25 px-2 py-1.5 text-left text-sm font-medium hover:bg-current/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-70"
                        >
                          <Eye className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                          <span>Mensaje de una sola vez · Toca para ver</span>
                        </button>
                      )
                    ) : stickerMessage ? (
                      message.sticker ? (
                        <StickerMessage
                          sticker={message.sticker}
                          own={own}
                          authorName={ownerName}
                          archived={archived}
                          library={stickerLibrary}
                          libraryLoading={stickerLibraryLoading}
                          libraryError={stickerLibraryError}
                          onLibraryChanged={loadStickerLibrary}
                          onSessionExpired={handleSessionExpired}
                        />
                      ) : (
                        <p className="text-sm text-muted-foreground">Sticker no disponible.</p>
                      )
                    ) : (
                      <>
                        {message.content && <p className="whitespace-pre-wrap break-words text-sm">{renderMessageContent(message.content, message.mentions, own, message.mention_all === true)}</p>}
                        {(() => {
                          const mime = message.attachment?.mime_type ?? "";
                          // El MIME manda: cubre mensajes antiguos guardados como `file` y audios subidos.
                          const mediaKind = mime.startsWith("image/") ? "image"
                            : mime.startsWith("video/") ? "video"
                              : mime.startsWith("audio/") || message.type === "audio" ? "audio"
                                : message.type !== "text" ? "file" : null;
                          if (!mediaKind) return null;
                          const label = mediaKind === "audio"
                            ? `Nota de voz de ${message.user?.name ?? "participante"}`
                            : mediaKind === "image"
                              ? `Imagen de ${message.user?.name ?? "participante"}`
                              : `Vídeo de ${message.user?.name ?? "participante"}`;

                          // Imagen y vídeo se integran en la burbuja sin caja ni nombre;
                          // sólo un botón discreto de descarga sobre el contenido.
                          if (mediaKind === "image" || mediaKind === "video") {
                            return (
                              <div className="relative mt-2">
                                <MediaAttachment messageId={message.id} kind={mediaKind} label={label} />
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="icon"
                                  className="absolute bottom-2 right-2 h-8 w-8 rounded-full border-0 bg-black/55 text-white shadow-sm backdrop-blur hover:bg-black/75"
                                  aria-label={mediaKind === "image" ? "Descargar imagen" : "Descargar vídeo"}
                                  disabled={downloadingId === message.id}
                                  onClick={() => void downloadAttachment(message)}
                                >
                                  <Download className="h-4 w-4" aria-hidden="true" />
                                </Button>
                              </div>
                            );
                          }

                          const name = message.attachment?.name ?? (mediaKind === "audio" ? "Nota de voz" : "Archivo adjunto");
                          const size = message.attachment ? <span className="ml-2 text-xs opacity-75">{formatBytes(message.attachment.size_bytes)}</span> : null;

                          return (
                            <div className="mt-2 space-y-2 rounded-md border border-current/20 p-2 text-sm">
                              {mediaKind === "audio" && <AudioAttachment messageId={message.id} label={label} />}
                              <div className="flex items-center gap-2">
                                {mediaKind === "file" && <FilePlus2 className="h-4 w-4 flex-shrink-0" />}
                                <span className="min-w-0 flex-1 truncate">{name}{size}</span>
                                <Button type="button" variant="ghost" size="sm" disabled={downloadingId === message.id} onClick={() => void downloadAttachment(message)}>{downloadingId === message.id ? "Descargando…" : "Descargar"}</Button>
                              </div>
                            </div>
                          );
                        })()}
                        {message.link_preview && (
                          <LinkPreviewCard messageId={message.id} preview={message.link_preview} />
                        )}
                      </>
                    )}
                    <>
                        <MessageReactionChips
                          reactions={message.reactions ?? []}
                          archived={archived}
                          busy={reactionBusyIds.has(message.id)}
                          onToggle={(emoji) => void handleReaction(message, emoji)}
                        />
                        <div className={`mt-2 flex items-center justify-between gap-4 text-[11px] ${stickerMessage ? "text-muted-foreground" : own ? "text-primary-foreground/75" : "text-muted-foreground"}`}>
                          <span className="flex items-center gap-1">
                            <time dateTime={message.created_at}>{new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
                            {message.edited_at && (
                              <span title={editedTitle(message.edited_at)}>editado</span>
                            )}
                          </span>
                          {!archived && <div className="flex items-center gap-0.5">
                            <ReactionPicker
                              ownerName={message.user?.name ?? "participante"}
                              disabled={reactionBusyIds.has(message.id)}
                              boundaryRef={messagesSectionRef}
                              onOpenChange={setReactionPickerOpen}
                              onSelect={(emoji) => void handleReaction(message, emoji)}
                            />
                            {canEdit && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-inherit opacity-70 hover:opacity-100"
                                aria-label={`Editar mensaje de ${ownerName}`}
                                onClick={() => startEdit(message)}
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            )}
                            {canPin && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-inherit opacity-70 hover:opacity-100"
                                aria-label={isPinned ? `Dejar de fijar mensaje de ${ownerName}` : `Fijar mensaje de ${ownerName}`}
                                aria-pressed={isPinned}
                                disabled={pinBusy}
                                onClick={() => void handlePin(message)}
                              >
                                <Pin className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            )}
                            <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-inherit opacity-70 hover:opacity-100" onClick={() => { setReplyTo(message); textAreaRef.current?.focus(); }} aria-label={`Responder a ${message.user?.name ?? "participante"}`}>
                              <Reply className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </div>}
                        </div>
                    </>
                  </div>
                </article>
                </Fragment>;
              })}
              <div id="messages-end" />
            </div>
          </ScrollArea>
          {!atBottom && messages.length > 0 && (
            <div className="absolute bottom-3 right-3 z-20">
              <Button
                type="button"
                size="icon"
                onClick={() => jumpToBottom("smooth")}
                aria-label={!unreadSeparator && newMessagesMarker
                  ? `Ir al último mensaje (${newMessagesMarker.count} nuevos)`
                  : "Ir al último mensaje"}
                className="h-11 w-11 rounded-full shadow-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <ArrowDown className="h-5 w-5" />
              </Button>
              {!unreadSeparator && newMessagesMarker && (
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-semibold leading-none text-destructive-foreground shadow"
                >
                  {newMessagesMarker.count > 99 ? "99+" : newMessagesMarker.count}
                </span>
              )}
            </div>
          )}
          </div>
          {downloadingError && <p role="alert" className="border-t px-4 py-2 text-sm text-destructive">{downloadingError}</p>}
          {archived ? <div className="border-t bg-card p-4"><p className="text-center text-sm text-muted-foreground">Este grupo está archivado. El historial y los archivos siguen disponibles en modo de lectura.</p></div> : <form onSubmit={handleSend} className="relative border-t bg-card p-3 sm:p-4">
            {replyTo && <div className="mb-2 flex items-start justify-between gap-3 rounded-md border-l-2 border-primary bg-muted/50 p-2 text-sm"><div className="min-w-0"><p className="font-medium">Respondiendo a {replyTo.user?.name ?? "participante"}</p><p className="truncate text-muted-foreground">{replyTo.view_once ? "Mensaje de una sola vez" : (replyTo.content ? renderFlagEmojis(replyTo.content) : "Archivo adjunto")}</p></div><Button type="button" size="icon" variant="ghost" aria-label="Cancelar respuesta" onClick={() => setReplyTo(null)}><X className="h-4 w-4" /></Button></div>}
            {selectedFile && <div className="mb-2 flex items-start gap-3 rounded-md border bg-muted/40 p-2 text-sm">
              {selectedFile.type.startsWith("image/") && previewUrl ? (
                <img src={previewUrl} alt={`Vista previa de ${selectedFile.name}`} className="h-20 w-20 flex-shrink-0 rounded-md object-cover" />
              ) : selectedFile.type.startsWith("video/") && previewUrl ? (
                <video src={previewUrl} controls preload="metadata" aria-label={`Vista previa de ${selectedFile.name}`} className="h-20 w-32 flex-shrink-0 rounded-md bg-black object-cover" />
              ) : (
                <FilePlus2 className="mt-1 h-4 w-4 flex-shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{selectedFile.name}</p>
                <p className="text-xs text-muted-foreground">{formatBytes(selectedFile.size)}</p>
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label="Quitar archivo adjunto" onClick={clearSelectedFile}><X className="h-4 w-4" /></Button>
            </div>}
            {viewOnce && (
              <p role="status" className="mb-2 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                Modo «Ver una sola vez» activo: envía texto o una imagen. El mensaje se ocultará tras verse una vez.
              </p>
            )}
            {stickerNotice && <p role="status" className="mb-2 text-sm text-emerald-700 dark:text-emerald-400">{stickerNotice}</p>}
            {composerError && <p role="alert" className="mb-2 text-sm text-destructive">{composerError}</p>}
            {uploadProgress !== null && <p role="status" className="mb-2 text-sm">Subiendo archivo: {uploadProgress}%</p>}
            <div className="flex items-end gap-2">
              <div className="flex shrink-0 items-center gap-0 rounded-full border border-border/70 bg-muted/40 p-0.5">
                <div className="relative" ref={stickerPanelRef}>
                  <Button
                    ref={stickerTriggerRef}
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-full"
                    aria-label="Stickers"
                    aria-expanded={stickerPanelOpen}
                    aria-haspopup="dialog"
                    disabled={sending || viewOnce}
                    onClick={() => setStickerPanelOpen((open) => !open)}
                  >
                    <StickerIcon className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  {stickerPanelOpen && (
                    <StickerPanel
                      library={stickerLibrary}
                      loading={stickerLibraryLoading}
                      error={stickerLibraryError}
                      sending={sending}
                      onRetry={() => void loadStickerLibrary()}
                      onClose={handleCloseStickerPanel}
                      onSendSticker={(sticker) => void handleSendSticker(sticker)}
                      onCreateSticker={() => {
                        setStickerCreateOpen(true);
                        setStickerNotice(null);
                      }}
                      onLibraryChanged={loadStickerLibrary}
                      onSessionExpired={handleSessionExpired}
                    />
                  )}
                </div>
                <input ref={fileInputRef} className="sr-only" type="file" accept={ATTACHMENT_ACCEPT} aria-label="Adjuntar archivo" onChange={chooseAttachment} />
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 rounded-full" aria-label="Adjuntar un archivo" disabled={sending || Boolean(selectedFile)} onClick={() => fileInputRef.current?.click()}><ImagePlus className="h-4 w-4" aria-hidden="true" /></Button>
                <div className="relative" ref={emojiPanelRef}>
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8 rounded-full" aria-expanded={emojiOpen} aria-haspopup="dialog" aria-label="Insertar emoji" onClick={() => setEmojiOpen((open) => !open)}><span aria-hidden="true" className="text-base">😊</span></Button>
                  {emojiOpen && <div role="dialog" aria-label="Selector de emojis" className="absolute bottom-12 left-0 z-30 max-h-72 w-56 overflow-y-auto rounded-lg border bg-popover p-2 shadow-lg">
                    {EMOJI_CATEGORIES.map((category) => (
                      <section key={category.id} aria-labelledby={`composer-emoji-${category.id}`} className="mb-2 last:mb-0">
                        <p id={`composer-emoji-${category.id}`} className="px-1 pb-1 text-xs font-semibold text-muted-foreground">{category.label}</p>
                        <div className="grid grid-cols-5 gap-0.5">
                          {category.emojis.map((emoji) => <button key={emoji} type="button" aria-label={`Insertar emoji ${emoji}`} className="rounded p-1.5 text-lg hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => insertEmoji(emoji)}><EmojiGlyph emoji={emoji} className="mx-auto block h-[1.1em] w-[1.45em] rounded-[2px] object-cover" /></button>)}
                        </div>
                      </section>
                    ))}
                  </div>}
                </div>
                {/* La `key` remonta el grabador al cambiar de conversación: se
                    detiene el micrófono y se libera la vista previa local. */}
                <AudioRecorder key={selectedChat.id} disabled={sending || viewOnce} onSend={handleSendAudio} />
              </div>
              <div ref={mentionContainerRef} className="relative flex min-w-0 flex-1 items-end">
                <label className="sr-only" htmlFor="message-composer">Escribe un mensaje</label>
                <textarea
                  ref={textAreaRef}
                  id="message-composer"
                  rows={1}
                  maxLength={1000}
                  value={composer}
                  onChange={handleComposerChange}
                  onKeyDown={handleComposerKeyDown}
                  onPaste={handleComposerPaste}
                  onSelect={(event) => updateMentionTrigger(event.currentTarget.value, event.currentTarget.selectionStart)}
                  onBlur={() => setMentionTrigger(null)}
                  placeholder="Escribe un mensaje…"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-haspopup="listbox"
                  aria-expanded={mentionListOpen}
                  aria-controls={mentionListOpen ? "mention-listbox" : undefined}
                  aria-activedescendant={mentionListOpen ? `mention-option-${mentionCandidateOptionId(mentionCandidates[activeMentionIndex])}` : undefined}
                  className="max-h-40 min-h-10 w-full flex-1 resize-none overflow-y-hidden rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                {mentionListOpen && (
                  <div
                    id="mention-listbox"
                    role="listbox"
                    aria-label="Menciones"
                    className="absolute bottom-full left-0 right-0 z-40 mb-2 max-h-56 overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg"
                  >
                    {mentionCandidates.map((candidate, index) => (
                      candidate.kind === "all" ? (
                        <button
                          key="mention-all"
                          type="button"
                          role="option"
                          id="mention-option-all"
                          aria-label="Mencionar a todos"
                          aria-selected={index === activeMentionIndex}
                          tabIndex={-1}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectMention(candidate)}
                          className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${index === activeMentionIndex ? "bg-muted" : ""}`}
                        >
                          <span className="min-w-0 truncate">
                            <span className="font-semibold">Todos</span>
                            <span className="text-muted-foreground"> (@todos) — Avisar a todo el grupo</span>
                          </span>
                        </button>
                      ) : (
                        <button
                          key={candidate.person.id}
                          type="button"
                          role="option"
                          id={`mention-option-${candidate.person.id}`}
                          aria-label={`Mencionar a ${candidate.person.name}`}
                          aria-selected={index === activeMentionIndex}
                          tabIndex={-1}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectMention(candidate)}
                          className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${index === activeMentionIndex ? "bg-muted" : ""}`}
                        >
                          <ProtectedAvatar
                            scope="user"
                            resourceId={candidate.person.id}
                            avatarUrl={candidate.person.avatar_url}
                            className="h-7 w-7"
                            fallback={candidate.person.name.slice(0, 1)}
                          />
                          <span className="truncate">{candidate.person.name}</span>
                        </button>
                      )
                    ))}
                  </div>
                )}
              </div>
              <Button
                type="button"
                variant={viewOnce ? "secondary" : "ghost"}
                size="icon"
                className={`h-8 w-8 flex-shrink-0 ${viewOnce ? "ring-2 ring-primary" : ""}`}
                aria-label="Ver una sola vez"
                aria-pressed={viewOnce}
                disabled={sending}
                onClick={() => {
                  const next = !viewOnce;
                  setViewOnce(next);
                  setComposerError(null);
                  if (next) setStickerPanelOpen(false);
                }}
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button type="submit" size="icon" aria-label="Enviar mensaje" disabled={sending || (!composer.trim() && !selectedFile)}><Send className="h-4 w-4" /></Button>
            </div>
          </form>}
        </> : <div className="relative flex flex-1 flex-col items-center justify-center p-8 text-center">
          <span className="absolute top-4 hidden items-center gap-1.5 rounded-full border border-border/60 bg-card/60 px-3 py-1 text-xs text-muted-foreground sm:inline-flex">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Servidor privado
          </span>
          <AppIcon name="mensaje" className="mb-5 h-20 w-20" />
          <h2 className="text-2xl font-semibold">Tus conversaciones, en privado</h2>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">Selecciona un chat de la lista o busca a una persona para empezar a conversar.</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button type="button" onClick={() => { setSelectedChat(null); window.requestAnimationFrame(() => document.getElementById("chat-search")?.focus()); }}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Nueva conversación
            </Button>
            <Button type="button" variant="outline" onClick={() => { setNewGroupOpen(true); setGroupCreateError(null); }}>
              <Users className="mr-1.5 h-4 w-4" aria-hidden="true" /> Crear grupo
            </Button>
          </div>
          <span className="absolute bottom-4 hidden items-center gap-1.5 rounded-full border border-border/60 bg-card/60 px-3 py-1 text-xs text-muted-foreground sm:inline-flex">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Mensajes cifrados en la base de datos
          </span>
        </div>}
      </section>

      {groupPanelOpen && selectedChat?.is_group && userId !== undefined && <GroupProfilePanel chat={selectedChat} userId={userId} refreshKey={transferVersion} isOnline={isPersonOnline} onClose={() => setGroupPanelOpen(false)} onUpdated={(updated) => {
        // El perfil grupal no trae unread_count/latest_message; fusionar evita perderlos.
        applyPendingTransferProfile(updated);
        setSelectedChat((current) => current?.id === updated.id ? mergeGroupProfile(current, updated) : current);
        setChats((previous) => previous.map((chat) => chat.id === updated.id ? mergeGroupProfile(chat, updated) : chat));
      }} onArchived={() => { void loadChats(); }} onLeft={() => { setGroupPanelOpen(false); setSelectedChat(null); void loadChats(); }} />}

      {newGroupOpen && <div role="dialog" aria-modal="true" aria-labelledby="new-group-title" className="fixed inset-0 z-50 overflow-y-auto bg-background/95 p-3 backdrop-blur-sm sm:p-8">
        <form onSubmit={createGroup} className="mx-auto my-6 w-full max-w-xl rounded-xl border bg-card p-5 shadow-xl sm:p-7">
          <header className="mb-5 flex items-start justify-between gap-4 border-b pb-4"><div><p className="text-sm text-muted-foreground">Conversación compartida</p><h2 id="new-group-title" className="text-xl font-semibold">Crear un grupo</h2></div><Button type="button" variant="ghost" size="icon" aria-label="Cerrar creación de grupo" onClick={() => setNewGroupOpen(false)}><X className="h-5 w-5" /></Button></header>
          {groupCreateError && <p role="alert" className="mb-4 rounded-md border border-destructive/40 p-3 text-sm">{groupCreateError}</p>}
          <div className="space-y-2"><Label htmlFor="new-group-name">Nombre del grupo</Label><Input ref={groupNameInputRef} id="new-group-name" value={groupName} onChange={(event) => setGroupName(event.target.value)} required /></div>
          <div className="mt-4 space-y-2"><Label htmlFor="new-group-search">Agregar personas por nombre o correo</Label><Input id="new-group-search" value={groupQuery} onChange={(event) => setGroupQuery(event.target.value)} autoComplete="off" placeholder="Buscar personas" /></div>
          <p className="mt-2 text-xs text-muted-foreground">Seleccionadas: {groupSelection.length} de 99 disponibles para agregar. Tú formas parte del límite de 100.</p>
          <ul className="mt-3 max-h-64 divide-y overflow-y-auto rounded-lg border" aria-label="Resultados de búsqueda">
            {groupResults.filter((person) => person.id !== userId).map((person) => <li key={person.id} className="flex items-center gap-3 p-2">
              <input id={`new-group-user-${person.id}`} type="checkbox" checked={selectedIds.has(person.id)} disabled={!selectedIds.has(person.id) && groupSelection.length >= 99} onChange={() => toggleGroupSelection(person.id)} className="h-4 w-4 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" />
              <label htmlFor={`new-group-user-${person.id}`} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3"><ProtectedAvatar scope="user" resourceId={person.id} avatarUrl={person.avatar_url} className="h-8 w-8" fallback={person.name.slice(0, 1)} /><span className="truncate">{person.name}{presenceText(isPersonOnline(person)) ? <span className="ml-2 text-xs text-muted-foreground">{presenceText(isPersonOnline(person))}</span> : null}</span></label>
            </li>)}
            {groupQuery && groupResults.length === 0 && <li className="p-3 text-sm text-muted-foreground">Sin resultados por ahora.</li>}
          </ul>
          <footer className="mt-5 flex flex-wrap justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setNewGroupOpen(false)}>Cancelar</Button><Button type="submit" disabled={groupCreating || groupSelection.length === 0}>{groupCreating ? "Creando…" : `Crear grupo (${groupSelection.length + 1})`}</Button></footer>
        </form>
      </div>}

      {stickerCreateOpen && (
        <StickerCreateDialog
          collections={stickerLibrary?.collections ?? []}
          onClose={closeStickerCreate}
          onCreated={handleStickerCreated}
          onSessionExpired={handleSessionExpired}
        />
      )}

      {viewOnceModal && (
        <ViewOnceDialog
          messageId={viewOnceModal.messageId}
          content={viewOnceModal.content}
          attachment={viewOnceModal.attachment}
          onClose={closeViewOnceModal}
        />
      )}

      {editingId !== null && (() => {
        const target = messages.find((message) => message.id === editingId);
        if (!target) return null;
        return (
          <div
            className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            role="presentation"
            onMouseDown={(event) => { if (event.target === event.currentTarget) cancelEdit(); }}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <form
              role="dialog"
              aria-modal="true"
              aria-label="Edición de mensaje"
              onSubmit={(event) => void handleSaveEdit(event, target)}
              className="w-full max-w-lg rounded-2xl border bg-card p-5 shadow-2xl"
            >
              <header className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">Editar mensaje</h2>
                <Button type="button" variant="ghost" size="icon" onClick={cancelEdit} aria-label="Cerrar edición">
                  <X className="h-5 w-5" aria-hidden="true" />
                </Button>
              </header>
              <label htmlFor="edit-message-input" className="sr-only">Editar mensaje</label>
              <textarea
                id="edit-message-input"
                autoFocus
                rows={4}
                maxLength={1000}
                value={editDraft}
                onChange={(event) => { setEditDraft(event.target.value); if (editError) setEditError(null); }}
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return;
                  event.preventDefault();
                  event.stopPropagation();
                  cancelEdit();
                }}
                className="w-full resize-none rounded-xl border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <div className="mt-1 flex justify-end text-xs text-muted-foreground">{editDraft.length}/1000</div>
              {editError && <p role="alert" className="mt-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{editError}</p>}
              <div className="mt-4 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={cancelEdit} disabled={editSaving}>Cancelar</Button>
                <Button type="submit" disabled={editSaving || !editDraft.trim()}>{editSaving ? "Guardando…" : "Guardar"}</Button>
              </div>
            </form>
          </div>
        );
      })()}
    </main>
  );
}
