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

// Metadatos del primer enlace del mensaje (spec 011). `image_url` apunta al
// endpoint autenticado de la vista previa o es null; nunca se carga remota.
export interface LinkPreview {
  url: string;
  title: string | null;
  description: string | null;
  site_name: string | null;
  image_url: string | null;
}

// Referencia mínima del sticker adjunta a un mensaje (spec 014). Sin storage_key.
// width/height son opcionales (spec 018): null o ausentes equivalen a 4:4.
export interface MessageSticker {
  id: number;
  image_url: string | null;
  width?: number | null;
  height?: number | null;
}

// Adjunto revelado de un mensaje de una sola vez (spec 017). El token firmado
// sólo sirve para descargar ese mensaje durante la ventana de visualización.
export interface ViewOnceAttachment {
  name: string;
  mime_type: string;
  size_bytes: number;
  view_token: string;
}

export interface ViewOnceMessageResponse {
  content: string;
  attachment: ViewOnceAttachment | null;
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
  edited_at?: string | null;
  view_once?: boolean;
  viewed?: boolean;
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
  // Mención global @todos (spec 019): siempre booleano tras normalizar.
  mention_all?: boolean;
  link_preview?: LinkPreview | null;
  sticker?: MessageSticker | null;
}

// `sticker_id` es exclusivo: no se combina con `content` ni con adjuntos.
// `view_once` sólo aplica a mensajes de texto/imagen (spec 017).
export type SendMessageResponse =
  | {
    content: string;
    type?: "text";
    reply_to_message_id?: number;
    mentions?: number[];
    mention_all?: boolean;
    view_once?: boolean;
  }
  | {
    sticker_id: number;
    reply_to_message_id?: number;
  };

export interface MessageReactionResponse {
  message_id: number;
  reactions: MessageReaction[];
}
