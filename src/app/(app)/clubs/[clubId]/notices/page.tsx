import { notFound } from "next/navigation";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { can, getClubWorkspace } from "@/modules/clubs/queries";
import { NoticeBoard, type NoticeRow } from "@/modules/notices/components/notice-board";

export const metadata = { title: "Club notices" };

export default async function ClubNoticesPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club) notFound();
  const canManage = can(club, "notices.manage");
  const supabase = await createClient();
  const [{ data: notices }, { data: reads }, counts] = await Promise.all([
    supabase
      .from("notices")
      .select("id, title, body, status, audience, is_pinned, published_at, expires_at")
      .eq("club_id", clubId)
      .neq("status", canManage ? "__none__" : "archived")
      .order("is_pinned", { ascending: false })
      .order("published_at", { ascending: false, nullsFirst: true })
      .limit(50),
    supabase.from("notice_reads").select("notice_id").eq("user_id", viewer.user_id),
    canManage ? supabase.rpc("notice_read_counts", { p_club_id: clubId }) : Promise.resolve({ data: [] }),
  ]);
  const readCounts = new Map(((counts.data ?? []) as { notice_id: string; read_count: number }[]).map((r) => [r.notice_id, Number(r.read_count)]));
  return (
    <NoticeBoard
      scope="club"
      clubId={clubId}
      notices={(notices ?? []) as NoticeRow[]}
      canManage={canManage}
      readIds={new Set(((reads ?? []) as { notice_id: string }[]).map((r) => r.notice_id))}
      readCounts={readCounts}
      path={`/clubs/${clubId}/notices`}
    />
  );
}
