"use client";

export type AppIconName =
  | "ajustes"
  | "buscar"
  | "conversacion"
  | "grupo"
  | "home"
  | "mensaje"
  | "notificacion"
  | "perfil";

interface AppIconProps {
  name: AppIconName;
  className?: string;
}

// Iconos propios de `public/svg` (viewBox recortado al contenido). Se cargan
// como <img> para conservar sus degradados y evitar colisiones de ids; son
// decorativos, el texto o aria-label del botón aporta el nombre accesible.
export default function AppIcon({ name, className = "h-5 w-5" }: AppIconProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/svg/${name}.svg`}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`${className} shrink-0 select-none dark:brightness-110`}
    />
  );
}
