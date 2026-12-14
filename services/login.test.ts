import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { login, register } from "./login";

let requestOrder: string[] = [];

const server = setupServer(
  http.get("http://localhost:8000/sanctum/csrf-cookie", () => {
    requestOrder.push("csrf");
    document.cookie = "XSRF-TOKEN=csrf-test-token; path=/";
    return new HttpResponse(null, { status: 204 });
  }),
  http.post("http://localhost:8000/api/login", async ({ request }) => {
    requestOrder.push("login");
    const body = (await request.json()) as { email: string; password: string };

    // La autenticación no debe viajar en una cabecera Authorization.
    expect(request.headers.get("authorization")).toBeNull();
    expect(request.headers.get("x-xsrf-token")).toBe("csrf-test-token");

    return HttpResponse.json({
      user: { id: 1, name: "Ana", email: body.email },
    });
  }),
  http.post("http://localhost:8000/api/register", async ({ request }) => {
    requestOrder.push("register");
    const body = (await request.json()) as {
      name: string;
      email: string;
      password: string;
      password_confirmation: string;
    };

    expect(request.headers.get("authorization")).toBeNull();
    expect(request.headers.get("x-xsrf-token")).toBe("csrf-test-token");
    expect(body).toEqual({
      name: "Ana Prueba",
      email: "ana@example.test",
      password: "password123",
      password_confirmation: "password123",
    });
    return HttpResponse.json(
      { user: { id: 2, name: body.name, email: body.email } },
      { status: 201 },
    );
  })
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  requestOrder = [];
});
afterEach(() => {
  server.resetHandlers();
  document.cookie = "XSRF-TOKEN=; Max-Age=0; path=/";
});
afterAll(() => server.close());

describe("servicio de login", () => {
  it("pide CSRF y autentica sin token Bearer", async () => {
    const response = await login("ana@example.test", "password123");

    expect(response.status).toBe(200);
    expect(response.data.user.email).toBe("ana@example.test");
  });

  it("crea una cuenta con CSRF y sin token Bearer", async () => {
    const response = await register(
      "Ana Prueba",
      "ana@example.test",
      "password123",
      "password123",
    );

    expect(response.status).toBe(201);
    expect(response.data.user.email).toBe("ana@example.test");
    expect(requestOrder).toEqual(["csrf", "register"]);
  });

  it("propaga el 401 del backend", async () => {
    server.use(
      http.post("http://localhost:8000/api/login", () => {
        return HttpResponse.json({ message: "Credenciales inválidas" }, { status: 401 });
      })
    );

    await expect(login("ana@example.test", "incorrecta")).rejects.toMatchObject({
      response: { status: 401 },
    });
  });
});
