"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { buttonClass } from "@/components/ui/button";

export type ChatMessage = {
  id: number;
  sender_id: string;
  sender_name: string | null;
  body: string | null;
  created_at: string;
  edited_at: string | null;
  is_deleted: boolean;
  is_mine: boolean;
};

const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" });

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

const FRIENDLY: Record<string, string> = {
  RATE_LIMITED: "You are sending messages too fast. Wait a moment.",
  FORBIDDEN: "You cannot do that in this channel.",
  DUPLICATE: "You already reported this message.",
  INVALID_STATE: "That is no longer possible for this message.",
};

export function ChatRoom({
  channelId,
  initialMessages,
  canPost,
  canModerate,
}: {
  channelId: string;
  initialMessages: ChatMessage[];
  canPost: boolean;
  canModerate: boolean;
}) {
  const [supabase] = useState(() => createClient());
  const [messages, setMessages] = useState<ChatMessage[]>(() => [...initialMessages].sort((a, b) => a.id - b.id));
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [hasOlder, setHasOlder] = useState(initialMessages.length >= 30);
  const [editing, setEditing] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastIdRef = useRef<number>(initialMessages.reduce((max, m) => Math.max(max, m.id), 0));

  const report = useCallback((e: { message?: string } | null) => {
    setError(e ? FRIENDLY[e.message ?? ""] ?? "Something went wrong. Try again." : null);
  }, []);

  const fetchNewer = useCallback(async () => {
    const { data, error: e } = await supabase.rpc("list_channel_messages", { p_channel_id: channelId, p_after_id: lastIdRef.current, p_limit: 100 });
    if (e || !data) return;
    const rows = data as ChatMessage[];
    if (rows.length) {
      lastIdRef.current = Math.max(lastIdRef.current, ...rows.map((r) => r.id));
      setMessages((cur) => mergeMessages(cur, rows));
      await supabase.rpc("mark_channel_read", { p_channel_id: channelId, p_last_id: lastIdRef.current });
    }
  }, [supabase, channelId]);

  const refreshRecent = useCallback(async () => {
    const { data } = await supabase.rpc("list_channel_messages", { p_channel_id: channelId, p_limit: 50 });
    if (data) setMessages((cur) => mergeMessages(cur, data as ChatMessage[]));
  }, [supabase, channelId]);

  useEffect(() => {
    let active = true;
    const channel = supabase.channel(`chat:${channelId}`, { config: { private: true } });
    (async () => {
      await supabase.realtime.setAuth();
      if (!active) return;
      channel
        .on("broadcast", { event: "message" }, (payload) => {
          const op = (payload.payload as { op?: string } | undefined)?.op;
          if (op === "UPDATE") void refreshRecent();
          else void fetchNewer();
        })
        .subscribe((status) => setConnected(status === "SUBSCRIBED"));
    })();
    void supabase.rpc("mark_channel_read", { p_channel_id: channelId, p_last_id: lastIdRef.current });
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [supabase, channelId, fetchNewer, refreshRecent]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function loadOlder() {
    const firstId = messages[0]?.id;
    if (!firstId) return;
    const { data } = await supabase.rpc("list_channel_messages", { p_channel_id: channelId, p_before_id: firstId, p_limit: 30 });
    const rows = (data ?? []) as ChatMessage[];
    setHasOlder(rows.length >= 30);
    setMessages((cur) => mergeMessages(cur, rows));
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    if (editing !== null) {
      const { error: e } = await supabase.rpc("edit_message", { p_message_id: editing, p_body: body });
      report(e);
      if (!e) {
        setEditing(null);
        setDraft("");
        await refreshRecent();
      }
      return;
    }
    const { error: e } = await supabase.rpc("send_message", { p_channel_id: channelId, p_body: body });
    report(e);
    if (!e) {
      setDraft("");
      await fetchNewer();
    }
  }

  async function remove(id: number) {
    const { error: e } = await supabase.rpc("delete_message", { p_message_id: id });
    report(e);
    if (!e) await refreshRecent();
  }

  async function flag(id: number) {
    const reason = window.prompt("Why are you reporting this message? (spam, harassment, inappropriate, other)", "inappropriate");
    if (!reason) return;
    const normalized = ["spam", "harassment", "inappropriate", "other"].includes(reason.trim()) ? reason.trim() : "other";
    const { error: e } = await supabase.rpc("report_message", { p_message_id: id, p_reason: normalized, p_details: reason.slice(0, 500) });
    report(e);
    if (!e) setError("Report sent to the moderators.");
  }

  async function mute(userId: string) {
    const reason = window.prompt("Reason for muting this member for 60 minutes?");
    if (!reason) return;
    const { error: e } = await supabase.rpc("mute_user", { p_channel_id: channelId, p_user_id: userId, p_minutes: 60, p_reason: reason });
    report(e);
    if (!e) setError("Member muted for 60 minutes.");
  }

  return (
    <div className="flex h-[70vh] flex-col rounded-[var(--radius-lg)] border border-border bg-surface">
      <div className="flex items-center justify-between border-b border-border px-4 py-2 text-xs text-muted-foreground">
        <span>{connected ? "Live" : "Connecting…"}</span>
        {hasOlder ? <button type="button" onClick={loadOlder} className="text-primary hover:underline">Load older messages</button> : <span>Start of conversation</span>}
      </div>
      <ol className="flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
        {messages.map((m) => (
          <li key={m.id} className={m.is_mine ? "ml-auto max-w-[80%] text-right" : "max-w-[80%]"}>
            <p className="text-xs text-muted-foreground">
              {m.is_mine ? "You" : m.sender_name ?? "Member"} · {timeFormat.format(new Date(m.created_at))}
              {m.edited_at && !m.is_deleted ? " · edited" : ""}
            </p>
            <p className={`mt-1 inline-block whitespace-pre-wrap break-words rounded-[var(--radius-md)] px-3 py-2 text-left text-sm ${m.is_deleted ? "italic text-muted-foreground" : m.is_mine ? "bg-primary text-primary-foreground" : "bg-surface-muted text-foreground"}`}>
              {m.is_deleted ? "Message deleted" : m.body}
            </p>
            {!m.is_deleted ? (
              <div className="mt-1 flex justify-end gap-3 text-xs">
                {m.is_mine ? (
                  <button type="button" className="text-primary hover:underline" onClick={() => { setEditing(m.id); setDraft(m.body ?? ""); }}>Edit</button>
                ) : null}
                {m.is_mine || canModerate ? <button type="button" className="text-danger hover:underline" onClick={() => remove(m.id)}>Delete</button> : null}
                {!m.is_mine ? <button type="button" className="text-muted-foreground hover:underline" onClick={() => flag(m.id)}>Report</button> : null}
                {canModerate && !m.is_mine ? <button type="button" className="text-muted-foreground hover:underline" onClick={() => mute(m.sender_id)}>Mute</button> : null}
              </div>
            ) : null}
          </li>
        ))}
        <div ref={bottomRef} />
      </ol>
      {error ? <p role="status" className="border-t border-border px-4 py-2 text-sm text-danger">{error}</p> : null}
      {canPost ? (
        <form onSubmit={send} className="flex gap-2 border-t border-border p-3">
          <label htmlFor="chat-input" className="sr-only">Message</label>
          <textarea
            id="chat-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(e); } }}
            maxLength={2000}
            rows={1}
            placeholder={editing !== null ? "Edit your message" : "Write a message"}
            className="flex-1 resize-none rounded-[var(--radius-md)] border border-border px-3 py-2 text-sm"
          />
          {editing !== null ? <button type="button" className={buttonClass("secondary")} onClick={() => { setEditing(null); setDraft(""); }}>Cancel</button> : null}
          <button type="submit" className={buttonClass("primary")}>{editing !== null ? "Save" : "Send"}</button>
        </form>
      ) : (
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">You can read this channel but cannot post here.</p>
      )}
    </div>
  );
}
