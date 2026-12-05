import type { ModuleKey } from "@/lib/env";

// Every V1 top-level route, fixed in the Phase 1 contract.
// An entry is shown only when its module is enabled (NEXT_PUBLIC_ENABLED_MODULES)
// and the viewer matches `audience`. This file is owned by Shamme only.
export type NavAudience = "everyone" | "admin" | "leader";

export type NavItem = {
  href: string;
  label: string;
  module: ModuleKey;
  audience: NavAudience;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/home", label: "Home", module: "governance", audience: "everyone" },
  { href: "/my/clubs", label: "My clubs", module: "clubs", audience: "everyone" },
  { href: "/directory", label: "Club directory", module: "clubs", audience: "everyone" },
  { href: "/events", label: "Events", module: "events", audience: "everyone" },
  { href: "/my/events", label: "My events", module: "events", audience: "everyone" },
  { href: "/my/certificates", label: "Certificates", module: "events", audience: "everyone" },
  { href: "/chat", label: "Chat", module: "clubs", audience: "everyone" },
  { href: "/notices", label: "Notices", module: "clubs", audience: "everyone" },
  { href: "/notifications", label: "Notifications", module: "events", audience: "everyone" },
  { href: "/moderation", label: "Moderation", module: "clubs", audience: "leader" },
  { href: "/admin", label: "Admin overview", module: "governance", audience: "admin" },
  { href: "/admin/accounts", label: "Accounts", module: "governance", audience: "admin" },
  { href: "/admin/clubs", label: "Clubs & Heads", module: "governance", audience: "admin" },
  { href: "/admin/reports", label: "Reports", module: "events", audience: "admin" },
  { href: "/admin/venues", label: "Venues", module: "events", audience: "admin" },
  { href: "/admin/audit", label: "Audit log", module: "governance", audience: "admin" },
  { href: "/admin/health", label: "System health", module: "events", audience: "admin" },
  { href: "/admin/settings", label: "Settings", module: "governance", audience: "admin" },
  { href: "/account", label: "My account", module: "governance", audience: "everyone" },
];
