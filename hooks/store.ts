import { User } from "@/interfaces/MessageInterface";
import { create } from "zustand";

type Store = {
  user: User | null;
  setUser: (user: User | null) => void;
  clearUser: () => void;
};

/**
 * Estado de sesión en memoria. No se persiste nada en localStorage:
 * la sesión real vive en la cookie httpOnly del backend.
 */
const useStore = create<Store>((set) => ({
  user: null,
  setUser: (user) => set({ user }),
  clearUser: () => set({ user: null }),
}));

export { useStore };
