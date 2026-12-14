import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "./theme-provider";

describe("ThemeProvider", () => {
  afterEach(() => {
    document.documentElement.className = "";
    window.localStorage.clear();
  });

  it("aplica la clase dark en <html> con attribute=class", async () => {
    render(
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
        <p>Contenido</p>
      </ThemeProvider>,
    );

    expect(screen.getByText("Contenido")).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
  });
});
