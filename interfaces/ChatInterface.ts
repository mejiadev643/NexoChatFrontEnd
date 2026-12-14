import type { Message, MessageReaction, MessageSticker } from "./MessageInterface";

export type GroupRole = "creator" | "admin" | "member";

// Los participantes de terceros no incluyen correo ni teléfono en el tipo de UI.
export interface ChatParticipant {
  id: number;
  name: string;
  avatar_url?: string | null;
  is_online?: boolean | null;
  role?: GroupRole | null;
  pivot?: {
    conversation_id: number;
    user_id: number;
    created_at?: string;
    updated_at?: string;
    last_read_at: string | null;
    role?: GroupRole;
  };
}

export interface PendingOwnershipTransfer {
  id: number;
  requested_by_id: number;
  target_id: number;
  created_at: string;
}

export interface Chat {
  id: number;
  name: string | null;
  is_group: boolean;
  avatar_url?: string | null;
  created_by: number;
  created_at: string;
  updated_at: string;
  archived_at?: string | null;
  pending_transfer?: PendingOwnershipTransfer | null;
  unread_count: number;
  pivot: {
    user_id: number;
    conversation_id: number;
    created_at?: string;
    updated_at?: string;
    last_read_at: string | null;
  };
  participants: ChatParticipant[];
  latest_message: {
    id: number;
    conversation_id: number;
    user_id: number;
    content: string;
    type: string;
    created_at: string;
    edited_at?: string | null;
    view_once?: boolean;
    viewed?: boolean;
    // El contrato incluye el agregado sin identidades de terceros.
    reactions?: MessageReaction[];
    sticker?: MessageSticker | null;
  } | null;
  // Fijado único de la conversación (spec 008). La forma es la misma que la de
  // un mensaje serializado; `null` cuando no hay ninguno.
  pinned_message?: Message | null;
}

export interface UserSearchResult {
  id: number;
  name: string;
  avatar_url: string | null;
  is_online?: boolean | null;
}

// GET de perfil de grupo devuelve datos de gestión, no el resumen de la lista
// de conversaciones (que además incluye pivot, unread_count y latest_message).
export interface GroupProfile {
  id: number;
  name: string | null;
  is_group: true;
  avatar_url?: string | null;
  created_by: number;
  created_at: string;
  updated_at: string;
  archived_at?: string | null;
  pending_transfer?: PendingOwnershipTransfer | null;
  participants: ChatParticipant[];
}
