"use client";

import { useEffect, useId, useRef, useState } from "react";
import type {
  ChangeEvent,
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  STICKER_ASPECT_OPTIONS,
  clampStickerOffset,
  detectStickerAspect,
  drawStickerCrop,
  exportStickerBlob,
  formatAspectRatio,
  stickerOutputSize,
} from "@/lib/sticker-crop";
import type { CropOffset, StickerAspect } from "@/lib/sticker-crop";
import {
  MAX_STICKER_BYTES,
  STICKER_ACCEPT,
  isAnimatedSticker,
  isHorizontalSticker,
  isVerticalSticker,
  stickerErrorMessage,
  validateStickerImage,
} from "@/lib/stickers";
import {
  createSticker,
  createStickerCollection,
  type Sticker,
  type StickerCollection,
} from "@/services/stickers";

interface StickerCreateDialogProps {
  collections: StickerCollection[];
  onClose: () => void;
  onCreated: (sticker: Sticker) => Promise<void> | void;
  onSessionExpired: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  startOffset: CropOffset;
  ratioX: number;
  ratioY: number;
}

function animatedAspectError(naturalWidth: number, naturalHeight: number): string {
  const ratio = formatAspectRatio(naturalWidth, naturalHeight);
  return ratio
    ? `La proporción de la imagen (${ratio}) no es válida. Usa una imagen 4:4, 9:16 o 16:9.`
    : "La proporción de la imagen no es válida. Usa una imagen 4:4, 9:16 o 16:9.";
}

const ASPECT_INPUT_KEYS: Record<StickerAspect, string> = {
  "4:4": "square",
  "9:16": "vertical",
  "16:9": "horizontal",
};

