"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";

const MAX_RECORDING_SECONDS = 120;
const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
] as const;

type RecorderStatus = "idle" | "solicitando-permiso" | "grabando" | "listo" | "error";

interface AudioRecorderProps {
  disabled?: boolean;
  onSend: (file: File) => Promise<void>;
}

function formatTime(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safeSeconds / 60)}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function extensionForMime(mime: string): string {
  return mime.startsWith("audio/ogg") ? "ogg" : "webm";
}

// Grabador nativo con MediaRecorder. No usa librerías externas ni envía el
// audio hasta que la persona confirma la vista previa.
export default function AudioRecorder({ disabled = false, onSend }: AudioRecorderProps) {
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const cancelledRef = useRef(false);
  const previewUrlRef = useRef<string | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  const clearPreview = () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setPreviewUrl(null);
    setFile(null);
  };

  const resetToIdle = () => {
    clearTimer();
    stopTracks();
    clearPreview();
    setElapsed(0);
    setError(null);
    setNotice(null);
    setAnnouncement("");
    setStatus("idle");
  };

  // Al desmontar se liberan micrófono, temporizador y object URL local.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelledRef.current = true;
      clearTimer();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch { /* el navegador ya lo detuvo */ }
      }
      stopTracks();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    };
    // Sólo debe ejecutarse al montar/desmontar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopRecording = () => {
    clearTimer();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stopTracks();
  };

  const startRecording = async () => {
    if (disabled || uploading || status === "grabando" || status === "solicitando-permiso") return;
    clearPreview();
    setError(null);
    setNotice(null);
    setAnnouncement("");
    setElapsed(0);
    setStatus("solicitando-permiso");

    const MediaRecorderConstructor = typeof window === "undefined" ? undefined : window.MediaRecorder;
    // En HTTP por IP el navegador bloquea micrófono (contexto no seguro):
    // se explica y se ofrece subir un archivo en su lugar.
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      setError("La grabación necesita HTTPS o localhost. En la red local puedes adjuntar un archivo de audio.");
      setStatus("error");
      return;
    }
    if (
      !MediaRecorderConstructor
      || typeof MediaRecorderConstructor.isTypeSupported !== "function"
      || !navigator.mediaDevices?.getUserMedia
    ) {
      setError("Este navegador no permite grabar audio. Puedes adjuntar un archivo de audio.");
      setStatus("error");
      return;
    }

    const mimeType = MIME_CANDIDATES.find((candidate) => MediaRecorderConstructor.isTypeSupported(candidate));
    if (!mimeType) {
      setError("Este navegador no permite grabar audio.");
      setStatus("error");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("No se pudo acceder al micrófono. Revisa los permisos del navegador.");
      setStatus("error");
      return;
    }

    if (!mountedRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    cancelledRef.current = false;
    streamRef.current = stream;
    chunksRef.current = [];

    try {
      const recorder = new MediaRecorderConstructor(stream, { mimeType });
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        clearTimer();
        stopTracks();
        if (cancelledRef.current || !mountedRef.current) return;

        const detectedMime = (recorder.mimeType || mimeType).split(";")[0];
        const chunks = chunksRef.current;
        chunksRef.current = [];
        if (chunks.length === 0) {
          setError("No se pudo crear la nota de voz. Inténtalo de nuevo.");
          setStatus("error");
          return;
        }

        const blob = new Blob(chunks, { type: detectedMime });
        const extension = extensionForMime(detectedMime);
        const recording = new File(
          [blob],
          `nota-de-voz-${Date.now()}.${extension}`,
          { type: detectedMime },
        );
        const nextPreviewUrl = URL.createObjectURL(recording);
        previewUrlRef.current = nextPreviewUrl;
        setFile(recording);
        setPreviewUrl(nextPreviewUrl);
        setStatus("listo");
        setAnnouncement("Grabación lista para enviar.");
      };

      recorder.start();
    } catch {
      stopTracks();
      setError("No se pudo iniciar la grabación. Inténtalo de nuevo.");
      setStatus("error");
      return;
    }

    setStatus("grabando");
    setAnnouncement("Grabando nota de voz.");
    const startedAt = Date.now();
    timerRef.current = window.setInterval(() => {
      const seconds = Math.min(
        MAX_RECORDING_SECONDS,
        Math.floor((Date.now() - startedAt) / 1000),
      );
      setElapsed(seconds);
      if (seconds === MAX_RECORDING_SECONDS - 10) {
        setAnnouncement("Quedan 10 segundos de grabación.");
      }
      if (seconds >= MAX_RECORDING_SECONDS) {
        setNotice("La grabación alcanzó el máximo de 2 minutos.");
        setAnnouncement("La grabación se detuvo al alcanzar el máximo de 2 minutos.");
        stopRecording();
      }
    }, 1000);
  };

  const cancelRecording = () => {
    cancelledRef.current = true;
    clearTimer();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch { /* ya detenido */ }
    }
    recorderRef.current = null;
    chunksRef.current = [];
    stopTracks();
    resetToIdle();
  };

  const sendRecording = async () => {
    if (!file || uploading) return;
    setUploading(true);
    setError(null);
    try {
      await onSend(file);
      if (mountedRef.current) resetToIdle();
    } catch {
      if (mountedRef.current) {
        setError("No se pudo enviar la nota de voz. Inténtalo de nuevo.");
        setStatus("error");
      }
    } finally {
      if (mountedRef.current) setUploading(false);
    }
  };

  if (status === "idle") {
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-full"
        aria-label="Grabar nota de voz"
        disabled={disabled}
        onClick={() => void startRecording()}
      >
        <Mic className="h-4 w-4" aria-hidden="true" />
      </Button>
    );
  }

  return (
    <div className="absolute bottom-full left-0 right-0 z-20 mb-2 rounded-lg border bg-popover p-3 shadow-lg">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {status === "solicitando-permiso" && (
          <p role="status" className="text-muted-foreground">Solicitando permiso del micrófono…</p>
        )}

        {status === "grabando" && (
          <>
            <span className="inline-flex items-center gap-1 font-medium text-destructive">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-destructive" />
              Grabando
            </span>
            <span aria-hidden="true" className="tabular-nums">{formatTime(elapsed)} / 2:00</span>
            <Button type="button" size="sm" variant="outline" onClick={stopRecording}>
              <Square className="h-4 w-4" aria-hidden="true" />
              Detener grabación
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={cancelRecording}>
              Cancelar grabación
            </Button>
          </>
        )}

        {(status === "listo" || (status === "error" && Boolean(file))) && file && (
          <>
            {previewUrl && (
              <audio
                controls
                src={previewUrl}
                aria-label="Vista previa de la nota de voz"
                className="min-w-[180px] flex-1"
              />
            )}
            <span className="text-xs text-muted-foreground">{formatFileSize(file.size)}</span>
            <Button type="button" size="sm" disabled={uploading} onClick={() => void sendRecording()}>
              {uploading ? "Enviando…" : status === "error" ? "Reintentar envío" : "Enviar nota de voz"}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={uploading} onClick={resetToIdle}>
              Descartar
            </Button>
          </>
        )}

        {status === "error" && !file && (
          <>
            <p role="alert" className="text-destructive">{error}</p>
            <Button type="button" size="sm" variant="outline" onClick={() => void startRecording()}>
              Reintentar grabación
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={resetToIdle}>
              Cancelar
            </Button>
          </>
        )}
      </div>

      {status === "error" && file && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      {uploading && <p role="status" className="mt-2 text-xs text-muted-foreground">Enviando nota de voz…</p>}
      {notice && <p role="status" className="mt-2 text-xs text-muted-foreground">{notice}</p>}
      {announcement && <p role="status" className="sr-only">{announcement}</p>}
    </div>
  );
}
