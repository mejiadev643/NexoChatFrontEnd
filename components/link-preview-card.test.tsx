import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LinkPreview } from "@/interfaces/MessageInterface";
import LinkPreviewCard from "./link-preview-card";

const mocks = vi.hoisted(() => ({ fetchPreviewImage: vi.fn() }));

vi.mock("@/services/chats", () => ({
  fetchMessagePreviewImage: mocks.fetchPreviewImage,
}));

function preview(overrides: Partial<LinkPreview> = {}): LinkPreview {
  return {
    url: "https://ejemplo.test/noticia",
    title: "Título de prueba",
    description: "Descripción breve de la noticia",
    site_name: "Ejemplo",
    image_url: "/api/messages/44/preview-image",
    ...overrides,
  };
}

describe("tarjeta de vista previa", () => {
  beforeEach(() => {
    mocks.fetchPreviewImage.mockReset().mockResolvedValue(new Blob(["img"], { type: "image/png" }));
    Object.defineProperty(URL, "createObjectURL", {
      value: vi.fn().mockImplementation((blob: Blob) => `blob:${blob.type}`),
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
  });

  it("muestra la tarjeta con imagen autenticada por blob, abre de forma segura y revoca al desmontar", async () => {
    const remote = "https://remoto.example/foto.png";
    const { unmount } = render(
      <LinkPreviewCard messageId={44} preview={preview({ image_url: remote })} />,
    );

    const link = screen.getByRole("link", {
      name: "Abrir enlace: Título de prueba (se abre en una pestaña nueva)",
    });
    expect(link).toHaveAttribute("href", "https://ejemplo.test/noticia");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow");
    expect(screen.getByText("Ejemplo")).toBeInTheDocument();
    expect(screen.getByText("Título de prueba")).toBeInTheDocument();
    expect(screen.getByText("Descripción breve de la noticia")).toBeInTheDocument();

    const image = await waitFor(() => {
      const element = link.querySelector("img");
      expect(element).not.toBeNull();
      return element as HTMLImageElement;
    });
    expect(mocks.fetchPreviewImage).toHaveBeenCalledWith(44);
    expect(image).toHaveAttribute("src", "blob:image/png");
    expect(image.getAttribute("src")).not.toContain("remoto.example");

    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:image/png");
  });

  it("muestra la tarjeta sin imagen cuando no hay image_url y no pide el binario", () => {
    render(<LinkPreviewCard messageId={44} preview={preview({ image_url: null })} />);

    expect(screen.getByRole("link", { name: /Abrir enlace: Título de prueba/ })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(mocks.fetchPreviewImage).not.toHaveBeenCalled();
  });

  it("mantiene la tarjeta sin imagen si la descarga autenticada falla", async () => {
    mocks.fetchPreviewImage.mockRejectedValue(new Error("sin red"));

    render(<LinkPreviewCard messageId={44} preview={preview()} />);

    expect(screen.getByRole("link", { name: /Abrir enlace: Título de prueba/ })).toBeInTheDocument();
    await waitFor(() => expect(mocks.fetchPreviewImage).toHaveBeenCalledWith(44));
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("Descripción breve de la noticia")).toBeInTheDocument();
  });

  it("no muestra tarjeta vacía sin título ni descripción", () => {
    render(
      <LinkPreviewCard
        messageId={44}
        preview={preview({ title: null, description: null, site_name: "Sitio" })}
      />,
    );

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByText("Sitio")).not.toBeInTheDocument();
    expect(mocks.fetchPreviewImage).not.toHaveBeenCalled();
  });

  it("descarta URLs no http(s) y nunca crea un enlace sin rel seguro", () => {
    render(
      <LinkPreviewCard
        messageId={44}
        preview={preview({ url: "javascript:alert(1)" })}
      />,
    );

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
