import type { Chat, GroupProfile, UserSearchResult } from "@/interfaces/ChatInterface";
import type {
  Message,
  MessageMention,
  MessageReactionResponse,
  ReactionEmoji,
  SendMessageResponse,
  ViewOnceAttachment,
  ViewOnceMessageResponse,
} from "@/interfaces/MessageInterface";
import { normalizeLinkPreview } from "@/lib/link-preview";
import { normalizeReactions } from "@/lib/reactions";
import { normalizeStickerRef } from "./stickers";
import api from "./network";

// Las respuestas se consumen por la API Sanctum; no se usan rutas públicas de archivos.
function safeChat(chat: Chat): Chat {
  return {
    id: chat.id,
    name: chat.name,
    is_group: chat.is_group,
    avatar_url: chat.avatar_url,
    created_by: chat.created_by,
    created_at: chat.created_at,
    updated_at: chat.updated_at,
    archived_at: chat.archived_at,
    pending_transfer: chat.pending_transfer ?? null,
    unread_count: chat.unread_count,
    pivot: chat.pivot,
    participants: (chat.participants ?? []).map((person) => ({
      id: person.id,
      name: person.name,
      avatar_url: person.avatar_url,
      is_online: person.is_online,
      role: person.role,
      pivot: person.pivot,
    })),
    latest_message: chat.latest_message ? {
      id: chat.latest_message.id,
      conversation_id: chat.latest_message.conversation_id,
      user_id: chat.latest_message.user_id,
      content: chat.latest_message.view_once === true ? "" : chat.latest_message.content,
      type: chat.latest_message.type,
      created_at: chat.latest_message.created_at,
      edited_at: chat.latest_message.edited_at ?? null,
      view_once: chat.latest_message.view_once === true,
      viewed: chat.latest_message.viewed === true,
      reactions: normalizeReactions(chat.latest_message.reactions),
      sticker: normalizeStickerRef(chat.latest_message.sticker),
    } : null,
    // El fijado usa la misma allowlist que cualquier mensaje del historial.
    pinned_message: chat.pinned_message ? safeMessage(chat.pinned_message) : null,
  };
}

function safeGroupProfile(profile: GroupProfile): GroupProfile {
  return {
    id: profile.id,
    name: profile.name,
    is_group: true,
    avatar_url: profile.avatar_url ?? null,
    created_by: profile.created_by,
    created_at: profile.created_at,
    updated_at: profile.updated_at,
    archived_at: profile.archived_at ?? null,
    pending_transfer: profile.pending_transfer ?? null,
    participants: (profile.participants ?? []).map((person) => ({
      id: person.id,
      name: person.name,
      avatar_url: person.avatar_url,
      is_online: person.is_online,
      role: person.role,
      pivot: person.pivot,
    })),
  };
}

// Las menciones se limitan a {id,name}, se deduplican y descartan entradas
// inválidas: cualquier dato extra del backend no llega a la UI.
function normalizeMentions(mentions: unknown): MessageMention[] | undefined {
  if (!Array.isArray(mentions)) return undefined;
  const seen = new Set<number>();
  const normalized: MessageMention[] = [];
  for (const mention of mentions) {
    if (!mention || typeof mention !== "object") continue;
    const id = Number((mention as { id?: unknown }).id);
    const name = (mention as { name?: unknown }).name;
    if (!Number.isInteger(id) || id <= 0 || typeof name !== "string" || !name.trim()) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    normalized.push({ id, name: name.trim() });
  }
  return normalized;
}

