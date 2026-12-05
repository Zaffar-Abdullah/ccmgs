import { PageHeader } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { NoticeBoard, type NoticeRow } from "@/modules/notices/components/notice-board";

export const metadata = { title: "Platform notices" };

export default async function PlatformNoticesPage() {
  const viewer = await requireActiveViewer();
  const supabase = await createClient();
  const [{ data: notices }, { data: reads }, counts] = await Promise.all([
    supabase
      .from("notices")
      .select("id, title, body, status, audience, is_pinned, published_at, expires_at")
      .eq("scope", "platform")
      .neq("status", viewer.is_admin ? "__none__" : "archived")
      .order("is_pinned", { ascending: false })
      .order("published_at", { ascending: false, nullsFirst: true })
      .limit(50),
    supabase.from("notice_reads").select("notice_id").eq("user_id", viewer.user_id),
    viewer.is_admin ? supabase.rpc("notice_read_counts", { p_club_id: null }) : Promise.resolve({ data: [] }),
  ]);
  return (
    <div>
      <PageHeader title="Platform notices" description="Announcements from the department to every student." />
      <NoticeBoard
        scope="platform"
        clubId=""
        notices={(notices ?? []) as NoticeRow[]}
        canManage={viewer.is_admin}
        readIds={new Set(((reads ?? []) as { notice_id: string }[]).map((r) => r.notice_id))}
        readCounts={new Map(((counts.data ?? []) as { notice_id: string; read_count: number }[]).map((r) => [r.notice_id, Number(r.read_count)]))}
        path="/notices"
      />
    </div>
  );
}
