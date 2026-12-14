import { useStore } from "./store";
import type { User } from "@/interfaces/MessageInterface";

// Compatibilidad con imports antiguos: el usuario ya no se persiste en localStorage.
export const useUserStore = useStore;

export const getUser = (): User | null => useStore.getState().user;
