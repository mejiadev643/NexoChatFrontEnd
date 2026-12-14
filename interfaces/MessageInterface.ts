export interface User {
  id: number;
  name: string;
  email: string;
  email_verified_at: string | null;
  avatar_url?: string | null;
  phone: string | null;
  status?: string | null;
  created_at?: string;
  updated_at?: string;
}

// La spec 007 abre el catálogo: cualquier emoji válido del backend puede usarse.
// El alias a `string` mantiene compatibilidad con el set rápido de la spec 003.
export type ReactionEmoji = string;

export interface MessageReaction {
  emoji: ReactionEmoji;
  count: number;
  reacted_by_me: boolean;
}

// El contrato de menciones sólo expone identidad mínima: nunca correo ni teléfono.
export interface MessageMention {
  id: number;
  name: string;
}

export interface Message {
  id: number;
  conversation_id: number;
  user_id: number;
  content: string;
  type: string;
  is_read?: boolean;
  created_at: string;
  updated_at?: string;
  user: { id: number; name: string; avatar_url?: string | null };
  reply_to_message_id?: number | null;
  reply_to?: {
    id: number;
    user_id: number;
    user: { id: number; name: string; avatar_url?: string | null } | null;
    excerpt: string;
  } | null;
  attachment?: { name: string; mime_type: string; size_bytes: number } | null;
  reactions?: MessageReaction[];
  mentions?: MessageMention[];
}

export interface SendMessageResponse {
  content: string;
  type?: "text";
  reply_to_message_id?: number;
  mentions?: number[];
}

export interface MessageReactionResponse {
  message_id: number;
  reactions: MessageReaction[];
}
