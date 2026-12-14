"use client";

import { useEffect, useState } from "react";
import LoginPage from "@/components/login-page";
import ChatDashboard from "@/components/chat-dashboard";
import { useStore } from "@/hooks/store";
import { login, logout, getUser, register as registerUser } from "@/services/login";

export default function Home() {
  const [isLoading, setIsLoading] = useState(true);
  const [loginError, setLoginError] = useState<string | null>(null);
  const { user, setUser, clearUser } = useStore();

  // Al montar, intentamos recuperar la sesión desde la cookie httpOnly.
  useEffect(() => {
    let cancelled = false;

    const restoreSession = async () => {
      try {
        const response = await getUser();
        if (!cancelled && response.status === 200 && response.data?.user) {
          setUser(response.data.user);
        }
      } catch {
        // Sin sesión válida: el usuario verá el login.
        if (!cancelled) clearUser();
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    restoreSession();

    return () => {
      cancelled = true;
    };
  }, [setUser, clearUser]);

  const handleLogin = async (email: string, password: string) => {
    setLoginError(null);

    try {
      const response = await login(email, password);
      if (response.status === 200 && response.data?.user) {
        setUser(response.data.user);
      } else {
        setLoginError("No se pudo iniciar sesión. Intenta de nuevo.");
      }
    } catch {
      setLoginError("Credenciales inválidas. Revisa tu correo y contraseña.");
    }
  };

  const handleRegister = async (
    name: string,
    email: string,
    password: string,
    passwordConfirmation: string,
  ) => {
    setLoginError(null);

    try {
      const response = await registerUser(name, email, password, passwordConfirmation);
      if (response.status === 201 && response.data?.user) {
        setUser(response.data.user);
      } else {
        setLoginError("No se pudo crear la cuenta. Inténtalo de nuevo.");
      }
    } catch (error) {
      const response = (
        error as {
          response?: {
            status?: number;
            data?: { errors?: Record<string, string[]> };
          };
        }
      ).response;
      const validationErrors = response?.data?.errors;

      const passwordError = validationErrors?.password?.[0] ?? "";
      if (validationErrors?.email?.some((message) => /taken|exists|registrad|unique/i.test(message))) {
        setLoginError("Ya existe una cuenta con ese correo.");
      } else if (
        validationErrors?.password_confirmation ||
        /confirmed|confirmation|match|coincid/i.test(passwordError)
      ) {
        setLoginError("Las contraseñas no coinciden.");
      } else if (validationErrors?.password && /min|at least|characters|caracteres/i.test(passwordError)) {
        setLoginError("La contraseña debe tener al menos 8 caracteres.");
      } else if (validationErrors?.password) {
        setLoginError("La contraseña no es válida.");
      } else if (response?.status === 422) {
        setLoginError("Revisa el nombre y el correo e inténtalo de nuevo.");
      } else if (response) {
        setLoginError("No se pudo crear la cuenta. Inténtalo de nuevo.");
      } else {
        setLoginError("No se pudo conectar con el servidor. Comprueba que NexoChat esté iniciado.");
      }
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // Aunque falle la red, limpiamos el estado local.
    } finally {
      clearUser();
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-muted-foreground">Verificando sesión…</p>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen">
      {user ? (
        <ChatDashboard onLogout={handleLogout} />
      ) : (
        <LoginPage
          onLogin={handleLogin}
          onRegister={handleRegister}
          onClearError={() => setLoginError(null)}
          error={loginError}
        />
      )}
    </main>
  );
}
