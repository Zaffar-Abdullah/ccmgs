import Link from "next/link";
import { Badge, EmptyState, PageHeader } from "@/components/ui/display";
import { createClient } from "@/lib/supabase/server";
import { logoUrl } from "@/modules/clubs/queries";

export const metadata = { title: "Club directory" };

type Club = { id: string; slug: string; name: string; tagline: string | null; logo_path: string | null; recruiting: boolean; member_count: number };

export default async function DirectoryPage() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("list_public_clubs");
  const clubs = (data ?? []) as Club[];
  return (
    <div>
      <PageHeader title="Club directory" description="All active clubs of the department." />
      {clubs.length === 0 ? (
        <EmptyState title="No active clubs yet" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {clubs.map((club) => {
            const logo = logoUrl(club.logo_path);
            return (
              <Link key={club.id} href={`/directory/${club.slug}`} className="flex gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-4 hover:border-primary">
                {logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logo} alt="" className="h-12 w-12 rounded-[var(--radius-md)] object-cover" />
                ) : (
                  <div aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-accent font-semibold text-primary">{club.name.slice(0, 1)}</div>
                )}
                <div className="min-w-0">
                  <p className="font-semibold">{club.name}</p>
                  {club.tagline ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{club.tagline}</p> : null}
                  <div className="mt-2 flex gap-2">
                    <Badge>{club.member_count} members</Badge>
                    {club.recruiting ? <Badge tone="success">Recruiting</Badge> : null}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