// Normalización única de mensajes (allowlist de campos y reacciones): la usan
// tanto el servicio como el panel de conversaciones para no divergir.
export function safeMessage(message: Message): Message {
  // Defensa extra: aunque el contrato ya oculta el contenido de view-once, el
  // frontend tampoco lo conserva en memoria ni lo muestra por error.
  const viewOnce = message.view_once === true;
  return {
    id: message.id,
    conversation_id: message.conversation_id,
    user_id: message.user_id,
    content: viewOnce ? "" : message.content,
    type: message.type,
    is_read: message.is_read,
    created_at: message.created_at,
    updated_at: message.updated_at,
    edited_at: message.edited_at ?? null,
    view_once: viewOnce,
    viewed: message.viewed === true,
    user: message.user ? { id: message.user.id, name: message.user.name, avatar_url: message.user.avatar_url } : { id: message.user_id, name: "Participante" },
    reply_to_message_id: message.reply_to_message_id,
    reply_to: message.reply_to ?? null,
    attachment: viewOnce ? null : (message.attachment ?? null),
    reactions: normalizeReactions(message.reactions),
    mentions: normalizeMentions(message.mentions),
    mention_all: message.mention_all === true,
    link_preview: viewOnce ? null : normalizeLinkPreview(message.link_preview),
    sticker: viewOnce ? null : normalizeStickerRef(message.sticker),
  };
}

function safeReactionResponse(data: MessageReactionResponse): MessageReactionResponse {
  return {
    message_id: Number(data.message_id),
    reactions: normalizeReactions(data.reactions),
  };
}

export async function fetchChats(): Promise<Chat[]> {
  const response = await api.get<Chat[]>("/api/conversations");
  return response.data.map(safeChat);
}

// Opciones de paginación del historial (specs 006 y 020). `before_id` pide
// mensajes anteriores, `after_id` posteriores y `from_unread` desde el primer
// no leído; ninguno marca lectura. `limit` se limita en backend a 50, por eso
// el front no envía valores mayores.
export interface FetchMessagesOptions {
  beforeId?: number;
  afterId?: number;
  fromUnread?: boolean;
  limit?: number;
}

export async function fetchMessages(chatId: number, options?: FetchMessagesOptions): Promise<Message[]> {
  const params: Record<string, number> = {};
  if (options?.beforeId !== undefined) params.before_id = options.beforeId;
  if (options?.afterId !== undefined) params.after_id = options.afterId;
  // Sólo se envía cuando es verdadero: `from_unread=0` no activa ningún modo.
  if (options?.fromUnread === true) params.from_unread = 1;
  if (options?.limit !== undefined) params.limit = options.limit;
  const response = await api.get<Message[]>(
    `/api/conversations/${chatId}/messages`,
    Object.keys(params).length > 0 ? { params } : undefined,
  );
  return response.data.map(safeMessage);
}

export async function sendMessage(chatId: number, message: SendMessageResponse): Promise<Message> {
  const response = await api.post<Message>(`/api/conversations/${chatId}/messages`, message);
  return safeMessage(response.data);
}

// PATCH sólo para el autor, texto normal y dentro del plazo (spec 017). El
// backend devuelve el mensaje serializado ya actualizado (incluye edited_at).
export async function editMessage(messageId: number, content: string): Promise<Message> {
  const response = await api.patch<Message>(`/api/messages/${messageId}`, { content });
  return safeMessage(response.data);
}

// POST de revelado de un view-once. El backend sólo responde una vez por
// usuario; a partir de aquí el contenido vive únicamente en el modal.
export async function viewOnceMessage(messageId: number): Promise<ViewOnceMessageResponse> {
  const response = await api.post<ViewOnceMessageResponse>(`/api/messages/${messageId}/view`);
  return safeViewOnceResponse(response.data);
}

function safeViewOnceAttachment(raw: unknown): ViewOnceAttachment | null {
  if (!raw || typeof raw !== "object") return null;
  const attachment = raw as Record<string, unknown>;
  const name = typeof attachment.name === "string" ? attachment.name : "";
  const mimeType = typeof attachment.mime_type === "string" ? attachment.mime_type : "";
  const sizeBytes = Number(attachment.size_bytes);
  const viewToken = typeof attachment.view_token === "string" ? attachment.view_token : "";
  return {
    name,
    mime_type: mimeType,
    size_bytes: Number.isFinite(sizeBytes) ? Math.max(0, Math.trunc(sizeBytes)) : 0,
    view_token: viewToken,
  };
}

function safeViewOnceResponse(data: Partial<ViewOnceMessageResponse> | null | undefined): ViewOnceMessageResponse {
  return {
    content: typeof data?.content === "string" ? data.content : "",
    attachment: safeViewOnceAttachment(data?.attachment),
  };
}

