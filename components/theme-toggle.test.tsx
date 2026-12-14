import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const themeMock = vi.hoisted(() => ({
  resolvedTheme: "light" as string | undefined,
  setTheme: vi.fn(),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: themeMock.resolvedTheme, setTheme: themeMock.setTheme }),
}));

import { ThemeToggle } from "./theme-toggle";

describe("ThemeToggle", () => {
  beforeEach(() => {
    themeMock.resolvedTheme = "light";
    themeMock.setTheme.mockReset();
  });

  it("activa el modo oscuro y expone aria-pressed y la etiqueta en español", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ThemeToggle />);

    const button = screen.getByRole("button", { name: "Activar modo oscuro" });
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).toHaveAttribute("aria-pressed", "false");

    await user.click(button);
    expect(themeMock.setTheme).toHaveBeenCalledWith("dark");

    // Simula que next-themes ya aplicó la clase oscura en <html>.
    themeMock.resolvedTheme = "dark";
    rerender(<ThemeToggle />);

    const darkButton = screen.getByRole("button", { name: "Desactivar modo oscuro" });
    expect(darkButton).toHaveAttribute("aria-pressed", "true");
    await user.click(darkButton);
    expect(themeMock.setTheme).toHaveBeenCalledWith("light");
  });
});
