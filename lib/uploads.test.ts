import { describe, expect, it } from "vitest";
import {
  MAX_ATTACHMENT_BYTES,
  MAX_PHOTO_BYTES,
  validateAttachment,
  validatePhoto,
  withDerivedAttachmentName,
} from "./uploads";

describe("validación de archivos en la interfaz", () => {
  it("acepta fotos JPEG/PNG/WebP hasta 5 MiB y rechaza el exceso", () => {
    expect(validatePhoto(new File(["img"], "foto.jpg", { type: "image/jpeg" }))).toBeNull();
    expect(validatePhoto(new File([new Uint8Array(MAX_PHOTO_BYTES + 1)], "foto.png", { type: "image/png" }))).toMatch(/5 MiB/);
    expect(validatePhoto(new File(["vector"], "foto.svg", { type: "image/svg+xml" }))).toMatch(/JPEG, PNG o WebP/);
  });

  it("aplica allowlist, coherencia MIME/extensión y límite de 25 MiB", () => {
    expect(validateAttachment(new File(["documento"], "nota.txt", { type: "text/plain" }))).toBeNull();
    expect(validateAttachment(new File(["archivo"], "programa.exe", { type: "application/x-msdownload" }))).toMatch(/no está permitido/);
    expect(validateAttachment(new File(["imagen"], "imagen.svg", { type: "image/svg+xml" }))).toMatch(/no está permitido/);
    expect(validateAttachment(new File([new Uint8Array(MAX_ATTACHMENT_BYTES + 1)], "grande.pdf", { type: "application/pdf" }))).toMatch(/25 MiB/);
  });

  it("deriva un nombre coherente cuando el archivo pegado no lo trae", () => {
    const png = withDerivedAttachmentName(new File(["img"], "", { type: "image/png" }));
    const jpeg = withDerivedAttachmentName(new File(["img"], "", { type: "image/jpeg" }));
    const existing = new File(["img"], "foto.webp", { type: "image/webp" });

    expect(png.name).toBe("imagen.png");
    expect(validateAttachment(png)).toBeNull();
    expect(jpeg.name).toBe("imagen.jpg");
    expect(validateAttachment(jpeg)).toBeNull();
    expect(withDerivedAttachmentName(existing)).toBe(existing);
  });

  it("acepta audio MP3/OGG/WAV/WebM y avisa del límite con el mensaje de audio", () => {
    expect(validateAttachment(new File(["mp3"], "nota.mp3", { type: "audio/mpeg" }))).toBeNull();
    expect(validateAttachment(new File(["ogg"], "nota.ogg", { type: "audio/ogg" }))).toBeNull();
    expect(validateAttachment(new File(["wav"], "nota.wav", { type: "audio/wav" }))).toBeNull();
    expect(validateAttachment(new File(["wav"], "nota.wav", { type: "audio/x-wav" }))).toBeNull();
    expect(validateAttachment(new File(["webm"], "nota.webm", { type: "audio/webm" }))).toBeNull();
    // El WebM de vídeo sigue permitido: el backend decide el tipo final.
    expect(validateAttachment(new File(["webm"], "video.webm", { type: "video/webm" }))).toBeNull();
    expect(validateAttachment(new File(["falso"], "nota.webm", { type: "audio/mpeg" }))).toMatch(/no está permitido/);
    expect(validateAttachment(new File([new Uint8Array(MAX_ATTACHMENT_BYTES + 1)], "nota.mp3", { type: "audio/mpeg" }))).toBe("El audio supera el límite de 25 MiB.");
  });
});
