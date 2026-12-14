"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Camera, LogOut, Save, X } from "lucide-react";
import AppIcon from "@/components/app-icon";
import ProtectedAvatar from "./protected-avatar";
import { ThemeToggle } from "./theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStore } from "@/hooks/store";
import type { User } from "@/interfaces/MessageInterface";
import { PHOTO_ACCEPT, validatePhoto } from "@/lib/uploads";
import { fetchProfile, requestEmailChange, updateProfile, uploadProfileAvatar } from "@/services/profile";

interface ProfileViewProps {
  onBack: () => void;
  onLogout: () => void;
}

export default function ProfileView({ onBack, onLogout }: ProfileViewProps) {
  const { setUser } = useStore();
  const [profile, setProfile] = useState<User | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftPhone, setDraftPhone] = useState("");
  const [emailToVerify, setEmailToVerify] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const loadProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const current = await fetchProfile();
      setProfile(current);
      setDraftName(current.name);
      setDraftPhone(current.phone ?? "");
      setEmailToVerify(current.email);
    } catch (requestError) {
      setError((requestError as { response?: { status?: number } }).response?.status === 401
        ? "Tu sesión terminó. Vuelve a iniciar sesión."
        : "No se pudo cargar tu perfil. Comprueba la conexión e inténtalo de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProfile();
  }, []);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const selectPhoto = (file?: File) => {
    if (!file) return;
    const problem = validatePhoto(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setNotice(null);
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
  };

  const cancelEdit = () => {
    setDraftName(profile?.name ?? "");
    setDraftPhone(profile?.phone ?? "");
    setPhoto(null);
    setPreview(null);
    setEditing(false);
    setError(null);
  };

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      let updated = await updateProfile({ name: draftName.trim(), phone: draftPhone.trim() || null });
      if (photo) {
        const { avatar_url } = await uploadProfileAvatar(photo);
        updated = { ...updated, avatar_url };
      }
      setProfile(updated);
      setUser(updated);
      setDraftName(updated.name);
      setDraftPhone(updated.phone ?? "");
      setPhoto(null);
      setPreview(null);
      setEditing(false);
      setNotice("Perfil actualizado.");
    } catch (requestError) {
      const status = (requestError as { response?: { status?: number } }).response?.status;
      setError(status === 401
        ? "Tu sesión terminó. Vuelve a iniciar sesión."
        : "No se pudieron guardar los cambios. Revisa los datos e inténtalo de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  const sendEmailVerification = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile || !emailToVerify.trim() || emailToVerify.trim() === profile.email) return;
    setSendingEmail(true);
    setError(null);
    setNotice(null);
    try {
      await requestEmailChange(emailToVerify.trim());
      setNotice("Si la solicitud es válida, recibirás un enlace para confirmar el cambio. Tu correo actual sigue activo hasta entonces.");
    } catch (requestError) {
      const status = (requestError as { response?: { status?: number } }).response?.status;
      setError(status === 401
        ? "Tu sesión terminó. Vuelve a iniciar sesión."
        : "No se pudo iniciar la verificación. Comprueba la conexión e inténtalo de nuevo.");
    } finally {
      setSendingEmail(false);
    }
  };

  if (loading) {
    return <main className="mx-auto min-h-screen w-full max-w-3xl p-5" aria-busy="true"><p role="status">Cargando perfil…</p></main>;
  }

  if (!profile) {
    return (
      <main className="mx-auto min-h-screen w-full max-w-3xl p-5">
        <Button variant="ghost" onClick={onBack} aria-label="Volver a los chats"><ArrowLeft className="mr-2 h-4 w-4" />Volver</Button>
        <section className="mt-12 rounded-xl border bg-card p-6 text-center">
          <h1 className="text-xl font-semibold">No se pudo abrir tu perfil</h1>
          <p role="alert" className="mt-2 text-sm text-muted-foreground">{error}</p>
          <Button className="mt-5" onClick={() => void loadProfile()}>Reintentar</Button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-8">
        <header className="mb-8 flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={onBack} aria-label="Volver a los chats"><ArrowLeft className="h-5 w-5" /></Button>
            <div className="flex items-center gap-2.5"><AppIcon name="ajustes" className="h-8 w-8" /><div><p className="text-sm text-muted-foreground">Cuenta personal</p><h1 className="text-xl font-semibold">Tu perfil</h1></div></div>
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <Button variant="ghost" onClick={onLogout} aria-label="Cerrar sesión"><LogOut className="mr-2 h-4 w-4" />Salir</Button>
          </div>
        </header>

        {error && <p role="alert" className="mb-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">{error}</p>}
        {notice && <p role="status" className="mb-4 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">{notice}</p>}

        <section className="grid gap-6 sm:grid-cols-[200px_1fr]">
          <div className="flex flex-col items-center rounded-xl border bg-card p-6 text-center">
            <ProtectedAvatar scope="user" resourceId={profile.id} avatarUrl={profile.avatar_url} previewUrl={preview} className="h-28 w-28" fallback={<span className="text-2xl">{profile.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2)}</span>} />
            <p className="mt-4 font-medium">{profile.name}</p>
            {editing && (
              <>
                <input ref={fileInput} className="sr-only" type="file" accept={PHOTO_ACCEPT} aria-label="Seleccionar foto de perfil" onChange={(event) => selectPhoto(event.target.files?.[0])} />
                <Button type="button" variant="outline" className="mt-4" onClick={() => fileInput.current?.click()}><Camera className="mr-2 h-4 w-4" />Cambiar foto</Button>
                <p className="mt-2 text-xs text-muted-foreground">JPEG, PNG o WebP · máximo 5 MiB</p>
              </>
            )}
          </div>

          <form onSubmit={saveProfile} className="space-y-5 rounded-xl border bg-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Datos personales</h2>
              {!editing && <Button type="button" variant="outline" onClick={() => setEditing(true)}>Editar</Button>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="profile-name">Nombre</Label>
              {editing ? <Input id="profile-name" autoComplete="name" value={draftName} onChange={(event) => setDraftName(event.target.value)} required maxLength={255} /> : <p className="text-sm">{profile.name}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="profile-email">Correo actual</Label>
              <Input id="profile-email" type="email" value={profile.email} readOnly aria-describedby="email-current-note" />
              <p id="email-current-note" className="text-xs text-muted-foreground">El correo actual no cambia hasta confirmar el enlace enviado a la nueva dirección.</p>
            </div>
            {editing && <div className="space-y-2"><Label htmlFor="profile-phone">Teléfono</Label><Input id="profile-phone" type="tel" autoComplete="tel" value={draftPhone} onChange={(event) => setDraftPhone(event.target.value)} maxLength={30} /></div>}
            {!editing && <div className="space-y-2"><Label>Teléfono</Label><p className="text-sm">{profile.phone || "Sin teléfono"}</p></div>}
            {editing && <div className="flex flex-wrap gap-2"><Button type="submit" disabled={saving}><Save className="mr-2 h-4 w-4" />{saving ? "Guardando…" : "Guardar cambios"}</Button><Button type="button" variant="ghost" onClick={cancelEdit} disabled={saving}><X className="mr-2 h-4 w-4" />Cancelar</Button></div>}
          </form>
        </section>

        <form onSubmit={sendEmailVerification} className="mt-6 space-y-4 rounded-xl border bg-card p-5 sm:p-6">
          <div><h2 className="text-lg font-semibold">Cambiar correo</h2><p className="mt-1 text-sm text-muted-foreground">Te enviaremos un enlace de confirmación. El cambio no se aplica hasta que lo confirmes.</p></div>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <div className="space-y-2"><Label htmlFor="new-email">Nuevo correo electrónico</Label><Input id="new-email" type="email" autoComplete="email" value={emailToVerify} onChange={(event) => setEmailToVerify(event.target.value)} required /></div>
            <Button type="submit" disabled={sendingEmail || emailToVerify.trim() === profile.email}>{sendingEmail ? "Enviando…" : "Enviar confirmación"}</Button>
          </div>
        </form>
      </div>
    </main>
  );
}
