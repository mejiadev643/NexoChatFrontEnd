"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Chat, ChatParticipant, GroupProfile, GroupRole, UserSearchResult } from "@/interfaces/ChatInterface";
import ProtectedAvatar from "./protected-avatar";
import { PHOTO_ACCEPT, validatePhoto } from "@/lib/uploads";
import {
  acceptOwnershipTransfer,
  addGroupParticipants,
  archiveGroup,
  cancelOwnershipTransfer,
  declineOwnershipTransfer,
  fetchGroupProfile,
  leaveGroup,
  proposeOwnershipTransfer,
  removeGroupParticipant,
  searchUsers,
  updateGroup,
  updateParticipantRole,
  uploadGroupAvatar,
} from "@/services/chats";

interface GroupProfilePanelProps {
  chat: Chat;
  userId: number;
  refreshKey?: number;
  // Presencia en vivo (canal `online`); si falta, se usa el valor REST.
  isOnline?: (person: { id: number; is_online?: boolean | null }) => boolean | null;
  onClose: () => void;
  onUpdated: (chat: GroupProfile) => void;
  onArchived: () => void;
  onLeft: () => void;
}

function roleOf(participant: ChatParticipant, profile: GroupProfile): GroupRole {
  if (participant.id === profile.created_by) return "creator";
  return participant.role ?? participant.pivot?.role ?? "member";
}

function roleLabel(role: GroupRole): string {
  return role === "creator" ? "Creador" : role === "admin" ? "Administrador" : "Miembro";
}

function presenceText(isOnline?: boolean | null): string {
  if (isOnline === true) return "En línea";
  if (isOnline === false) return "Desconectado";
  return "";
}

function errorText(error: unknown): string {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 401) return "Tu sesión terminó. Vuelve a iniciar sesión.";
  if (status === 403) return "No tienes permiso para realizar esta acción.";
  if (status === 422) return "La solicitud no es válida o se alcanzó el límite de participantes.";
  return "No se pudo completar la acción. Comprueba la conexión e inténtalo de nuevo.";
}

