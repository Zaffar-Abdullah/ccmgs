import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { PermissionCode } from "@/lib/auth/permissions";

export type ClubRole = {
  club_id: string;
  club_name: string;
  club_slug: string;
  club_status: string;
  role: "head" | "moderator";
  status: string;
  permissions: PermissionCode[];
};

export type Viewer = {
  user_id: string;
  email: string;
  full_name: string | null;
  account_status: "incomplete" | "pending_approval" | "active" | "rejected" | "suspended" | "deactivated";
  status_reason: string | null;
  is_admin: boolean;
  roles: ClubRole[];
};

// Loaded once per request. Returns null when nobody is signed in.
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return null;
  const { data, error } = await supabase.rpc("get_my_context");
  if (error || !data) return null;
  return data as Viewer;
});

export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  return viewer;
}

// For every page that needs an approved account.
export async function requireActiveViewer(): Promise<Viewer> {
  const viewer = await requireViewer();
  if (viewer.account_status !== "active") redirect("/account");
  return viewer;
}

export async function requireAdmin(): Promise<Viewer> {
  const viewer = await requireActiveViewer();
  if (!viewer.is_admin) notFound();
  return viewer;
}

// UI-only helper to decide which links to show. The database checks again.
export function canInClub(viewer: Viewer, clubId: string, code: PermissionCode): boolean {
  return viewer.roles.some((r) => r.club_id === clubId && r.permissions.includes(code));
}

export function isHeadOf(viewer: Viewer, clubId: string): boolean {
  return viewer.roles.some((r) => r.club_id === clubId && r.role === "head");
}