// Descarga autenticada del adjunto revelado. El token firmado viaja como query
// porque el endpoint de adjuntos exige `view_token` para mensajes view-once.
export async function downloadViewOnceAttachment(messageId: number, viewToken: string): Promise<Blob> {
  const response = await api.get<Blob>(`/api/messages/${messageId}/attachment`, {
    responseType: "blob",
    params: { view_token: viewToken },
  });
  return response.data;
}

// PUT crea o reemplaza la reacción del usuario autenticado; el backend
// devuelve el agregado ya normalizado y relativo a la sesión.
export async function addMessageReaction(
  messageId: number,
  emoji: ReactionEmoji,
): Promise<MessageReactionResponse> {
  const response = await api.put<MessageReactionResponse>(
    `/api/messages/${messageId}/reaction`,
    { emoji },
  );
  return safeReactionResponse(response.data);
}

// DELETE es idempotente: si no había reacción devuelve el estado actual.
export async function removeMessageReaction(messageId: number): Promise<MessageReactionResponse> {
  const response = await api.delete<MessageReactionResponse>(`/api/messages/${messageId}/reaction`);
  return safeReactionResponse(response.data);
}

// Fijado único por conversación (spec 008). PUT reemplaza el fijado anterior y
// DELETE lo quita; el backend siempre responde `{ pinned }` con el mensaje
// serializado o `null`. No se inventa estado: se refleja la respuesta.
export interface PinnedMessageResponse {
  pinned: Message | null;
}

function safePinnedResponse(data: { pinned?: Message | null }): PinnedMessageResponse {
  return { pinned: data?.pinned ? safeMessage(data.pinned) : null };
}

export async function pinMessage(chatId: number, messageId: number): Promise<PinnedMessageResponse> {
  const response = await api.put<{ pinned?: Message | null }>(
    `/api/conversations/${chatId}/pin`,
    { message_id: messageId },
  );
  return safePinnedResponse(response.data);
}

export async function unpinMessage(chatId: number): Promise<PinnedMessageResponse> {
  const response = await api.delete<{ pinned?: Message | null }>(`/api/conversations/${chatId}/pin`);
  return safePinnedResponse(response.data);
}

export async function uploadMessageAttachment(
  chatId: number,
  file: File,
  caption: string,
  replyToMessageId?: number,
  onProgress?: (progress: number) => void,
  mentions?: number[],
  viewOnce = false,
  mentionAll = false,
): Promise<Message> {
  const form = new FormData();
  form.append("attachment", file);
  if (caption) form.append("caption", caption);
  if (replyToMessageId !== undefined) form.append("reply_to_message_id", String(replyToMessageId));
  // Laravel espera el arreglo como `mentions[]` en multipart.
  for (const id of new Set(mentions ?? [])) form.append("mentions[]", String(id));
  if (viewOnce) form.append("view_once", "true");
  if (mentionAll) form.append("mention_all", "true");
  const response = await api.post<Message>(`/api/conversations/${chatId}/messages`, form, {
    headers: { "Content-Type": "multipart/form-data" },
    onUploadProgress: (event) => {
      if (event.total) onProgress?.(Math.round((event.loaded / event.total) * 100));
    },
  });
  return safeMessage(response.data);
}

export async function downloadMessageAttachment(messageId: number): Promise<Blob> {
  const response = await api.get<Blob>(`/api/messages/${messageId}/attachment`, { responseType: "blob" });
  return response.data;
}

// Imagen de la vista previa: siempre por el endpoint autenticado (spec 011) y
// como blob, igual que los adjuntos; nunca se usa la URL remota del sitio.
export async function fetchMessagePreviewImage(messageId: number): Promise<Blob> {
  const response = await api.get<Blob>(`/api/messages/${messageId}/preview-image`, { responseType: "blob" });
  return response.data;
}

export async function fetchUserAvatar(userId: number): Promise<Blob> {
  const response = await api.get<Blob>(`/api/users/${userId}/avatar`, {
    responseType: "blob",
    headers: { "Cache-Control": "no-cache" },
  });
  return response.data;
}

