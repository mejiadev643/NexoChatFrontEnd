import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MessageReactionChips, ReactionPicker } from "./message-reactions";

describe("selector de reacciones", () => {
  it("mantiene los seis rápidos y permite elegir un emoji libre del panel", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<ReactionPicker ownerName="Ana" disabled={false} onSelect={onSelect} />);

    await user.click(screen.getByRole("button", { name: "Reaccionar a mensaje de Ana" }));
    const menu = screen.getByRole("menu", { name: "Reacciones para mensaje de Ana" });
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(6);

    await user.click(screen.getByRole("button", { name: "Más emojis" }));
    expect(screen.getByRole("group", { name: "Más emojis" })).toBeInTheDocument();
    expect(screen.getByText("Caras")).toBeInTheDocument();
    expect(screen.getByText("Símbolos")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reaccionar con 🚀" }));
    expect(onSelect).toHaveBeenCalledWith("🚀");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("incluye categorías de animales y banderas de países en el panel ampliado", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<ReactionPicker ownerName="Ana" disabled={false} onSelect={onSelect} />);

    await user.click(screen.getByRole("button", { name: "Reaccionar a mensaje de Ana" }));
    await user.click(screen.getByRole("button", { name: "Más emojis" }));

    expect(screen.getByText("Animales")).toBeInTheDocument();
    expect(screen.getByText("Banderas")).toBeInTheDocument();
    const spainButton = screen.getByRole("button", { name: "Reaccionar con 🇪🇸" });
    expect(spainButton.querySelector("img")).toHaveAttribute("src", "/flags/es.svg");
    await user.click(screen.getByRole("button", { name: "Reaccionar con 🐢" }));
    expect(onSelect).toHaveBeenCalledWith("🐢");

    await user.click(screen.getByRole("button", { name: "Reaccionar a mensaje de Ana" }));
    await user.click(screen.getByRole("button", { name: "Más emojis" }));
    await user.click(screen.getByRole("button", { name: "Reaccionar con 🇪🇸" }));
    expect(onSelect).toHaveBeenCalledWith("🇪🇸");
  });

  it("coloca el menú en un portal fijo limitado al viewport", async () => {
    const user = userEvent.setup();
    render(<ReactionPicker ownerName="Ana" disabled={false} onSelect={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Reaccionar a mensaje de Ana" }));
    const menu = screen.getByRole("menu", { name: "Reacciones para mensaje de Ana" });
    const panel = menu.parentElement as HTMLElement;

    // El portal vive en <body>, no dentro de la burbuja.
    expect(panel.parentElement).toBe(document.body);
    expect(panel.style.position).toBe("fixed");
    expect(parseInt(panel.style.left, 10)).toBeGreaterThanOrEqual(8);
    expect(parseInt(panel.style.top, 10)).toBeGreaterThanOrEqual(8);
  });

  it("se mantiene dentro del panel de mensajes cuando la ventana es estrecha", async () => {
    const boundary = document.createElement("div");
    vi.spyOn(boundary, "getBoundingClientRect").mockReturnValue({
      left: 300, right: 900, top: 0, bottom: 700, width: 600, height: 700, x: 300, y: 0, toJSON: () => ({}),
    } as DOMRect);
    const user = userEvent.setup();
    render(
      <ReactionPicker
        ownerName="Ana"
        disabled={false}
        boundaryRef={{ current: boundary }}
        onSelect={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Reaccionar a mensaje de Ana" }));
    const panel = screen.getByRole("menu", { name: "Reacciones para mensaje de Ana" }).parentElement as HTMLElement;

    // No invade la barra lateral (izquierda del panel) ni sale por la derecha.
    const left = parseInt(panel.style.left, 10);
    const width = parseInt(panel.style.width, 10);
    expect(left).toBeGreaterThanOrEqual(308);
    expect(left + width).toBeLessThanOrEqual(892);
  });

  it("permite pegar un emoji válido en el campo libre", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<ReactionPicker ownerName="Ana" disabled={false} onSelect={onSelect} />);

    await user.click(screen.getByRole("button", { name: "Reaccionar a mensaje de Ana" }));
    await user.click(screen.getByRole("button", { name: "Más emojis" }));
    const input = screen.getByLabelText("Emoji libre");
    await user.click(input);
    await user.paste("🍕");
    await user.click(screen.getByRole("button", { name: "Usar" }));

    expect(onSelect).toHaveBeenCalledWith("🍕");
  });

  it("rechaza texto que no es un emoji y muestra un error en español", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<ReactionPicker ownerName="Ana" disabled={false} onSelect={onSelect} />);

    await user.click(screen.getByRole("button", { name: "Reaccionar a mensaje de Ana" }));
    await user.click(screen.getByRole("button", { name: "Más emojis" }));
    const input = screen.getByLabelText("Emoji libre");
    await user.type(input, "hola");
    await user.click(screen.getByRole("button", { name: "Usar" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Escribe o pega un emoji válido, sin texto ni espacios.");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("mueve el foco con flechas dentro del panel y cierra con Escape", async () => {
    const user = userEvent.setup();
    render(<ReactionPicker ownerName="Ana" disabled={false} onSelect={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Reaccionar a mensaje de Ana" }));
    await user.click(screen.getByRole("button", { name: "Más emojis" }));

    const first = screen.getByRole("button", { name: "Reaccionar con 😀" });
    first.focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("button", { name: "Reaccionar con 😃" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Más emojis" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("notifica apertura y cierre para que el dashboard no cierre el chat con Escape", async () => {
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(
      <ReactionPicker
        ownerName="Ana"
        disabled={false}
        onSelect={vi.fn()}
        onOpenChange={onOpenChange}
      />,
    );

    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await user.click(screen.getByRole("button", { name: "Reaccionar a mensaje de Ana" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    await user.keyboard("{Escape}");
    await waitFor(() => expect(onOpenChange).toHaveBeenLastCalledWith(false));
  });
});

describe("chips de reacción", () => {
  it("muestra emojis libres como chips interactivos", () => {
    const onToggle = vi.fn();
    render(
      <MessageReactionChips
        reactions={[{ emoji: "🚀", count: 2, reacted_by_me: true }]}
        archived={false}
        busy={false}
        onToggle={onToggle}
      />,
    );

    const chip = screen.getByRole("button", { name: "🚀, 2 reacciones. Quitar mi reacción" });
    expect(chip).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(chip);
    expect(onToggle).toHaveBeenCalledWith("🚀");
  });

  it("en un mensaje archivado los chips libres no son interactivos", () => {
    render(
      <MessageReactionChips
        reactions={[{ emoji: "🚀", count: 2, reacted_by_me: true }]}
        archived
        busy={false}
        onToggle={vi.fn()}
      />,
    );

    const chip = screen.getByLabelText("🚀, 2 reacciones");
    expect(chip.tagName).toBe("SPAN");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("dibuja las reacciones con bandera como imagen local", () => {
    render(
      <MessageReactionChips
        reactions={[{ emoji: "🇪🇸", count: 1, reacted_by_me: false }]}
        archived={false}
        busy={false}
        onToggle={vi.fn()}
      />,
    );

    const chip = screen.getByRole("button", { name: "🇪🇸, 1 reacción. Reaccionar con 🇪🇸" });
    expect(chip.querySelector("img")).toHaveAttribute("src", "/flags/es.svg");
  });
});
