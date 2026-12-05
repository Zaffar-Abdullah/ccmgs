import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { ChatRoom, type ChatMessage } from "@/modules/chat/components/chat-room";

export const metadata = { title: "Chat" };

type Channel = { id: string; name: string; kind: string; club_id: string | null; is_archived: boolean };

export default async function ChatChannelPage({ params }: { params: Promise<{ channelId: string }> }) {
  const { channelId } = await params;
  const viewer = await requireActiveViewer();
  if (!/^[0-9a-f-]{36}$/i.test(channelId)) notFound();
  const supabase = await createClient();
  // RLS returns the channel only if the viewer may read it.
  const { data: channel } = await supabase.from("chat_channels").select("id, name, kind, club_id, is_archived").eq("id", channelId).maybeSingle<Channel>();
  if (!channel) notFound();
  const { data: messages } = await supabase.rpc("list_channel_messages", { p_channel_id: channelId, p_limit: 30 });
  let clubName: string | null = null;
  if (channel.club_id) {
    const { data: club } = await supabase.from("clubs").select("name").eq("id", channel.club_id).maybeSingle();
    clubName = (club?.name as string | undefined) ?? null;
  }
  const role = channel.club_id ? viewer.roles.find((r) => r.club_id === channel.club_id) : undefined;
  const canModerate = viewer.is_admin || Boolean(role?.permissions.includes("chat.moderate"));
  const { data: membership } = channel.club_id
    ? await supabase.from("club_memberships").select("id").eq("club_id", channel.club_id).eq("user_id", viewer.user_id).eq("status", "active").maybeSingle()
    : { data: null };
  // UI hint only; send_message checks posting rights again in the database.
  const canPost =
    !channel.is_archived &&
    (channel.kind === "heads_council"
      ? viewer.is_admin || viewer.roles.some((r) => r.role === "head")
      : channel.kind === "leadership"
        ? Boolean(role)
        : channel.kind === "club_wide"
          ? Boolean(role || membership)
          : true);

  return (
    <div>
      <PageHeader
        title={`${clubName ? `${clubName} · ` : ""}${channel.name}`}
        actions={<Link href="/chat" className="text-sm text-primary hover:underline">← All channels</Link>}
      />
      <ChatRoom channelId={channelId} initialMessages={(messages ?? []) as ChatMessage[]} canPost={canPost} canModerate={canModerate} />
    </div>
  );
}