export async function fetchConversationAvatar(conversationId: number): Promise<Blob> {
  const response = await api.get<Blob>(`/api/conversations/${conversationId}/avatar`, {
    responseType: "blob",
    headers: { "Cache-Control": "no-cache" },
  });
  return response.data;
}

export async function createChat(participantIds: number[], name = "", isGroup = false): Promise<Chat> {
  const trimmedName = name.trim();
  const payload: Record<string, unknown> = {
    user_ids: [...new Set(participantIds)],
    is_group: isGroup,
  };
  // En conversaciones directas no se envía nombre vacío: Laravel lo convierte en null
  // y la validación `string` lo rechazaría con 422.
  if (isGroup || trimmedName) payload.name = trimmedName;
  const response = await api.post<Chat>("/api/conversations", payload);
  return safeChat(response.data);
}

export async function searchUsers(query: string): Promise<UserSearchResult[]> {
  const response = await api.get<UserSearchResult[]>("/api/users/search", {
    params: { query },
  });
  return response.data.map((person) => ({
    id: person.id,
    name: person.name,
    avatar_url: person.avatar_url,
    is_online: person.is_online,
  }));
}

export async function fetchGroupProfile(chatId: number): Promise<GroupProfile> {
  const response = await api.get<GroupProfile>(`/api/conversations/${chatId}`);
  return safeGroupProfile(response.data);
}

export async function updateGroup(chatId: number, name: string): Promise<GroupProfile> {
  const response = await api.patch<GroupProfile>(`/api/conversations/${chatId}`, { name });
  return safeGroupProfile(response.data);
}

export async function uploadGroupAvatar(chatId: number, file: File): Promise<{ avatar_url: string | null }> {
  const form = new FormData();
  form.append("avatar", file);
  // El backend responde { message, avatar_url }; no devuelve el perfil completo.
  const response = await api.post<{ message: string; avatar_url: string | null }>(`/api/conversations/${chatId}/avatar`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return { avatar_url: response.data.avatar_url ?? null };
}

export async function addGroupParticipants(chatId: number, userIds: number[]): Promise<GroupProfile> {
  const response = await api.post<GroupProfile>(`/api/conversations/${chatId}/participants`, {
    user_ids: [...new Set(userIds)],
  });
  return safeGroupProfile(response.data);
}

export async function removeGroupParticipant(chatId: number, userId: number): Promise<void> {
  await api.delete(`/api/conversations/${chatId}/participants/${userId}`);
}

export async function updateParticipantRole(chatId: number, userId: number, role: "admin" | "member"): Promise<void> {
  await api.patch(`/api/conversations/${chatId}/participants/${userId}/role`, { role });
}

export async function leaveGroup(chatId: number): Promise<void> {
  await api.post(`/api/conversations/${chatId}/leave`);
}

export async function proposeOwnershipTransfer(chatId: number, userId: number): Promise<{ message: string }> {
  const response = await api.post<{ message: string }>(`/api/conversations/${chatId}/transfer-ownership`, {
    user_id: userId,
  });
  return response.data;
}

export async function acceptOwnershipTransfer(chatId: number): Promise<void> {
  await api.post(`/api/conversations/${chatId}/transfer-ownership/accept`);
}

export async function cancelOwnershipTransfer(chatId: number): Promise<void> {
  await api.post(`/api/conversations/${chatId}/transfer-ownership/cancel`);
}

export async function declineOwnershipTransfer(chatId: number): Promise<void> {
  await api.post(`/api/conversations/${chatId}/transfer-ownership/decline`);
}

export async function archiveGroup(chatId: number): Promise<void> {
  await api.post(`/api/conversations/${chatId}/archive`);
}

// Borrado lógico sólo para la cuenta autenticada (spec 009). No elimina
// mensajes ni afecta a otros participantes y es idempotente: 204 sin cuerpo.
export async function deleteConversation(chatId: number): Promise<void> {
  await api.delete(`/api/conversations/${chatId}`);
}

export async function markMessagesAsRead(chatId: number): Promise<{ unread_count: number }> {
  const response = await api.post<{ unread_count: number }>(`/api/conversations/${chatId}/read`);
  return response.data;
}
