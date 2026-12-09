import type { ModuleKey } from "@/lib/env";

// Every top-level route. An entry is shown only when its module is enabled
// (NEXT_PUBLIC_ENABLED_MODULES) and the viewer matches `audience`.
export type NavAudience = "everyone" | "admin" | "leader";
export type NavGroup = "You" | "Clubs" | "Events" | "Administration";

export type NavIcon =
  | "home" | "bell" | "user" | "users" | "compass" | "megaphone" | "messages" | "shield"
  | "calendar" | "ticket" | "award" | "gauge" | "badge-check" | "building" | "chart" | "map-pin"
  | "scroll" | "activity" | "settings";

export type NavItem = {
  href: string;
  label: string;
  module: ModuleKey;
  audience: NavAudience;
  group: NavGroup;
  icon: NavIcon;
};

export const NAV_GROUPS: NavGroup[] = ["You", "Clubs", "Events", "Administration"];

export const NAV_ITEMS: NavItem[] = [
  { href: "/home", label: "Home", module: "governance", audience: "everyone", group: "You", icon: "home" },
  { href: "/my/clubs", label: "My clubs", module: "clubs", audience: "everyone", group: "Clubs", icon: "users" },
  { href: "/directory", label: "Club directory", module: "clubs", audience: "everyone", group: "Clubs", icon: "compass" },
  { href: "/events", label: "Events", module: "events", audience: "everyone", group: "Events", icon: "calendar" },
  { href: "/my/events", label: "My events", module: "events", audience: "everyone", group: "Events", icon: "ticket" },
  { href: "/my/certificates", label: "Certificates", module: "events", audience: "everyone", group: "Events", icon: "award" },
  { href: "/chat", label: "Chat", module: "clubs", audience: "everyone", group: "Clubs", icon: "messages" },
  { href: "/notices", label: "Notices", module: "clubs", audience: "everyone", group: "Clubs", icon: "megaphone" },
  { href: "/notifications", label: "Notifications", module: "events", audience: "everyone", group: "You", icon: "bell" },
  { href: "/moderation", label: "Moderation", module: "clubs", audience: "leader", group: "Clubs", icon: "shield" },
  { href: "/admin", label: "Admin overview", module: "governance", audience: "admin", group: "Administration", icon: "gauge" },
  { href: "/admin/accounts", label: "Accounts", module: "governance", audience: "admin", group: "Administration", icon: "badge-check" },
  { href: "/admin/clubs", label: "Clubs & Heads", module: "governance", audience: "admin", group: "Administration", icon: "building" },
  { href: "/admin/reports", label: "Reports", module: "events", audience: "admin", group: "Administration", icon: "chart" },
  { href: "/admin/venues", label: "Venues", module: "events", audience: "admin", group: "Administration", icon: "map-pin" },
  { href: "/admin/audit", label: "Audit log", module: "governance", audience: "admin", group: "Administration", icon: "scroll" },
  { href: "/admin/health", label: "System health", module: "events", audience: "admin", group: "Administration", icon: "activity" },
  { href: "/admin/settings", label: "Settings", module: "governance", audience: "admin", group: "Administration", icon: "settings" },
  { href: "/account", label: "My account", module: "governance", audience: "everyone", group: "You", icon: "user" },
];