export default function GroupProfilePanel({ chat, userId, refreshKey = 0, isOnline, onClose, onUpdated, onArchived, onLeft }: GroupProfilePanelProps) {
  const [profile, setProfile] = useState<GroupProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [searching, setSearching] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const role = profile?.participants.find((person) => person.id === userId)
    ? roleOf(profile.participants.find((person) => person.id === userId)!, profile)
    : "member";
  const archived = Boolean(profile?.archived_at);
  const onlineOf = (person: { id: number; is_online?: boolean | null }) => (
    isOnline ? isOnline(person) : person.is_online ?? null
  );
  const canManage = !archived && (role === "creator" || role === "admin");
  const availableSlots = Math.max(0, 100 - (profile?.participants.length ?? 100));
  const pending = profile?.pending_transfer ?? null;
  const pendingRequester = pending ? profile?.participants.find((person) => person.id === pending.requested_by_id) : null;
  const pendingTarget = pending ? profile?.participants.find((person) => person.id === pending.target_id) : null;
  const isTransferTarget = Boolean(pending && pending.target_id === userId);
  const isTransferRequester = Boolean(pending && pending.requested_by_id === userId);

  const loadProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const group = await fetchGroupProfile(chat.id);
      setProfile(group);
      setName(group.name ?? "");
      onUpdated(group);
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadProfile(); }, [chat.id, refreshKey]);

  useEffect(() => {
    panelRef.current?.querySelector<HTMLElement>("button, input")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const users = await searchUsers(query.trim());
        if (!cancelled) setResults(users);
      } catch (requestError) {
        if (!cancelled) setError(errorText(requestError));
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query]);

  useEffect(() => () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  const currentIds = useMemo(() => new Set(profile?.participants.map((person) => person.id) ?? []), [profile]);
  const uniqueSelected = useMemo(() => [...new Set(selectedIds)], [selectedIds]);

  const commitProfile = (updated: GroupProfile) => {
    setProfile(updated);
    setName(updated.name ?? "");
    onUpdated(updated);
  };

  const saveName = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile || !canManage || name.trim() === (profile.name ?? "")) return;
    setBusy(true); setError(null); setNotice(null);
    try { commitProfile(await updateGroup(profile.id, name.trim())); setNotice("Nombre del grupo actualizado."); }
    catch (requestError) { setError(errorText(requestError)); }
    finally { setBusy(false); }
  };

  const choosePhoto = async (file?: File) => {
    if (!file || !profile) return;
    const problem = validatePhoto(file);
    if (problem) { setError(problem); return; }
    const preview = URL.createObjectURL(file);
    setPhotoPreview(preview);
    setBusy(true); setError(null); setNotice(null);
    try {
      // La carga sólo devuelve avatar_url; se fusiona para no perder participantes ni rol.
      const { avatar_url } = await uploadGroupAvatar(profile.id, file);
      commitProfile({ ...profile, avatar_url });
      setNotice("Foto del grupo actualizada.");
    }
    catch (requestError) { setError(errorText(requestError)); }
    finally { setBusy(false); }
  };

  const togglePerson = (id: number) => {
    setSelectedIds((previous) => previous.includes(id)
      ? previous.filter((selectedId) => selectedId !== id)
      : previous.length < availableSlots ? [...new Set([...previous, id])] : previous);
    setError(null);
  };

  const addSelected = async () => {
    if (!profile || uniqueSelected.length === 0 || !canManage) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      commitProfile(await addGroupParticipants(profile.id, uniqueSelected));
      setSelectedIds([]); setQuery(""); setResults([]); setNotice("Participantes agregados.");
    } catch (requestError) { setError(errorText(requestError)); }
    finally { setBusy(false); }
  };

  const removePerson = async (person: ChatParticipant) => {
    if (!profile || !window.confirm(`¿Quitar a ${person.name} del grupo?`)) return;
    setBusy(true); setError(null); setNotice(null);
    try { await removeGroupParticipant(profile.id, person.id); await loadProfile(); setNotice("Participante retirado."); }
    catch (requestError) { setError(errorText(requestError)); }
    finally { setBusy(false); }
  };

  const changeRole = async (person: ChatParticipant, nextRole: "admin" | "member") => {
    if (!profile || !window.confirm(`¿Cambiar el rol de ${person.name} a ${roleLabel(nextRole).toLowerCase()}?`)) return;
    setBusy(true); setError(null); setNotice(null);
    try { await updateParticipantRole(profile.id, person.id, nextRole); await loadProfile(); setNotice("Rol actualizado."); }
    catch (requestError) { setError(errorText(requestError)); }
    finally { setBusy(false); }
  };

  const transfer = async (person: ChatParticipant) => {
    if (!profile || role !== "creator" || !window.confirm(`¿Proponer a ${person.name} como nuevo creador? El cambio sólo ocurrirá si acepta.`)) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      await proposeOwnershipTransfer(profile.id, person.id);
      // Refresca para mostrar la oferta pendiente y permitir cancelarla.
      await loadProfile();
      setNotice("La propuesta quedó pendiente de aceptación. Los roles no cambian todavía.");
    } catch (requestError) { setError(errorText(requestError)); }
    finally { setBusy(false); }
  };

  const acceptTransfer = async () => {
    if (!profile || !pending || !isTransferTarget || !window.confirm("¿Aceptar la propiedad del grupo? Pasarás a ser creador y la persona actual quedará como administradora.")) return;
    setBusy(true); setError(null); setNotice(null);
    try { await acceptOwnershipTransfer(profile.id); await loadProfile(); setNotice("Ahora eres creador del grupo."); }
    catch (requestError) { setError(errorText(requestError)); }
    finally { setBusy(false); }
  };

  const cancelTransfer = async () => {
    if (!profile || !pending || !isTransferRequester || !window.confirm("¿Cancelar la oferta de transferencia pendiente?")) return;
    setBusy(true); setError(null); setNotice(null);
    try { await cancelOwnershipTransfer(profile.id); await loadProfile(); setNotice("Oferta de transferencia cancelada. Los roles no cambiaron."); }
    catch (requestError) { setError(errorText(requestError)); }
    finally { setBusy(false); }
  };

  const declineTransfer = async () => {
    if (!profile || !pending || !isTransferTarget || !window.confirm("¿Rechazar la oferta de transferencia?")) return;
    setBusy(true); setError(null); setNotice(null);
    try { await declineOwnershipTransfer(profile.id); await loadProfile(); setNotice("Oferta de transferencia rechazada. Los roles no cambiaron."); }
    catch (requestError) { setError(errorText(requestError)); }
    finally { setBusy(false); }
  };

  const archive = async () => {
    if (!profile || role !== "creator" || !window.confirm("¿Archivar este grupo? Se conservarán el historial y los archivos en modo de solo lectura.")) return;
    setBusy(true); setError(null); setNotice(null);
    try { await archiveGroup(profile.id); await loadProfile(); setNotice("Grupo archivado. El historial y los archivos siguen disponibles en modo de lectura."); onArchived(); }
    catch (requestError) { setError(errorText(requestError)); }
    finally { setBusy(false); }
  };

  const leave = async () => {
    if (!profile || role === "creator" || archived || !window.confirm("¿Salir de este grupo?")) return;
    setBusy(true); setError(null);
    try { await leaveGroup(profile.id); onLeft(); }
    catch (requestError) { setError(errorText(requestError)); }
    finally { setBusy(false); }
  };

  return (
    <section ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="group-profile-title" className="fixed inset-0 z-50 overflow-y-auto bg-background/95 p-3 backdrop-blur-sm sm:p-8">
      <div className="mx-auto my-2 max-h-[calc(100vh-1rem)] w-full max-w-2xl overflow-y-auto rounded-xl border bg-card p-4 shadow-xl sm:my-6 sm:p-7">
        <header className="mb-6 flex items-start justify-between gap-4 border-b pb-4">
          <div><p className="text-sm text-muted-foreground">Conversación grupal</p><h2 id="group-profile-title" className="text-xl font-semibold">Perfil del grupo</h2></div>
          <Button type="button" variant="ghost" onClick={onClose}>Cerrar</Button>
        </header>
        {loading && <p role="status">Cargando grupo…</p>}
        {!loading && !profile && <div><p role="alert">{error ?? "No se pudo cargar el grupo."}</p><Button className="mt-3" onClick={() => void loadProfile()}>Reintentar</Button></div>}
        {profile && <>
          {error && <p role="alert" className="mb-4 rounded-md border border-destructive/40 p-3 text-sm">{error}</p>}
          {notice && <p role="status" className="mb-4 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">{notice}</p>}
          {pending && <section aria-labelledby="pending-transfer-title" className="mb-5 rounded-lg border border-amber-300/70 bg-amber-50/60 p-4">
            <h3 id="pending-transfer-title" className="font-semibold">Transferencia pendiente</h3>
            <p className="mt-1 text-sm">{pendingRequester?.name ?? "El creador"} propuso a {pendingTarget?.name ?? "otra persona"} como nuevo creador. Los roles no cambian hasta que la persona destinataria acepte.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {isTransferTarget && <Button type="button" size="sm" disabled={busy} onClick={() => void acceptTransfer()}>Aceptar transferencia</Button>}
              {isTransferTarget && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void declineTransfer()}>Rechazar transferencia</Button>}
              {isTransferRequester && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void cancelTransfer()}>Cancelar oferta</Button>}
            </div>
          </section>}
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <ProtectedAvatar scope="conversation" resourceId={profile.id} avatarUrl={profile.avatar_url} previewUrl={photoPreview} className="h-16 w-16" fallback={<span aria-hidden="true">👥</span>} />
              <div><p className="font-semibold">{profile.name || "Grupo sin nombre"}</p><p className="text-sm text-muted-foreground">{profile.participants.length} de 100 participantes</p>{archived && <p className="mt-1 text-sm font-medium text-amber-700">Archivado · solo lectura</p>}</div>
            </div>
            {canManage && <div className="flex flex-wrap gap-2">
              <input ref={photoInput} className="sr-only" type="file" accept={PHOTO_ACCEPT} aria-label="Seleccionar foto del grupo" onChange={(event) => void choosePhoto(event.target.files?.[0])} />
              <Button type="button" variant="outline" disabled={busy} onClick={() => photoInput.current?.click()}>Cambiar foto</Button>
              <span className="self-center text-xs text-muted-foreground">JPEG, PNG o WebP · máximo 5 MiB</span>
            </div>}
          </div>

          {canManage && <form onSubmit={saveName} className="mt-6 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
            <div className="space-y-2"><Label htmlFor="group-name">Nombre del grupo</Label><Input id="group-name" value={name} onChange={(event) => setName(event.target.value)} /></div>
            <Button type="submit" variant="outline" disabled={busy || name.trim() === (profile.name ?? "")}>Guardar nombre</Button>
          </form>}

          <section className="mt-7" aria-labelledby="group-members-title">
            <h3 id="group-members-title" className="mb-3 font-semibold">Participantes</h3>
            <ul className="divide-y rounded-lg border">
              {profile.participants.map((person) => {
                const personRole = roleOf(person, profile);
                const mayManagePerson = canManage && person.id !== profile.created_by && (role === "creator" || personRole === "member");
                return <li key={person.id} className="flex flex-wrap items-center gap-3 p-3">
                  <ProtectedAvatar scope="user" resourceId={person.id} avatarUrl={person.avatar_url} className="h-10 w-10" fallback={person.name.slice(0, 1)} />
                  <div className="min-w-0 flex-1"><p className="truncate font-medium">{person.name}{person.id === userId ? " (tú)" : ""}</p><p className="text-xs text-muted-foreground">{roleLabel(personRole)}{presenceText(onlineOf(person)) ? ` · ${presenceText(onlineOf(person))}` : ""}</p></div>
                  {role === "creator" && !pending && person.id !== profile.created_by && !archived && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void transfer(person)}>Proponer transferencia</Button>}
                  {mayManagePerson && <div className="flex flex-wrap gap-2">
                    {role === "creator" && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void changeRole(person, personRole === "admin" ? "member" : "admin")}>{personRole === "admin" ? "Hacer miembro" : "Hacer admin"}</Button>}
                    <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => void removePerson(person)}>Quitar</Button>
                  </div>}
                </li>;
              })}
            </ul>
          </section>

          {canManage && <section className="mt-7 space-y-3" aria-labelledby="add-members-title">
            <div><h3 id="add-members-title" className="font-semibold">Agregar participantes</h3><p className="text-sm text-muted-foreground">Puedes seleccionar hasta {availableSlots} persona{availableSlots === 1 ? "" : "s"} más. El límite cuenta a todos los participantes, incluido el creador.</p></div>
            <div className="space-y-2"><Label htmlFor="group-search">Buscar personas por nombre o correo</Label><Input id="group-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Escribe para buscar" /></div>
            {searching && <p role="status" className="text-sm">Buscando…</p>}
            {query.trim() && !searching && results.length === 0 && <p className="text-sm text-muted-foreground">No hay personas disponibles para agregar.</p>}
            {results.length > 0 && <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border">
              {results.filter((person) => !currentIds.has(person.id)).map((person) => {
                const checked = uniqueSelected.includes(person.id);
                const disabled = !checked && (availableSlots === 0 || uniqueSelected.length >= availableSlots);
                return <li key={person.id} className="flex items-center gap-3 p-2">
                  <input id={`group-person-${person.id}`} type="checkbox" checked={checked} disabled={disabled || busy} onChange={() => togglePerson(person.id)} className="h-4 w-4 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" />
                  <label htmlFor={`group-person-${person.id}`} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <ProtectedAvatar scope="user" resourceId={person.id} avatarUrl={person.avatar_url} className="h-8 w-8" fallback={person.name.slice(0, 1)} /><span className="truncate">{person.name}{presenceText(onlineOf(person)) ? <span className="ml-2 text-xs text-muted-foreground">{presenceText(onlineOf(person))}</span> : null}</span>
                  </label>
                </li>;
              })}
            </ul>}
            <Button type="button" onClick={() => void addSelected()} disabled={busy || uniqueSelected.length === 0}>Agregar seleccionados ({uniqueSelected.length})</Button>
          </section>}

          <footer className="mt-8 flex flex-wrap gap-2 border-t pt-5">
            {role !== "creator" && !archived && <Button type="button" variant="outline" disabled={busy} onClick={() => void leave()}>Salir del grupo</Button>}
            {role === "creator" && !archived && <Button type="button" variant="destructive" disabled={busy} onClick={() => void archive()}>Archivar grupo</Button>}
          </footer>
        </>}
      </div>
    </section>
  );
}
