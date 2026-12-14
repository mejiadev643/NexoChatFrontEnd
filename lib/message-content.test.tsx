import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderMessageContent, trimUrlCandidate } from "@/lib/message-content";

function renderContent(content: string, mentions?: Array<{ id: number; name: string }>) {
  const { container } = render(
    <p>{renderMessageContent(content, mentions, false)}</p>,
  );
  return container;
}

describe("contenido de mensaje con enlaces", () => {
  it("enlaza dos URLs http(s) y recorta la puntuación final", () => {
    const container = renderContent("Mira https://uno.example/ruta y http://dos.example/otra. Gracias");
    const links = Array.from(container.querySelectorAll("a"));

    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "https://uno.example/ruta");
    expect(links[1]).toHaveAttribute("href", "http://dos.example/otra");
    expect(links[1].textContent).toBe("http://dos.example/otra");
    expect(container.textContent).toContain("http://dos.example/otra. Gracias");

    for (const link of links) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow");
      expect(link.className).toContain("underline");
      expect(link.className).toContain("focus-visible:outline");
    }
  });

  it("recorta paréntesis, corchetes y comillas finales sin comerse paréntesis balanceados", () => {
    expect(trimUrlCandidate("https://ejemplo.test/ruta).")).toBe("https://ejemplo.test/ruta");
    expect(trimUrlCandidate("https://ejemplo.test/ruta]")).toBe("https://ejemplo.test/ruta");
    expect(trimUrlCandidate("https://ejemplo.test/ruta}")).toBe("https://ejemplo.test/ruta");
    expect(trimUrlCandidate("https://es.wikipedia.org/wiki/Ana_(desambiguación)")).toBe(
      "https://es.wikipedia.org/wiki/Ana_(desambiguación)",
    );

    const container = renderContent("(ver https://ejemplo.test/ruta) y \"https://ejemplo.test/cita\".");
    const links = Array.from(container.querySelectorAll("a"));
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "https://ejemplo.test/ruta",
      "https://ejemplo.test/cita",
    ]);
    expect(container.textContent).toContain("(ver https://ejemplo.test/ruta)");
    expect(container.textContent).toContain("\"https://ejemplo.test/cita\".");
  });

  it("mantiene las menciones intactas alrededor de los enlaces y no resalta dentro de la URL", () => {
    const container = renderContent(
      "Hola @Ana Prueba, mira https://ejemplo.test/@Ana y saluda a @Ana Prueba",
      [{ id: 8, name: "Ana Prueba" }],
    );

    const marks = Array.from(container.querySelectorAll("mark"));
    expect(marks).toHaveLength(2);
    expect(marks[0]).toHaveTextContent("@Ana Prueba");
    const links = Array.from(container.querySelectorAll("a"));
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "https://ejemplo.test/@Ana");
    expect(links[0].querySelector("mark")).toBeNull();
  });

  it("no enlaza esquemas peligrosos ni interpreta HTML del usuario", () => {
    const container = renderContent(
      "javascript:alert(1) data:text/html,hola <script>alerta</script> https://seguro.test/doc",
    );
    const links = Array.from(container.querySelectorAll("a"));

    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "https://seguro.test/doc");
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("javascript:alert(1)");
    expect(container.textContent).toContain("data:text/html,hola");
    expect(container.textContent).toContain("<script>alerta</script>");
  });
});
