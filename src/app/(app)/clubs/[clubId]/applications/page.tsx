import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Input } from "@/components/ui/fields";
import { Card, EmptyState, StatusBadge } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { can, getClubWorkspace } from "@/modules/clubs/queries";
import { decideApplicationAction } from "@/modules/membership/actions";

export const metadata = { title: "Applications" };

type App = {
  id: string; status: string; submitted_at: string; decided_at: string | null; decision_remarks: string | null;
  questions_snapshot: { id: string; label: string }[]; answers: Record<string, string>;
  applicant_id: string; full_name: string | null; email: string; student_id: string | null; department: string | null; batch: string | null;
};

const TABS = ["pending", "approved", "rejected", "withdrawn"] as const;

export default async function ApplicationsPage({ params, searchParams }: { params: Promise<{ clubId: string }>; searchParams: Promise<{ status?: string }> }) {
  const { clubId } = await params;
  const { status: rawStatus } = await searchParams;
  const status = TABS.includes(rawStatus as (typeof TABS)[number]) ? rawStatus! : "pending";
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club || !(can(club, "applications.review") || club.isAdmin)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.rpc("list_club_applications", { p_club_id: clubId, p_status: status });
  const apps = (data ?? []) as App[];

  return (
    <div>
      <div className="mb-4 flex gap-3 text-sm">
        {TABS.map((t) => (
          <Link key={t} href={`?status=${t}`} className={t === status ? "font-semibold text-primary" : "text-muted-foreground hover:text-foreground"}>{t}</Link>
        ))}
      </div>
      {apps.length === 0 ? (
        <EmptyState title={`No ${status} applications`} />
      ) : (
        <div className="space-y-4">
          {apps.map((a) => (
            <Card key={a.id} title={a.full_name ?? a.email} actions={<StatusBadge status={a.status} />}>
              <p className="text-sm text-muted-foreground">
                {a.student_id} · {a.email} · {[a.department, a.batch].filter(Boolean).join(" · ")} · submitted {formatDateTime(a.submitted_at)}
              </p>
              {a.questions_snapshot.length > 0 ? (
                <dl className="mt-3 space-y-2 text-sm">
                  {a.questions_snapshot.map((q) => (
                    <div key={q.id}>
                      <dt className="font-medium">{q.label}</dt>
                      <dd className="whitespace-pre-line text-foreground">{a.answers[q.id] || "—"}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {a.decision_remarks ? <p className="mt-3 text-sm">Remarks: {a.decision_remarks}</p> : null}
              {a.status === "pending" && a.applicant_id !== viewer.user_id ? (
                <div className="mt-4 flex flex-wrap gap-4 border-t border-border pt-4">
                  <ActionForm action={decideApplicationAction} inline>
                    <input type="hidden" name="application_id" value={a.id} />
                    <input type="hidden" name="club_id" value={clubId} />
                    <input type="hidden" name="decision" value="approve" />
                    <Input name="remarks" placeholder="Remarks (optional)" className="h-8 w-48" />
                    <SubmitButton size="sm">Approve</SubmitButton>
                  </ActionForm>
                  <ActionForm action={decideApplicationAction} inline>
                    <input type="hidden" name="application_id" value={a.id} />
                    <input type="hidden" name="club_id" value={clubId} />
                    <input type="hidden" name="decision" value="reject" />
                    <Input name="remarks" placeholder="Reason (required)" className="h-8 w-48" required />
                    <SubmitButton size="sm" variant="danger">Reject</SubmitButton>
                  </ActionForm>
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
