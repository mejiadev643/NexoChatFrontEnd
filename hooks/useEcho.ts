import { useEffect, useState } from "react";
import { useStore } from "@/hooks/store";
import { initializeEcho } from "@/lib/echo";

export const useEcho = () => {
  const [echo, setEcho] = useState<any>(null);
  const { user } = useStore();

  useEffect(() => {
    if (typeof window === "undefined" || !user) return;

    const echoInstance = initializeEcho();
    if (echoInstance) {
      setEcho(echoInstance);
    }
  }, [user]);

  return echo;
};
