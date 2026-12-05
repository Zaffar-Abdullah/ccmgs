import { notFound } from "next/navigation";
import { Badge, StatusBadge } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { ClubTabs } from "@/modules/clubs/components/club-tabs";
import { getClubWorkspace, logoUrl } from "@/modules/clubs/queries";

export default async function ClubLayout({ children, params }: { children: React.ReactNode; params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club) notFound();
  const logo = logoUrl(club.profile?.logo_path);
  return (
    <div>
      <div className="mb-4 flex items-center gap-4">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" className="h-14 w-14 rounded-[var(--radius-md)] border border-border object-cover" />
        ) : (
          <div aria-hidden className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-md)] bg-accent text-xl font-semibold text-primary">
            {club.name.slice(0, 1)}
          </div>
        )}
        <div>
          <h1 className="text-2xl font-semibold">{club.name}</h1>
          <div className="mt-1 flex flex-wrap gap-2">
            {club.status !== "active" ? <StatusBadge status={club.status} /> : null}
            {club.isHead ? <Badge tone="info">Club Head</Badge> : club.permissions.length > 0 ? <Badge tone="info">Moderator</Badge> : null}
            {club.isMember ? <Badge tone="success">Member</Badge> : null}
            {club.isAdmin && !club.isMember && club.permissions.length === 0 ? <Badge>Master Admin view</Badge> : null}
          </div>
        </div>
      </div>
      <ClubTabs club={club} />
      {children}
    </div>
  );
}
