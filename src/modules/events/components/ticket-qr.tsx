"use client";

import { useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { issueTicketAction } from "@/modules/events/actions";

// Shows a fresh, single-use QR code for check-in. Opening it again replaces the old code.
export function TicketQr({ eventId }: { eventId: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function show() {
    setPending(true);
    const result = await issueTicketAction(eventId);
    setPending(false);
    if (!result.ok) {
      setMessage(result.message ?? "Could not create the QR code.");
      return;
    }
    if (result.checkedIn) {
      setMessage("You are already checked in.");
      setQr(null);
      return;
    }
    setMessage("Show this code to the organizer. It works once.");
    setQr(result.qr ?? null);
  }

  return (
    <div className="space-y-3">
      <button type="button" onClick={show} disabled={pending} className={buttonClass("primary")}>
        {pending ? "Preparing…" : qr ? "Refresh QR code" : "Show my check-in QR"}
      </button>
      {message ? <p role="status" className="text-sm text-muted-foreground">{message}</p> : null}
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qr} alt="Your check-in QR code" width={280} height={280} className="rounded-[var(--radius-md)] border border-border bg-white" />
      ) : null}
    </div>
  );
}
