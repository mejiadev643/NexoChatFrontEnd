import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AudioRecorder from "./audio-recorder";

const mocks = vi.hoisted(() => ({ getUserMedia: vi.fn() }));

class FakeMediaRecorder {
  static isTypeSupported = vi.fn((type: string) => type === "audio/webm;codecs=opus");
  static instances: FakeMediaRecorder[] = [];

  state: "inactive" | "recording" = "inactive";
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;

  constructor(_stream: MediaStream, options?: { mimeType?: string }) {
    this.mimeType = options?.mimeType ?? "";
    FakeMediaRecorder.instances.push(this);
  }

  start() {
    this.state = "recording";
  }

  stop() {
    if (this.state === "inactive") return;
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["nota"], { type: this.mimeType.split(";")[0] }) });
    this.onstop?.();
  }
}

const stopTrack = vi.fn();
const fakeStream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;

describe("grabador de audio", () => {
  beforeEach(() => {
    mocks.getUserMedia.mockReset().mockResolvedValue(fakeStream);
    stopTrack.mockReset();
    FakeMediaRecorder.instances = [];
    FakeMediaRecorder.isTypeSupported.mockClear();
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: { getUserMedia: mocks.getUserMedia },
      configurable: true,
    });
    Object.defineProperty(window, "MediaRecorder", {
      value: FakeMediaRecorder,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, "createObjectURL", {
      value: vi.fn().mockReturnValue("blob:grabacion"),
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    delete (window.navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
  });

  it("graba, muestra el temporizador, detiene, previsualiza y envía un WebM", async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<AudioRecorder onSend={onSend} />);

    await user.click(screen.getByRole("button", { name: "Grabar nota de voz" }));

    expect(await screen.findByText("Grabando")).toBeInTheDocument();
    expect(screen.getByText("0:00 / 2:00")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Detener grabación" }));

    const preview = await screen.findByLabelText("Vista previa de la nota de voz");
    expect(preview).toHaveAttribute("src", "blob:grabacion");
    expect(stopTrack).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Enviar nota de voz" }));
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));

    const file = onSend.mock.calls[0][0] as File;
    expect(file).toBeInstanceOf(File);
    expect(file.type).toBe("audio/webm");
    expect(file.name).toMatch(/^nota-de-voz-\d+\.webm$/);
    await waitFor(() => expect(screen.getByRole("button", { name: "Grabar nota de voz" })).toBeInTheDocument());
  });

  it("se detiene automáticamente a los 120 segundos con aviso y libera el micrófono", async () => {
    vi.useFakeTimers();
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(<AudioRecorder onSend={onSend} />);

    fireEvent.click(screen.getByRole("button", { name: "Grabar nota de voz" }));
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByText("Grabando")).toBeInTheDocument();

    await act(async () => { vi.advanceTimersByTime(120_000); });

    expect(screen.getByText("La grabación alcanzó el máximo de 2 minutos.")).toBeInTheDocument();
    expect(screen.getByLabelText("Vista previa de la nota de voz")).toBeInTheDocument();
    expect(stopTrack).toHaveBeenCalled();
  });

  it("muestra un error claro si se deniega el permiso del micrófono", async () => {
    mocks.getUserMedia.mockRejectedValue(new DOMException("denegado", "NotAllowedError"));
    const user = userEvent.setup();
    render(<AudioRecorder onSend={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Grabar nota de voz" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo acceder al micrófono. Revisa los permisos del navegador.",
    );
    expect(screen.getByRole("button", { name: "Reintentar grabación" })).toBeInTheDocument();
  });

  it("avisa si el navegador no soporta MediaRecorder", async () => {
    delete (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    const user = userEvent.setup();
    render(<AudioRecorder onSend={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Grabar nota de voz" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Este navegador no permite grabar audio.");
  });

  it("cancelar detiene las pistas y no deja vista previa ni envío", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<AudioRecorder onSend={onSend} />);

    await user.click(screen.getByRole("button", { name: "Grabar nota de voz" }));
    await screen.findByText("Grabando");
    await user.click(screen.getByRole("button", { name: "Cancelar grabación" }));

    expect(stopTrack).toHaveBeenCalled();
    expect(screen.queryByLabelText("Vista previa de la nota de voz")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Grabar nota de voz" })).toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();
  });

  it("si falla la subida conserva la vista previa y permite reintentar el envío", async () => {
    const onSend = vi.fn().mockRejectedValueOnce(new Error("sin red")).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    render(<AudioRecorder onSend={onSend} />);

    await user.click(screen.getByRole("button", { name: "Grabar nota de voz" }));
    await user.click(await screen.findByRole("button", { name: "Detener grabación" }));
    await user.click(await screen.findByRole("button", { name: "Enviar nota de voz" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo enviar la nota de voz. Inténtalo de nuevo.",
    );
    expect(screen.getByLabelText("Vista previa de la nota de voz")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reintentar envío" }));

    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Grabar nota de voz" })).toBeInTheDocument());
  });
});
