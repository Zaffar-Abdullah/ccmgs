import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, EmptyState } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { getClubWorkspace } from "@/modules/clubs/queries";

type Role = { assignment_id: string; full_name: string | null; role: string; status: string };
type Notice = { id: string; title: string; body: string; published_at: string | null; is_pinned: boolean };

export default async function ClubOverviewPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club) notFound();
  const supabase = await createClient();
  const [{ data: roles }, { data: notices }] = await Promise.all([
    supabase.rpc("list_club_roles", { p_club_id: clubId }),
    supabase
      .from("notices")
      .select("id, title, body, published_at, is_pinned")
      .eq("club_id", clubId)
      .eq("status", "published")
      .order("is_pinned", { ascending: false })
      .order("published_at", { ascending: false })
      .limit(3),
  ]);
  const p = club.profile;

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Card title="About">
          {p?.tagline ? <p className="font-medium">{p.tagline}</p> : null}
          {p?.description ? <p className="mt-2 whitespace-pre-line text-sm text-foreground">{p.description}</p> : <p className="text-sm text-muted-foreground">No description yet.</p>}
          {p?.mission ? (
            <>
              <h3 className="mt-4 text-sm font-semibold">Mission</h3>
              <p className="mt-1 whitespace-pre-line text-sm">{p.mission}</p>
            </>
          ) : null}
          {p?.social_links?.length ? (
            <ul className="mt-4 flex flex-wrap gap-3 text-sm">
              {p.social_links.map((l) => (
                <li key={l.url}><a className="text-primary hover:underline" href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a></li>
              ))}
            </ul>
          ) : null}
        </Card>
        <Card title="Latest notices" actions={<Link href={`/clubs/${clubId}/notices`} className="text-sm text-primary hover:underline">All notices</Link>}>
          {(notices as Notice[] | null)?.length ? (
            <ul className="space-y-3">
              {(notices as Notice[]).map((n) => (
                <li key={n.id} className="border-b border-border pb-3 last:border-0">
                  <p className="font-medium">{n.title} {n.is_pinned ? <Badge tone="info">Pinned</Badge> : null}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(n.published_at)}</p>
                  <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm">{n.body}</p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No notices yet" />
          )}
        </Card>
      </div>
      <Card title="Leadership">
        <ul className="space-y-2 text-sm">
          {((roles ?? []) as Role[]).map((r) => (
            <li key={r.assignment_id} className="flex items-center justify-between">
              <span>{r.full_name}</span>
              <Badge tone={r.role === "head" ? "info" : "neutral"}>{r.role === "head" ? "Head" : "Moderator"}</Badge>
            </li>
          ))}
        </ul>
        {p?.contact_email ? <p className="mt-4 text-sm text-muted-foreground">Contact: {p.contact_email}</p> : null}
      </Card>
    </div>
  );
}
