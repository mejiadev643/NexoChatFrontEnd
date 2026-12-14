import type { User } from "@/interfaces/MessageInterface";
import api from "./network";

function sanitizeProfile(user: User): User {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    email_verified_at: user.email_verified_at,
    phone: user.phone ?? null,
    avatar_url: user.avatar_url ?? null,
    status: user.status,
    created_at: user.created_at,
    updated_at: user.updated_at,
  };
}

export function sanitizeProfileResponse(payload: User | { user: User }): User {
  return sanitizeProfile("user" in payload ? payload.user : payload);
}

export async function fetchProfile(): Promise<User> {
  const response = await api.get<User | { user: User }>("/api/profile");
  return sanitizeProfileResponse(response.data);
}

export async function updateProfile(profile: Pick<User, "name" | "phone">): Promise<User> {
  const response = await api.put<User | { user: User }>("/api/profile", profile);
  return sanitizeProfileResponse(response.data);
}

export async function uploadProfileAvatar(file: File): Promise<{ avatar_url: string | null }> {
  const form = new FormData();
  form.append("avatar", file);
  // El backend responde { message, avatar_url }; no devuelve el perfil completo.
  const response = await api.post<{ message: string; avatar_url: string | null }>("/api/profile/avatar", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return { avatar_url: response.data.avatar_url ?? null };
}

export async function requestEmailChange(email: string): Promise<{ message: string }> {
  const response = await api.post<{ message: string }>("/api/profile/email-change", { email });
  return response.data;
}
