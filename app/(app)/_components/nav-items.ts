import type { Icon } from "@phosphor-icons/react";
import {
  ChatsCircle,
  GearSix,
  Package,
  Pill,
  PlugsConnected,
  SquaresFour,
  Users,
} from "@phosphor-icons/react";

export type NavItem = {
  href: string;
  label: string;
  icon: Icon;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: SquaresFour },
  { href: "/conversaciones", label: "Conversaciones", icon: ChatsCircle },
  { href: "/pedidos", label: "Pedidos", icon: Package },
  { href: "/catalogo", label: "Catálogo", icon: Pill },
  { href: "/clientes", label: "Clientes", icon: Users },
  { href: "/configuracion", label: "Configuración", icon: GearSix },
  { href: "/integraciones", label: "Integraciones", icon: PlugsConnected },
];
