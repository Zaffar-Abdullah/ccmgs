import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import type { Viewer } from "@/lib/auth/context";
import type { PermissionCode } from "@/lib/auth/permissions";

export type ClubWorkspace = {
  id: string;
  name: string;
  slug: string;
  status: string;
  profile: {
    tagline: string | null;
    description: string | null;
    mission: string | null;
    contact_email: string | null;
    logo_path: string | null;
    social_links: { label: string; url: string }[];
  } | null;
  isMember: boolean;
  membershipId: string | null;
  permissions: PermissionCode[];
  isHead: boolean;
  isAdmin: boolean;
};

export function logoUrl(path: string | null | undefined): string | null {
  return path ? `${publicEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/club-logos/${path}` : null;
}

// Loads a club for its workspace. Returns null when the viewer has no access
// (not a member, no role, not a Master Admin). RLS enforces the same rule.
export const getClubWorkspace = cache(async (clubId: string, viewer: Viewer): Promise<ClubWorkspace | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(clubId)) return null;
  const supabase = await createClient();
  const [{ data: club }, { data: profile }, { data: membership }] = await Promise.all([
    supabase.from("clubs").select("id, name, slug, status").eq("id", clubId).maybeSingle(),
    supabase.from("club_profiles").select("tagline, description, mission, contact_email, logo_path, social_links").eq("club_id", clubId).maybeSingle(),
    supabase.from("club_memberships").select("id, status").eq("club_id", clubId).eq("user_id", viewer.user_id).eq("status", "active").maybeSingle(),
  ]);
  if (!club) return null;
  const role = viewer.roles.find((r) => r.club_id === clubId);
  const isMember = Boolean(membership);
  if (!isMember && !role && !viewer.is_admin) return null;
  return {
    id: club.id as string,
    name: club.name as string,
    slug: club.slug as string,
    status: club.status as string,
    profile: profile as ClubWorkspace["profile"],
    isMember,
    membershipId: (membership?.id as string | undefined) ?? null,
    permissions: role?.permissions ?? [],
    isHead: role?.role === "head",
    isAdmin: viewer.is_admin,
  };
});

export function can(club: ClubWorkspace, code: PermissionCode): boolean {
  return club.permissions.includes(code);
}
