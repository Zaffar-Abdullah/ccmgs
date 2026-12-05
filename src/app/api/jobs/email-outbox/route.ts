import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getServerEnv } from "@/lib/server-env";
import { processOutbox } from "@/modules/notifications/process-outbox";

function secretMatches(given: string | null, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Called every few minutes by Supabase pg_cron + pg_net with the shared JOB_SECRET.
export async function POST(request: NextRequest) {
  let expected: string;
  try {
    expected = getServerEnv().JOB_SECRET;
  } catch {
    // Server secrets are not configured on this deployment; refuse without details.
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }
  if (!secretMatches(request.headers.get("x-job-secret"), expected)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await processOutbox(20);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[email-outbox]", error);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
