import Link from "next/link";
import { isModuleEnabled } from "@/lib/env";
import { can, type ClubWorkspace } from "@/modules/clubs/queries";

// Club workspace navigation. Links appear only when the viewer may use them;
// the database still checks every action.
export function ClubTabs({ club }: { club: ClubWorkspace }) {
  const base = `/clubs/${club.id}`;
  const tabs: { href: string; label: string; show: boolean }[] = [
    { href: base, label: "Overview", show: true },
    { href: `${base}/notices`, label: "Notices", show: true },
    { href: `/chat?club=${club.id}`, label: "Chat", show: true },
    { href: `${base}/members`, label: "Members", show: true },
    { href: `${base}/applications`, label: "Applications", show: can(club, "applications.review") || club.isAdmin },
    { href: `${base}/moderators`, label: "Moderators", show: can(club, "moderators.manage") || club.isAdmin },
    { href: `${base}/meetings`, label: "Meetings", show: true },
    { href: `${base}/tasks`, label: "Tasks", show: true },
    { href: `${base}/events`, label: "Events", show: isModuleEnabled("events") },
    { href: `${base}/reports`, label: "Reports", show: isModuleEnabled("events") && (can(club, "reports.view") || club.isAdmin) },
    { href: `${base}/settings`, label: "Settings", show: can(club, "club.profile.edit") },
  ];
  return (
    <nav aria-label="Club sections" className="mb-6 overflow-x-auto border-b border-border">
      <ul className="flex min-w-max gap-1">
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <li key={t.href}>
              <Link href={t.href} className="block border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground hover:border-primary hover:text-foreground">
                {t.label}
              </Link>
            </li>
          ))}
      </ul>
    </nav>
  );
}