export default function StickerCreateDialog({
  collections,
  onClose,
  onCreated,
  onSessionExpired,
}: StickerCreateDialogProps) {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [isAnimated, setIsAnimated] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
  const [aspect, setAspect] = useState<StickerAspect>("4:4");
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<CropOffset>({ x: 0, y: 0 });
  const [destination, setDestination] = useState("favorites");
  const [newCollectionName, setNewCollectionName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sourceImageRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const destinationId = useId();
  const newCollectionId = useId();
  const aspectId = useId();

  const outputSize = stickerOutputSize(aspect);
  // Los animados no se recortan: se valida su proporción natural (3 % de tolerancia).
  const animatedAspect = isAnimated && imageLoaded
    ? detectStickerAspect(imageSize?.width ?? 0, imageSize?.height ?? 0)
    : null;
  const invalidAnimatedAspect = isAnimated && imageLoaded && !animatedAspect;

  // Enfoca el cierre al abrir y devuelve el foco al cerrar; Escape cierra sólo el modal.
  useEffect(() => {
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      restoreFocusRef.current?.focus();
    };
  }, [onClose]);

  // La URL local de la imagen se revoca al cambiarla o cerrar el modal.
  useEffect(() => {
    if (!sourceUrl) return;
    return () => URL.revokeObjectURL(sourceUrl);
  }, [sourceUrl]);

  // Cada imagen nueva reinicia el encuadre y la selección de destino.
  useEffect(() => {
    setImageLoaded(false);
    setImageSize(null);
    setAspect("4:4");
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setDestination("favorites");
    setNewCollectionName("");
    setError(null);
  }, [sourceUrl]);

  // Detecta si el archivo elegido es GIF o WebP animado para omitir el recorte.
  useEffect(() => {
    if (!sourceFile) {
      setIsAnimated(false);
      return;
    }
    let cancelled = false;
    setIsAnimated(false);
    void isAnimatedSticker(sourceFile)
      .then((animated) => {
        if (!cancelled) setIsAnimated(animated);
      })
      .catch(() => {
        if (!cancelled) setIsAnimated(false);
      });
    return () => { cancelled = true; };
  }, [sourceFile]);

  // Dibuja el recorte cada vez que cambia la imagen, la proporción, el zoom o el arrastre.
  useEffect(() => {
    if (!imageLoaded || isAnimated) return;
    const canvas = canvasRef.current;
    const image = sourceImageRef.current;
    if (!canvas || !image) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    try {
      drawStickerCrop(ctx, image, zoom, offset, stickerOutputSize(aspect));
    } catch {
      setError("No se pudo mostrar la vista previa del recorte.");
    }
  }, [imageLoaded, isAnimated, zoom, offset, aspect]);

  const chooseImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const issue = validateStickerImage(file);
    if (issue) {
      setError(issue);
      event.target.value = "";
      return;
    }
    setError(null);
    setSourceFile(file);
    setSourceUrl(URL.createObjectURL(file));
  };

  const updateZoom = (nextZoom: number) => {
    const clampedZoom = Math.max(1, Math.min(3, nextZoom));
    setZoom(clampedZoom);
    const image = sourceImageRef.current;
    if (image && image.naturalWidth && image.naturalHeight) {
      setOffset((current) => clampStickerOffset(current, image, clampedZoom, outputSize));
    }
  };

  const changeAspect = (nextAspect: StickerAspect) => {
    setAspect(nextAspect);
    const image = sourceImageRef.current;
    if (image && image.naturalWidth && image.naturalHeight) {
      const nextSize = stickerOutputSize(nextAspect);
      setOffset((current) => clampStickerOffset(current, image, zoom, nextSize));
    }
  };

  const moveOffset = (deltaX: number, deltaY: number) => {
    const image = sourceImageRef.current;
    if (!image) return;
    setOffset((current) => clampStickerOffset(
      { x: current.x + deltaX, y: current.y + deltaY },
      image,
      zoom,
      outputSize,
    ));
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!imageLoaded) return;
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    event.preventDefault();
    if (typeof canvas.setPointerCapture === "function") {
      try { canvas.setPointerCapture(event.pointerId); } catch { /* jsdom */ }
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startOffset: offset,
      ratioX: rect.width > 0 ? outputSize.width / rect.width : 1,
      ratioY: rect.height > 0 ? outputSize.height / rect.height : 1,
    };
    setDragging(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const image = sourceImageRef.current;
    if (!image) return;
    const deltaX = (event.clientX - drag.startX) * drag.ratioX;
    const deltaY = (event.clientY - drag.startY) * drag.ratioY;
    setOffset(clampStickerOffset(
      { x: drag.startOffset.x + deltaX, y: drag.startOffset.y + deltaY },
      image,
      zoom,
      outputSize,
    ));
  };

  const endDrag = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
      setDragging(false);
    }
  };

  const handleCanvasKeyDown = (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
    if (!imageLoaded) return;
    const step = event.shiftKey ? 24 : 8;
    if (event.key === "ArrowLeft") { event.preventDefault(); moveOffset(-step, 0); }
    else if (event.key === "ArrowRight") { event.preventDefault(); moveOffset(step, 0); }
    else if (event.key === "ArrowUp") { event.preventDefault(); moveOffset(0, -step); }
    else if (event.key === "ArrowDown") { event.preventDefault(); moveOffset(0, step); }
  };

  const resetCrop = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const image = sourceImageRef.current;
    if (!sourceFile || !sourceUrl || !imageLoaded || !image) {
      setError("Elige una imagen JPG, PNG, WebP o GIF de hasta 2.5 MiB.");
      return;
    }
    const trimmedCollection = newCollectionName.trim();
    if (destination === "new") {
      if (!trimmedCollection) {
        setError("Escribe un nombre para la nueva colección.");
        return;
      }
      if (trimmedCollection.length > 60) {
        setError("El nombre no puede superar 60 caracteres.");
        return;
      }
    }
    setUploading(true);
    setError(null);
    try {
      // Los animados se suben tal cual (sin recorte); sus dimensiones naturales
      // deben ser 4:4, 9:16 o 16:9. Se valida antes de crear colecciones auxiliares.
      const animated = await isAnimatedSticker(sourceFile).catch(() => false);
      if (animated && !detectStickerAspect(image.naturalWidth, image.naturalHeight)) {
        setError(animatedAspectError(image.naturalWidth, image.naturalHeight));
        return;
      }

      let collectionId: number | null = null;
      let isFavorite = false;
      if (destination === "favorites") {
        isFavorite = true;
      } else if (destination === "new") {
        const created = await createStickerCollection(trimmedCollection);
        collectionId = created.id;
      } else {
        collectionId = Number(destination.replace("collection:", ""));
      }

      // Los estáticos pasan por el recorte de la proporción elegida (4:4, 9:16 o 16:9).
      let blob: Blob;
      if (animated) {
        blob = sourceFile;
      } else {
        blob = await exportStickerBlob(
          image,
          zoom,
          clampStickerOffset(offset, image, zoom, outputSize),
          outputSize,
        );
        if (blob.size > MAX_STICKER_BYTES) {
          setError("El sticker recortado supera 2.5 MiB. Prueba con otra imagen.");
          return;
        }
      }
      const sticker = await createSticker(blob, { collectionId, isFavorite });
      await onCreated(sticker);
      onClose();
    } catch (requestError) {
      if ((requestError as { response?: { status?: number } })?.response?.status === 401) {
        onSessionExpired();
      }
      setError(stickerErrorMessage(
        requestError,
        "No se pudo crear el sticker. Inténtalo de nuevo.",
        destination === "new"
          ? "La colección no es válida o ya existe un sticker con esos datos."
          : "La imagen no es válida o supera el tamaño permitido.",
      ));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-background/95 p-3 backdrop-blur-sm sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-sticker-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !uploading) onClose();
      }}
    >
      <form
        onSubmit={submit}
        className="mx-auto my-4 w-full max-w-lg rounded-xl border bg-card p-4 shadow-xl sm:my-6 sm:p-6"
      >
        <header className="mb-4 flex items-start justify-between gap-4 border-b pb-4">
          <div>
            <p className="text-sm text-muted-foreground">Nuevo sticker</p>
            <h2 id="create-sticker-title" className="text-xl font-semibold">Crear sticker</h2>
          </div>
          <Button
            ref={closeRef}
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Cerrar creación de sticker"
            disabled={uploading}
            onClick={onClose}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </Button>
        </header>

        {error && (
          <p role="alert" className="mb-4 rounded-md border border-destructive/40 p-3 text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="space-y-2">
          <Label htmlFor="sticker-image-input">Imagen para crear sticker</Label>
          <input
            ref={fileInputRef}
            id="sticker-image-input"
            type="file"
            accept={STICKER_ACCEPT}
            aria-label="Imagen para crear sticker"
            className="sr-only"
            onChange={chooseImage}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              Elegir imagen
            </Button>
            {sourceFile && (
              <span className="text-xs text-muted-foreground">
                {sourceFile.name || "imagen"} · {formatBytes(sourceFile.size)}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">JPG, PNG, WebP o GIF · máximo 2.5 MiB.</p>
        </div>

        {sourceUrl && (
          <div className="mt-4 space-y-3">
            <img
              ref={sourceImageRef}
              src={sourceUrl}
              alt=""
              aria-hidden="true"
              data-sticker-source="true"
              className="sr-only"
              onLoad={(event) => {
                const loaded = event.currentTarget;
                setImageSize({ width: loaded.naturalWidth, height: loaded.naturalHeight });
                setImageLoaded(true);
              }}
              onError={() => {
                setImageLoaded(false);
                setImageSize(null);
                setError("No se pudo cargar la imagen. Prueba con otro archivo.");
              }}
            />

            {isAnimated ? (
              <div className="flex flex-col items-center gap-3">
                <img
                  src={sourceUrl}
                  alt="Vista previa del sticker animado"
                  className={
                    isVerticalSticker(imageSize)
                      ? "h-80 w-auto max-w-full rounded-lg border bg-muted object-contain"
                      : isHorizontalSticker(imageSize)
                        ? "aspect-video w-64 max-w-full rounded-lg border bg-muted object-contain"
                        : "h-64 w-64 max-w-full rounded-lg border bg-muted object-contain"
                  }
                />
                {imageLoaded && imageSize && (
                  animatedAspect ? (
                    <p role="status" className="text-center text-xs text-muted-foreground">
                      Proporción detectada: {animatedAspect}
                    </p>
                  ) : (
                    <p role="alert" className="text-center text-sm text-destructive">
                      {animatedAspectError(imageSize.width, imageSize.height)}
                    </p>
                  )
                )}
                <p role="status" className="text-center text-xs text-muted-foreground">
                  Los stickers animados se guardan sin recorte
                </p>
              </div>
            ) : (
              <>
                <fieldset className="rounded-lg border p-3">
                  <legend className="px-1 text-sm font-medium">Proporción</legend>
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {STICKER_ASPECT_OPTIONS.map((option) => {
                      const size = stickerOutputSize(option.value);
                      const inputId = `${aspectId}-${ASPECT_INPUT_KEYS[option.value]}`;
                      return (
                        <div key={option.value} className="flex items-center gap-2">
                          <input
                            id={inputId}
                            type="radio"
                            name="sticker-aspect"
                            value={option.value}
                            checked={aspect === option.value}
                            disabled={uploading}
                            onChange={() => changeAspect(option.value)}
                          />
                          <label htmlFor={inputId} className="text-sm">{option.label}</label>
                          <span className="text-xs text-muted-foreground">
                            {size.width} × {size.height} px
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="flex flex-col items-center gap-3">
                  <canvas
                    ref={canvasRef}
                    width={outputSize.width}
                    height={outputSize.height}
                    tabIndex={0}
                    aria-label="Vista previa del recorte"
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    onKeyDown={handleCanvasKeyDown}
                    className={`${
                      aspect === "9:16"
                        ? "aspect-[9/16] w-44"
                        : aspect === "16:9"
                          ? "aspect-video w-64"
                          : "aspect-square w-64"
                    } max-w-full touch-none rounded-lg border bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                      dragging ? "cursor-grabbing" : "cursor-grab"
                    }`}
                  />
                  <p className="text-center text-xs text-muted-foreground">
                    Arrastra la imagen o usa las flechas para encuadrar en proporción {aspect}. Se guardará en {outputSize.width} × {outputSize.height} px.
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="sticker-zoom">Zoom</Label>
                    <span aria-live="polite" className="text-xs text-muted-foreground">{zoom.toFixed(1)}×</span>
                  </div>
                  <input
                    id="sticker-zoom"
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={zoom}
                    disabled={uploading}
                    onChange={(event) => updateZoom(Number(event.target.value))}
                    className="w-full accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  />
                  <Button type="button" variant="link" size="sm" className="px-0" disabled={uploading} onClick={resetCrop}>
                    Restablecer encuadre
                  </Button>
                </div>
              </>
            )}

            <fieldset className="space-y-2 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">Guardar en</legend>
              <div className="flex items-center gap-2">
                <input
                  id={`${destinationId}-favorites`}
                  type="radio"
                  name="sticker-destination"
                  value="favorites"
                  checked={destination === "favorites"}
                  disabled={uploading}
                  onChange={(event) => setDestination(event.target.value)}
                />
                <label htmlFor={`${destinationId}-favorites`} className="text-sm">Favoritos</label>
              </div>
              {collections.map((collection) => {
                const value = `collection:${collection.id}`;
                return (
                  <div key={collection.id} className="flex items-center gap-2">
                    <input
                      id={`${destinationId}-${collection.id}`}
                      type="radio"
                      name="sticker-destination"
                      value={value}
                      checked={destination === value}
                      disabled={uploading}
                      onChange={(event) => setDestination(event.target.value)}
                    />
                    <label htmlFor={`${destinationId}-${collection.id}`} className="text-sm">
                      {collection.name}
                    </label>
                  </div>
                );
              })}
              <div className="flex items-center gap-2">
                <input
                  id={`${destinationId}-new`}
                  type="radio"
                  name="sticker-destination"
                  value="new"
                  checked={destination === "new"}
                  disabled={uploading}
                  onChange={(event) => setDestination(event.target.value)}
                />
                <label htmlFor={`${destinationId}-new`} className="text-sm">Nueva colección</label>
              </div>
              {destination === "new" && (
                <div className="space-y-1 pt-1">
                  <Label htmlFor={newCollectionId}>Nombre de la nueva colección</Label>
                  <Input
                    id={newCollectionId}
                    value={newCollectionName}
                    maxLength={60}
                    disabled={uploading}
                    onChange={(event) => setNewCollectionName(event.target.value)}
                    autoComplete="off"
                  />
                </div>
              )}
            </fieldset>
          </div>
        )}

        <footer className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={uploading} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={uploading || !imageLoaded || invalidAnimatedAspect}>
            {uploading ? "Guardando…" : "Guardar sticker"}
          </Button>
        </footer>
      </form>
    </div>
  );
}
