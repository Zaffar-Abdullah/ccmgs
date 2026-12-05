import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/modules/reports/csv";

const KINDS = new Set(["club_members", "club_events", "event_participants", "event_certificates"]);

// Permission-checked CSV export. The database function checks reports.view
// and writes an audit entry for every export.
export async function GET(request: NextRequest) {
  const kind = request.nextUrl.searchParams.get("kind") ?? "";
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!KINDS.has(kind) || !/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Bad request", { status: 400 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("export_rows", { p_kind: kind, p_id: id });
  if (error) return new NextResponse("Forbidden", { status: 403 });
  const csv = toCsv((data ?? []) as Record<string, unknown>[]);
  return new NextResponse(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
