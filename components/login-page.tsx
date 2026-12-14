"use client";

import type React from "react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { MessageCircle } from "lucide-react";

interface LoginPageProps {
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (
    name: string,
    email: string,
    password: string,
    passwordConfirmation: string,
  ) => Promise<void>;
  onClearError: () => void;
  error?: string | null;
}

type AccessMode = "login" | "register";

export default function LoginPage({
  onLogin,
  onRegister,
  onClearError,
  error,
}: LoginPageProps) {
  const [mode, setMode] = useState<AccessMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isRegistering = mode === "register";

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email || !password || isSubmitting) return;

    setIsSubmitting(true);
    try {
      if (isRegistering) {
        await onRegister(name, email, password, passwordConfirmation);
      } else {
        await onLogin(email, password);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const changeMode = () => {
    setMode(isRegistering ? "login" : "register");
    setPassword("");
    setPasswordConfirmation("");
    onClearError();
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <div className="bg-primary rounded-full p-3">
              <MessageCircle className="h-8 w-8 text-primary-foreground" />
            </div>
          </div>
          <CardTitle className="text-2xl font-bold">
            {isRegistering ? "Crea tu cuenta" : "Bienvenido a NexoChat"}
          </CardTitle>
          <CardDescription>
            {isRegistering
              ? "Regístrate para empezar a conversar con tu equipo"
              : "Inicia sesión para conversar con tu equipo"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegistering && (
              <div className="space-y-2">
                <label htmlFor="name" className="sr-only">
                  Nombre
                </label>
                <Input
                  id="name"
                  type="text"
                  placeholder="Nombre"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                  maxLength={255}
                  required
                  className="w-full"
                />
              </div>
            )}
            <div className="space-y-2">
              <label htmlFor="email" className="sr-only">
                Correo electrónico
              </label>
              <Input
                id="email"
                type="email"
                placeholder="Correo electrónico"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                maxLength={255}
                required
                className="w-full"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="password" className="sr-only">
                Contraseña
              </label>
              <Input
                id="password"
                type="password"
                placeholder="Contraseña"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={isRegistering ? "new-password" : "current-password"}
                minLength={isRegistering ? 8 : undefined}
                required
                className="w-full"
              />
            </div>
            {isRegistering && (
              <div className="space-y-2">
                <label htmlFor="password-confirmation" className="sr-only">
                  Confirmar contraseña
                </label>
                <Input
                  id="password-confirmation"
                  type="password"
                  placeholder="Confirmar contraseña"
                  value={passwordConfirmation}
                  onChange={(event) => setPasswordConfirmation(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  className="w-full"
                />
              </div>
            )}

            {error && (
              <p role="alert" className="text-sm text-destructive" aria-live="polite">
                {error}
              </p>
            )}

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting
                ? isRegistering
                  ? "Creando cuenta…"
                  : "Ingresando…"
                : isRegistering
                  ? "Crear cuenta"
                  : "Ingresar"}
            </Button>
          </form>
          <div className="mt-6 text-center">
            <p className="text-sm text-muted-foreground">
              {isRegistering ? "¿Ya tienes una cuenta?" : "¿No tienes cuenta?"}{" "}
              <button
                type="button"
                className="text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                onClick={changeMode}
                aria-label={isRegistering ? "Iniciar sesión" : "Regístrate"}
              >
                {isRegistering ? "Inicia sesión" : "Regístrate"}
              </button>
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
