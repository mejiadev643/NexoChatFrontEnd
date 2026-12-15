import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderFlagEmojis, renderMessageContent, trimUrlCandidate } from "@/lib/message-content";

function renderContent(
  content: string,
  mentions?: Array<{ id: number; name: string }>,
  mentionAll = false,
  own = false,
) {
  const { container } = render(
    <p>{renderMessageContent(content, mentions, own, mentionAll)}</p>,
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

  it("resalta @todos con <mark> sólo si mention_all está activo y respeta fronteras", () => {
    const highlighted = renderContent("Hola @todos, (@todos) y @todos!", undefined, true);
    const marks = Array.from(highlighted.querySelectorAll("mark"));
    expect(marks).toHaveLength(3);
    expect(marks.every((mark) => mark.textContent === "@todos")).toBe(true);
    expect(marks[0].className).toContain("text-primary");

    const own = renderContent("Gracias @todos", undefined, true, true);
    const ownMark = own.querySelector("mark");
    expect(ownMark).toHaveTextContent("@todos");
    expect(ownMark?.className).toContain("text-primary-foreground");

    const withoutFlag = renderContent("Hola @todos, (@todos) y @todos!");
    expect(withoutFlag.querySelectorAll("mark")).toHaveLength(0);

    const boundaries = renderContent(
      "@todos2 @todostenis correo@todos @Todos @TODOS @@todos",
      undefined,
      true,
    );
    expect(boundaries.querySelectorAll("mark")).toHaveLength(0);

    // Fronteras Unicode: letras no latinas también bloquean el token.
    const unicodeBoundaries = renderContent("мама@todos y @todosя", undefined, true);
    expect(unicodeBoundaries.querySelectorAll("mark")).toHaveLength(0);
    const normalWithUnicode = renderContent("мама, @todos y @todosя", undefined, true);
    expect(normalWithUnicode.querySelectorAll("mark")).toHaveLength(1);
    expect(normalWithUnicode.querySelector("mark")).toHaveTextContent("@todos");
  });

  it("no resalta @todos dentro de URLs ni duplica nodos con menciones personales", () => {
    const container = renderContent(
      "Hola @Ana Prueba y @todos, mira https://ejemplo.test/@todos y di @todos",
      [{ id: 8, name: "Ana Prueba" }],
      true,
    );

    const marks = Array.from(container.querySelectorAll("mark")).map((mark) => mark.textContent);
    expect(marks).toEqual(["@Ana Prueba", "@todos", "@todos"]);
    const links = Array.from(container.querySelectorAll("a"));
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "https://ejemplo.test/@todos");
    expect(links[0].querySelector("mark")).toBeNull();
    expect(container.textContent).toContain("Hola @Ana Prueba y @todos, mira https://ejemplo.test/@todos y di @todos");

    // Si una mención personal se llama «todos», el token se resalta una sola vez.
    const sameToken = renderContent("@todos", [{ id: 9, name: "todos" }], true);
    expect(sameToken.querySelectorAll("mark")).toHaveLength(1);
  });

  it("renderiza @todos con mention_all como texto plano seguro", () => {
    const container = renderContent(
      "<b>@todos</b><img src=x onerror=alert(1)> @todos",
      undefined,
      true,
    );

    // Ambos @todos están delimitados por signos (no por letras), así que se
    // resaltan, pero las etiquetas HTML siguen siendo texto plano inerte.
    const marks = Array.from(container.querySelectorAll("mark"));
    expect(marks.map((mark) => mark.textContent)).toEqual(["@todos", "@todos"]);
    expect(container.querySelector("b")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("<b>@todos</b><img src=x onerror=alert(1)> @todos");
  });

  it("muestra banderas soportadas como SVG local dentro del texto", () => {
    const container = renderContent("Hola 🇪🇸 y 🇲🇽, gracias");
    const flags = Array.from(container.querySelectorAll("img"));

    expect(flags).toHaveLength(2);
    expect(flags[0]).toHaveAttribute("src", "/flags/es.svg");
    expect(flags[0]).toHaveAttribute("alt", "Bandera de España");
    expect(flags[1]).toHaveAttribute("src", "/flags/mx.svg");
    expect(flags[1]).toHaveAttribute("alt", "Bandera de México");
    expect(container.textContent).toContain("Hola");
    expect(container.textContent).toContain("gracias");

    const preview = render(<p>{renderFlagEmojis("Último 🇲🇽")}</p>).container;
    expect(preview.querySelector("img")).toHaveAttribute("src", "/flags/mx.svg");
  });
});
