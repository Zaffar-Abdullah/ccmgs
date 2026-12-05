import Link from "next/link";
import { Badge, EmptyState, PageHeader } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Chat" };

type Channel = { id: string; name: string; kind: string; club_id: string | null; club_name: string | null; is_archived: boolean; unread: boolean };

const KIND_LABEL: Record<string, string> = {
  club_wide: "Club-wide",
  leadership: "Leadership",
  heads_council: "Heads Council",
  event: "Event",
};

export default async function ChatListPage({ searchParams }: { searchParams: Promise<{ club?: string }> }) {
  await requireActiveViewer();
  const { club } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.rpc("list_my_channels");
  const channels = ((data ?? []) as Channel[]).filter((c) => !club || c.club_id === club);
  return (
    <div>
      <PageHeader title="Chat" description="You see only the channels you belong to." />
      {channels.length === 0 ? (
        <EmptyState title="No channels yet">Join a club to get access to its chat.</EmptyState>
      ) : (
        <ul className="divide-y divide-border rounded-[var(--radius-lg)] border border-border bg-surface">
          {channels.map((c) => (
            <li key={c.id}>
              <Link href={`/chat/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted">
                <span>
                  <span className="font-medium">{c.club_name ? `${c.club_name} · ` : ""}{c.name}</span>
                  <span className="ml-2"><Badge>{KIND_LABEL[c.kind] ?? c.kind}</Badge></span>
                  {c.is_archived ? <span className="ml-2"><Badge>archived</Badge></span> : null}
                </span>
                {c.unread ? <Badge tone="info">New</Badge> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
