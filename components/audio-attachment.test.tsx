import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AudioAttachment from "./audio-attachment";

const mocks = vi.hoisted(() => ({ download: vi.fn() }));

vi.mock("@/services/chats", () => ({
  downloadMessageAttachment: mocks.download,
}));

describe("reproductor de audio", () => {
  beforeEach(() => {
    mocks.download.mockReset();
    Object.defineProperty(URL, "createObjectURL", {
      value: vi.fn().mockImplementation((blob: Blob) => `blob:${blob.type}`),
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
  });

  it("solicita el adjunto autenticado, reproduce sin autoplay y revoca la URL al desmontar", async () => {
    mocks.download.mockResolvedValue(new Blob(["audio"], { type: "audio/webm" }));
    const { unmount } = render(<AudioAttachment messageId={44} label="Nota de voz de Ana Prueba" />);

    await waitFor(() => expect(mocks.download).toHaveBeenCalledWith(44));
    const audio = await screen.findByLabelText("Nota de voz de Ana Prueba");
    expect(audio).toHaveAttribute("src", "blob:audio/webm");
    expect(audio).toHaveAttribute("controls");
    expect(audio).toHaveProperty("autoplay", false);

    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:audio/webm");
  });

  it("revoca la URL anterior al cambiar de mensaje", async () => {
    mocks.download
      .mockResolvedValueOnce(new Blob(["uno"], { type: "audio/ogg" }))
      .mockResolvedValueOnce(new Blob(["dos"], { type: "audio/mpeg" }));

    const { rerender, unmount } = render(<AudioAttachment messageId={1} label="Nota de voz de Ana" />);
    await screen.findByLabelText("Nota de voz de Ana");

    rerender(<AudioAttachment messageId={2} label="Nota de voz de Ana" />);

    await waitFor(() => expect(mocks.download).toHaveBeenCalledWith(2));
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:audio/ogg"));

    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:audio/mpeg");
  });

  it("muestra un error accesible si falla la descarga", async () => {
    mocks.download.mockRejectedValue(new Error("sin red"));

    render(<AudioAttachment messageId={44} label="Nota de voz de Ana" />);

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar la nota de voz.");
  });
});
