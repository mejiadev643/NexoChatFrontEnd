import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from "./store";
import type { User } from "@/interfaces/MessageInterface";

const user = {
  id: 1,
  name: "Ana",
  email: "ana@example.test",
} as User;

describe("estado de sesión", () => {
  beforeEach(() => {
    localStorage.clear();
    useStore.getState().clearUser();
  });

  it("guarda el usuario en memoria y no en localStorage", () => {
    useStore.getState().setUser(user);

    expect(useStore.getState().user).toEqual(user);
    expect(localStorage.getItem("auth-storage")).toBeNull();
    expect(localStorage.getItem("user")).toBeNull();
  });

  it("limpia el usuario al cerrar sesión", () => {
    useStore.getState().setUser(user);
    useStore.getState().clearUser();

    expect(useStore.getState().user).toBeNull();
  });
});
