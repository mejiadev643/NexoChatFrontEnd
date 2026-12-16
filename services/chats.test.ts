import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw";
import { deleteConversation, downloadViewOnceAttachment, editMessage, fetchChats, fetchGroupProfile, fetchMessagePreviewImage, fetchMessages, pinMessage, searchUsers, sendMessage, unpinMessage, uploadGroupAvatar, uploadMessageAttachment, viewOnceMessage } from "@/services/chats";
import { addMessageReaction, removeMessageReaction } from "@/services/chats";
import { uploadProfileAvatar } from "@/services/profile";
import api from "@/services/network";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

describe("servicios de chats", () => {
  it("limita los resultados de búsqueda a campos permitidos incluso si la respuesta incluye datos privados", async () => {
    server.use(http.get("http://localhost:8000/api/users/search", ({ request }) => {
      const url = new URL(request.url);
      expect(url.searchParams.get("query")).toBe("ana@example.test");
      return HttpResponse.json([{
        id: 8,
        name: "Ana Prueba",
        avatar_url: null,
        is_online: true,
        email: "ana@example.test",
        phone: "+100000000",
      }]);
    }));

    const results = await searchUsers("ana@example.test");

    expect(results).toEqual([{ id: 8, name: "Ana Prueba", avatar_url: null, is_online: true }]);
    expect(JSON.stringify(results)).not.toContain("email");
    expect(JSON.stringify(results)).not.toContain("phone");
  });

  it("elimina correo, teléfono y paths de adjuntos de conversaciones y participantes", async () => {
    server.use(http.get("http://localhost:8000/api/conversations", () => HttpResponse.json([{
      id: 3,
      name: null,
      is_group: false,
      avatar_url: null,
      created_by: 1,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      unread_count: 0,
      pivot: { user_id: 1, conversation_id: 3, last_read_at: null },
      participants: [{ id: 8, name: "Ana", avatar_url: null, is_online: true, email: "ana@example.test", phone: "+100000000" }],
      latest_message: {
        id: 4,
        conversation_id: 3,
        user_id: 8,
        content: "Hola",
        type: "file",
        file_path: "/private/local/path",
        created_at: "2026-01-01T00:00:00Z",
        reactions: [{ emoji: "👍", count: 2, reacted_by_me: true, user_id: 9, name: "Tercero" }],
      },
    }])));

    const chats = await fetchChats();
    const serialized = JSON.stringify(chats);

    expect(serialized).not.toContain("ana@example.test");
    expect(serialized).not.toContain("+100000000");
    expect(serialized).not.toContain("/private/local/path");
    expect(serialized).not.toContain("Tercero");
    expect(chats[0].latest_message?.reactions).toEqual([{ emoji: "👍", count: 2, reacted_by_me: true }]);
    expect(chats[0].participants[0]).toEqual({ id: 8, name: "Ana", avatar_url: null, is_online: true, role: undefined, pivot: undefined });
  });

  it("consume las respuestas reales de carga de avatar personal y grupal", async () => {
    const post = vi.spyOn(api, "post")
      .mockResolvedValueOnce({ data: { message: "Foto personal actualizada.", avatar_url: "/api/users/2/avatar" } } as never)
      .mockResolvedValueOnce({ data: { message: "Foto grupal actualizada.", avatar_url: "/api/conversations/25/avatar" } } as never);
    const photo = new File(["imagen"], "avatar.png", { type: "image/png" });

    await expect(uploadProfileAvatar(photo)).resolves.toEqual({ avatar_url: "/api/users/2/avatar" });
    await expect(uploadGroupAvatar(25, photo)).resolves.toEqual({ avatar_url: "/api/conversations/25/avatar" });
    expect(post).toHaveBeenNthCalledWith(1, "/api/profile/avatar", expect.any(FormData), expect.any(Object));
    expect(post).toHaveBeenNthCalledWith(2, "/api/conversations/25/avatar", expect.any(FormData), expect.any(Object));
  });

  it("mapea el perfil grupal con su shape propio, sin inventar campos de la lista de chats", async () => {
    server.use(http.get("http://localhost:8000/api/conversations/25", () => HttpResponse.json({
      id: 25,
      name: "Equipo",
      is_group: true,
      avatar_url: "/api/conversations/25/avatar",
      created_by: 1,
      archived_at: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-02T00:00:00Z",
      pending_transfer: { id: 9, requested_by_id: 1, target_id: 3, created_at: "2026-01-02T00:00:00Z" },
      participants: [{ id: 1, name: "Creadora", avatar_url: null, is_online: true, role: "creator" }],
    })));

    const profile = await fetchGroupProfile(25);

    expect(profile).toMatchObject({
      id: 25,
      name: "Equipo",
      created_by: 1,
      pending_transfer: { id: 9, requested_by_id: 1, target_id: 3 },
      participants: [{ id: 1, name: "Creadora", role: "creator" }],
    });
    expect(profile).not.toHaveProperty("unread_count");
    expect(profile).not.toHaveProperty("latest_message");
    expect(profile).not.toHaveProperty("pivot");
  });

  it("conserva reply_to autorizado en el mapper aunque el mensaje citado no se haya cargado", async () => {
    server.use(http.get("http://localhost:8000/api/conversations/25/messages", () => HttpResponse.json([{
      id: 70,
      conversation_id: 25,
      user_id: 3,
      content: "Mi respuesta",
      type: "text",
      created_at: "2026-01-03T00:00:00Z",
      user: { id: 3, name: "Miembro", avatar_url: null },
      reply_to_message_id: 4,
      reply_to: {
        id: 4,
        user_id: 1,
        user: { id: 1, name: "Creadora", avatar_url: null },
        excerpt: "Texto anterior fuera de la página",
      },
    }])));

    const messages = await fetchMessages(25);

    expect(messages[0].reply_to).toEqual({
      id: 4,
      user_id: 1,
      user: { id: 1, name: "Creadora", avatar_url: null },
      excerpt: "Texto anterior fuera de la página",
    });
  });

  it("pide mensajes anteriores con before_id/limit y mantiene la carga por defecto", async () => {
    const urls: URL[] = [];
    server.use(http.get("http://localhost:8000/api/conversations/25/messages", ({ request }) => {
      urls.push(new URL(request.url));
      return HttpResponse.json([]);
    }));

    await fetchMessages(25);
    await fetchMessages(25, { beforeId: 40, limit: 20 });

    expect(urls[0].searchParams.get("before_id")).toBeNull();
    expect(urls[0].searchParams.get("after_id")).toBeNull();
    expect(urls[0].searchParams.get("from_unread")).toBeNull();
    expect(urls[0].searchParams.get("limit")).toBeNull();
    expect(urls[1].searchParams.get("before_id")).toBe("40");
    expect(urls[1].searchParams.get("after_id")).toBeNull();
    expect(urls[1].searchParams.get("limit")).toBe("20");
  });

  it("mapea from_unread=1 y after_id y no envía from_unread=0", async () => {
    const urls: URL[] = [];
    server.use(http.get("http://localhost:8000/api/conversations/25/messages", ({ request }) => {
      urls.push(new URL(request.url));
      return HttpResponse.json([]);
    }));

    await fetchMessages(25, { fromUnread: true, limit: 50 });
    await fetchMessages(25, { afterId: 80, limit: 50 });
    await fetchMessages(25, { beforeId: 40, limit: 20 });
    await fetchMessages(25, { fromUnread: false, limit: 10 });

    expect(urls[0].searchParams.get("from_unread")).toBe("1");
    expect(urls[0].searchParams.get("after_id")).toBeNull();
    expect(urls[0].searchParams.get("before_id")).toBeNull();
    expect(urls[0].searchParams.get("limit")).toBe("50");
    expect(urls[1].searchParams.get("after_id")).toBe("80");
    expect(urls[1].searchParams.get("from_unread")).toBeNull();
    expect(urls[1].searchParams.get("before_id")).toBeNull();
    expect(urls[1].searchParams.get("limit")).toBe("50");
    expect(urls[2].searchParams.get("before_id")).toBe("40");
    expect(urls[2].searchParams.get("after_id")).toBeNull();
    expect(urls[2].searchParams.get("from_unread")).toBeNull();
    expect(urls[2].searchParams.get("limit")).toBe("20");
    expect(urls[3].searchParams.get("from_unread")).toBeNull();
    expect(urls[3].searchParams.get("after_id")).toBeNull();
    expect(urls[3].searchParams.get("before_id")).toBeNull();
    expect(urls[3].searchParams.get("limit")).toBe("10");
  });

  it("normaliza reactions en los mensajes, conserva emojis libres y descarta identidades ajenas", async () => {
    server.use(http.get("http://localhost:8000/api/conversations/25/messages", () => HttpResponse.json([{
      id: 71,
      conversation_id: 25,
      user_id: 3,
      content: "Con reacciones",
      type: "text",
      created_at: "2026-01-03T00:00:00Z",
      user: { id: 3, name: "Miembro", avatar_url: null },
      reactions: [
        { emoji: "🙏", count: 1, reacted_by_me: false },
        { emoji: "👍", count: 2, reacted_by_me: true, user_id: 9, name: "Tercero" },
        { emoji: "🚀", count: 8, reacted_by_me: true },
        { emoji: "hola", count: 3, reacted_by_me: true },
      ],
    }])));

    const messages = await fetchMessages(25);

    expect(messages[0].reactions).toEqual([
      { emoji: "👍", count: 2, reacted_by_me: true },
      { emoji: "🙏", count: 1, reacted_by_me: false },
      { emoji: "🚀", count: 8, reacted_by_me: true },
    ]);
    expect(JSON.stringify(messages[0].reactions)).not.toContain("Tercero");
  });

  it("usa PUT y DELETE para crear/reemplazar y quitar la reacción, mapeando la respuesta", async () => {
    server.use(
      http.put("http://localhost:8000/api/messages/12/reaction", async ({ request }) => {
        expect(await request.json()).toEqual({ emoji: "❤️" });
        return HttpResponse.json({
          message_id: 12,
          reactions: [
            { emoji: "👍", count: 2, reacted_by_me: false },
            { emoji: "❤️", count: 1, reacted_by_me: true },
          ],
        });
      }),
      http.delete("http://localhost:8000/api/messages/12/reaction", () => HttpResponse.json({
        message_id: 12,
        reactions: [{ emoji: "👍", count: 2, reacted_by_me: false }],
      })),
    );

    await expect(addMessageReaction(12, "❤️")).resolves.toEqual({
      message_id: 12,
      reactions: [
        { emoji: "👍", count: 2, reacted_by_me: false },
        { emoji: "❤️", count: 1, reacted_by_me: true },
      ],
    });
    await expect(removeMessageReaction(12)).resolves.toEqual({
      message_id: 12,
      reactions: [{ emoji: "👍", count: 2, reacted_by_me: false }],
    });
  });

  it("normaliza menciones a {id,name}, las deduplica y las envía en JSON y multipart", async () => {
    const response = {
      id: 80,
      conversation_id: 25,
      user_id: 1,
      content: "Hola @Ana",
      type: "text",
      created_at: "2026-01-04T00:00:00Z",
      user: { id: 1, name: "Cuenta", avatar_url: null },
      mentions: [
        { id: 8, name: "Ana", email: "ana@example.test" },
        { id: 8, name: "Ana repetida" },
        { id: 0, name: "Inválida" },
        { id: 9, name: " " },
      ],
    };
    const post = vi.spyOn(api, "post")
      .mockResolvedValueOnce({ data: response } as never)
      .mockResolvedValueOnce({ data: response } as never);

    const sent = await sendMessage(25, { content: "Hola @Ana", type: "text", mentions: [8] });
    expect(post).toHaveBeenNthCalledWith(1, "/api/conversations/25/messages", {
      content: "Hola @Ana",
      type: "text",
      mentions: [8],
    });
    expect(sent.mentions).toEqual([{ id: 8, name: "Ana" }]);
    expect(JSON.stringify(sent.mentions)).not.toContain("email");

    const file = new File(["texto"], "nota.txt", { type: "text/plain" });
    const uploaded = await uploadMessageAttachment(25, file, "Hola", undefined, undefined, [8, 9, 8]);
    const uploadCall = post.mock.calls[1] as unknown as [string, FormData];
    const form = uploadCall[1];
    expect(form.getAll("mentions[]")).toEqual(["8", "9"]);
    expect(uploaded.mentions).toEqual([{ id: 8, name: "Ana" }]);
  });

  it("normaliza mention_all a booleano y lo envía en JSON y multipart cuando corresponde", async () => {
    server.use(http.get("http://localhost:8000/api/conversations/25/messages", () => HttpResponse.json([
      {
        id: 84,
        conversation_id: 25,
        user_id: 3,
        content: "@todos",
        type: "text",
        created_at: "2026-01-04T00:00:00Z",
        user: { id: 3, name: "Miembro", avatar_url: null },
        mention_all: true,
      },
      {
        id: 85,
        conversation_id: 25,
        user_id: 3,
        content: "Mensaje antiguo",
        type: "text",
        created_at: "2026-01-04T00:00:00Z",
        user: { id: 3, name: "Miembro", avatar_url: null },
      },
    ])));

    const messages = await fetchMessages(25);
    expect(messages[0].mention_all).toBe(true);
    expect(messages[1].mention_all).toBe(false);

    const response = {
      id: 86,
      conversation_id: 25,
      user_id: 1,
      content: "@todos",
      type: "text",
      created_at: "2026-01-04T00:00:00Z",
      user: { id: 1, name: "Cuenta", avatar_url: null },
      mention_all: true,
    };
    const post = vi.spyOn(api, "post")
      .mockResolvedValueOnce({ data: response } as never)
      .mockResolvedValueOnce({ data: response } as never)
      .mockResolvedValueOnce({ data: { ...response, mention_all: undefined } } as never);

    const sent = await sendMessage(25, { content: "@todos", type: "text", mention_all: true });
    expect(post).toHaveBeenNthCalledWith(1, "/api/conversations/25/messages", {
      content: "@todos",
      type: "text",
      mention_all: true,
    });
    expect(sent.mention_all).toBe(true);

    const file = new File(["texto"], "nota.txt", { type: "text/plain" });
    await uploadMessageAttachment(25, file, "@todos", undefined, undefined, undefined, false, true);
    const withMentionAll = (post.mock.calls[1] as unknown as [string, FormData])[1];
    expect(withMentionAll.get("mention_all")).toBe("true");
    expect(withMentionAll.get("view_once")).toBeNull();
    expect(withMentionAll.getAll("mentions[]")).toEqual([]);

    await uploadMessageAttachment(25, file, "Hola");
    const withoutMentionAll = (post.mock.calls[2] as unknown as [string, FormData])[1];
    expect(withoutMentionAll.get("mention_all")).toBeNull();
  });

  it("fija y quita el mensaje con PUT/DELETE y normaliza la respuesta", async () => {
    const pinnedPayload = {
      id: 71,
      conversation_id: 25,
      user_id: 3,
      content: "Mensaje fijado",
      type: "text",
      created_at: "2026-01-03T00:00:00Z",
      user: { id: 3, name: "Miembro", avatar_url: null, email: "miembro@example.test" },
      // Campos fuera de contrato que no deben llegar a la UI.
      file_path: "/private/local/path",
      reactions: [{ emoji: "👍", count: 1, reacted_by_me: false, user_id: 9, name: "Tercero" }],
    };
    const requests: Array<{ method: string; body: unknown }> = [];
    server.use(
      http.put("http://localhost:8000/api/conversations/25/pin", async ({ request }) => {
        requests.push({ method: "PUT", body: await request.json() });
        return HttpResponse.json({ pinned: pinnedPayload });
      }),
      http.delete("http://localhost:8000/api/conversations/25/pin", () => {
        requests.push({ method: "DELETE", body: null });
        return HttpResponse.json({ pinned: null });
      }),
    );

    const result = await pinMessage(25, 71);

    expect(requests[0]).toEqual({ method: "PUT", body: { message_id: 71 } });
    expect(result.pinned).toMatchObject({
      id: 71,
      conversation_id: 25,
      content: "Mensaje fijado",
      user: { id: 3, name: "Miembro" },
      reactions: [{ emoji: "👍", count: 1, reacted_by_me: false }],
    });
    const serialized = JSON.stringify(result.pinned);
    expect(serialized).not.toContain("miembro@example.test");
    expect(serialized).not.toContain("Tercero");
    expect(serialized).not.toContain("/private/local/path");

    await expect(unpinMessage(25)).resolves.toEqual({ pinned: null });
    expect(requests[1]).toEqual({ method: "DELETE", body: null });
  });

  it("incluye pinned_message normalizado en la lista y null cuando no hay fijado", async () => {
    const base = {
      name: null,
      is_group: false,
      avatar_url: null,
      created_by: 1,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      unread_count: 0,
      pivot: { user_id: 1, conversation_id: 3, last_read_at: null },
      participants: [],
      latest_message: null,
    };
    server.use(http.get("http://localhost:8000/api/conversations", () => HttpResponse.json([
      {
        ...base,
        id: 3,
        pinned_message: {
          id: 71,
          conversation_id: 3,
          user_id: 8,
          content: "Fijado en la lista",
          type: "text",
          created_at: "2026-01-03T00:00:00Z",
          user: { id: 8, name: "Ana", avatar_url: null, phone: "+100000000" },
          file_path: "/private/local/path",
        },
      },
      { ...base, id: 4, pinned_message: null },
    ])));

    const chats = await fetchChats();

    expect(chats[0].pinned_message).toMatchObject({
      id: 71,
      conversation_id: 3,
      content: "Fijado en la lista",
      user: { id: 8, name: "Ana" },
    });
    expect(JSON.stringify(chats[0].pinned_message)).not.toContain("+100000000");
    expect(JSON.stringify(chats[0].pinned_message)).not.toContain("/private/local/path");
    expect(chats[1].pinned_message).toBeNull();
  });

  it("mapea link_preview del mensaje con allowlist y conserva null en mensajes antiguos o inválidos", async () => {
    server.use(http.get("http://localhost:8000/api/conversations/25/messages", () => HttpResponse.json([
      {
        id: 90,
        conversation_id: 25,
        user_id: 3,
        content: "https://ejemplo.test/nota",
        type: "text",
        created_at: "2026-01-04T00:00:00Z",
        user: { id: 3, name: "Miembro", avatar_url: null },
        link_preview: {
          url: "https://ejemplo.test/nota",
          title: "Nota",
          description: "Resumen",
          site_name: "Ejemplo",
          image_url: "/api/messages/90/preview-image",
          image_path: "/private/preview.jpg",
          html: "<b>extra</b>",
        },
      },
      {
        id: 91,
        conversation_id: 25,
        user_id: 3,
        content: "Mensaje antiguo",
        type: "text",
        created_at: "2026-01-04T00:00:00Z",
        user: { id: 3, name: "Miembro", avatar_url: null },
      },
      {
        id: 92,
        conversation_id: 25,
        user_id: 3,
        content: "Enlace inválido",
        type: "text",
        created_at: "2026-01-04T00:00:00Z",
        user: { id: 3, name: "Miembro", avatar_url: null },
        link_preview: { url: "javascript:alert(1)", title: "Peligro" },
      },
    ])));

    const messages = await fetchMessages(25);

    expect(messages[0].link_preview).toEqual({
      url: "https://ejemplo.test/nota",
      title: "Nota",
      description: "Resumen",
      site_name: "Ejemplo",
      image_url: "/api/messages/90/preview-image",
    });
    expect(JSON.stringify(messages[0].link_preview)).not.toContain("image_path");
    expect(JSON.stringify(messages[0].link_preview)).not.toContain("<b>");
    expect(messages[1].link_preview).toBeNull();
    expect(messages[2].link_preview).toBeNull();
  });

  it("descarga la imagen de vista previa como blob desde el endpoint autenticado", async () => {
    const blob = new Blob(["imagen"], { type: "image/png" });
    const get = vi.spyOn(api, "get").mockResolvedValueOnce({ data: blob } as never);

    await expect(fetchMessagePreviewImage(44)).resolves.toBe(blob);
    expect(get).toHaveBeenCalledWith("/api/messages/44/preview-image", { responseType: "blob" });
  });

  it("elimina la conversación con DELETE sin cuerpo y acepta el 204", async () => {
    const requests: Array<{ method: string; body: string }> = [];
    server.use(http.delete("http://localhost:8000/api/conversations/25", async ({ request }) => {
      requests.push({ method: request.method, body: await request.text() });
      return new HttpResponse(null, { status: 204 });
    }));

    await expect(deleteConversation(25)).resolves.toBeUndefined();
    expect(requests).toEqual([{ method: "DELETE", body: "" }]);
  });

  it("edita un mensaje con PATCH y mapea edited_at, view_once y viewed", async () => {
    let body: unknown = null;
    server.use(http.patch("http://localhost:8000/api/messages/12", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({
        id: 12,
        conversation_id: 25,
        user_id: 1,
        content: "Texto corregido",
        type: "text",
        created_at: "2026-01-04T00:00:00Z",
        updated_at: "2026-01-04T00:01:00Z",
        edited_at: "2026-01-04T00:01:00Z",
        view_once: false,
        viewed: false,
        user: { id: 1, name: "Cuenta", avatar_url: null, email: "cuenta@example.test" },
        file_path: "/private/local/path",
      });
    }));

    const edited = await editMessage(12, "Texto corregido");

    expect(body).toEqual({ content: "Texto corregido" });
    expect(edited).toMatchObject({
      id: 12,
      content: "Texto corregido",
      edited_at: "2026-01-04T00:01:00Z",
      view_once: false,
      viewed: false,
    });
    expect(JSON.stringify(edited)).not.toContain("cuenta@example.test");
    expect(JSON.stringify(edited)).not.toContain("/private/local/path");
  });

  it("revela un view-once con POST /view y sólo conserva campos del contrato", async () => {
    let method = "";
    server.use(http.post("http://localhost:8000/api/messages/12/view", ({ request }) => {
      method = request.method;
      return HttpResponse.json({
        content: "Contenido secreto",
        attachment: {
          name: "foto.png",
          mime_type: "image/png",
          size_bytes: 128,
          view_token: "token-firmado",
          path: "/private/secret.png",
        },
        extra: "no debe llegar",
      });
    }));

    const result = await viewOnceMessage(12);

    expect(method).toBe("POST");
    expect(result).toEqual({
      content: "Contenido secreto",
      attachment: {
        name: "foto.png",
        mime_type: "image/png",
        size_bytes: 128,
        view_token: "token-firmado",
      },
    });
    expect(JSON.stringify(result)).not.toContain("/private/secret.png");
  });

  it("descarga el adjunto view-once por blob con view_token en params", async () => {
    const blob = new Blob(["secreta"], { type: "image/png" });
    const get = vi.spyOn(api, "get").mockResolvedValueOnce({ data: blob } as never);

    await expect(downloadViewOnceAttachment(12, "token-firmado")).resolves.toBe(blob);
    expect(get).toHaveBeenCalledWith("/api/messages/12/attachment", {
      responseType: "blob",
      params: { view_token: "token-firmado" },
    });
  });

  it("mapea edited_at/view_once/viewed y no conserva contenido ni adjunto de un view-once", async () => {
    server.use(http.get("http://localhost:8000/api/conversations/25/messages", () => HttpResponse.json([
      {
        id: 95,
        conversation_id: 25,
        user_id: 3,
        content: "Editado",
        type: "text",
        created_at: "2026-01-04T00:00:00Z",
        edited_at: "2026-01-04T00:02:00Z",
        view_once: false,
        viewed: false,
        user: { id: 3, name: "Miembro", avatar_url: null },
      },
      {
        id: 96,
        conversation_id: 25,
        user_id: 3,
        content: "No debería verse",
        type: "image",
        created_at: "2026-01-04T00:03:00Z",
        view_once: true,
        viewed: true,
        user: { id: 3, name: "Miembro", avatar_url: null },
        attachment: { name: "secreta.png", mime_type: "image/png", size_bytes: 10 },
      },
    ])));

    const messages = await fetchMessages(25);

    expect(messages[0]).toMatchObject({
      content: "Editado",
      edited_at: "2026-01-04T00:02:00Z",
      view_once: false,
      viewed: false,
    });
    expect(messages[1]).toMatchObject({
      content: "",
      view_once: true,
      viewed: true,
      attachment: null,
    });
    expect(JSON.stringify(messages[1])).not.toContain("No debería verse");
    expect(JSON.stringify(messages[1])).not.toContain("secreta.png");
  });

  it("envía view_once en JSON y en multipart", async () => {
    const response = {
      id: 97,
      conversation_id: 25,
      user_id: 1,
      content: "",
      type: "text",
      created_at: "2026-01-04T00:00:00Z",
      view_once: true,
      viewed: false,
      user: { id: 1, name: "Cuenta", avatar_url: null },
    };
    const post = vi.spyOn(api, "post")
      .mockResolvedValueOnce({ data: response } as never)
      .mockResolvedValueOnce({ data: response } as never);

    const sent = await sendMessage(25, { content: "Solo una vez", type: "text", view_once: true });
    expect(post).toHaveBeenNthCalledWith(1, "/api/conversations/25/messages", {
      content: "Solo una vez",
      type: "text",
      view_once: true,
    });
    expect(sent).toMatchObject({ view_once: true, viewed: false, content: "" });

    const image = new File(["img"], "foto.png", { type: "image/png" });
    await uploadMessageAttachment(25, image, "Mira", undefined, undefined, undefined, true);
    const uploadCall = post.mock.calls[1] as unknown as [string, FormData];
    expect(uploadCall[1].get("view_once")).toBe("true");
    expect(uploadCall[1].get("caption")).toBe("Mira");
  });
});
