import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Textarea } from "@/components/ui/fields";
import { Alert, Badge, Card } from "@/components/ui/display";
import { buttonClass } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { logoUrl } from "@/modules/clubs/queries";
import { applyToClubAction } from "@/modules/membership/actions";

type Question = { id: string; label: string; type: "short_text" | "long_text"; required: boolean };
type PublicClub = {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  mission: string | null;
  contact_email: string | null;
  logo_path: string | null;
  social_links: { label: string; url: string }[];
  recruiting: boolean;
  recruitment_closes_at: string | null;
  questions: Question[];
  member_count: number;
  head_name: string | null;
  viewer: { is_active_account: boolean; membership_status: string | null; pending_application_id: string | null; has_role: boolean } | null;
};

export default async function PublicClubPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_public_club", { p_slug: slug });
  const club = data as PublicClub | null;
  if (!club) notFound();
  const logo = logoUrl(club.logo_path);
  const v = club.viewer;

  let applyArea: React.ReactNode;
  if (!v) {
    applyArea = <p className="text-sm">Sign in with your university account to apply. <Link href={`/login?next=/directory/${club.slug}`} className="text-primary hover:underline">Sign in</Link></p>;
  } else if (!v.is_active_account) {
    applyArea = <Alert tone="info">Your account must be approved before you can apply. <Link href="/account" className="underline">Check your account</Link></Alert>;
  } else if (v.membership_status || v.has_role) {
    applyArea = <Link href={`/clubs/${club.id}`} className={buttonClass("primary")}>Open club workspace</Link>;
  } else if (v.pending_application_id) {
    applyArea = <Alert tone="info">Your application is waiting for review. <Link href="/my/applications" className="underline">See my applications</Link></Alert>;
  } else if (!club.recruiting) {
    applyArea = <Alert tone="warning">This club is not accepting applications right now.</Alert>;
  } else {
    applyArea = (
      <ActionForm action={applyToClubAction}>
        <input type="hidden" name="club_id" value={club.id} />
        {club.questions.map((q) => (
          <Field key={q.id} label={`${q.label}${q.required ? " *" : ""}`} name={q.id}>
            {q.type === "long_text" ? <Textarea name={q.id} required={q.required} maxLength={2000} /> : <Input name={q.id} required={q.required} maxLength={2000} />}
          </Field>
        ))}
        {club.recruitment_closes_at ? <p className="text-xs text-muted-foreground">Applications close {formatDateTime(club.recruitment_closes_at)}.</p> : null}
        <SubmitButton>Apply to join</SubmitButton>
      </ActionForm>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <div className="flex items-center gap-4">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="h-16 w-16 rounded-[var(--radius-md)] object-cover" />
          ) : (
            <div aria-hidden className="flex h-16 w-16 items-center justify-center rounded-[var(--radius-md)] bg-accent text-2xl font-semibold text-primary">{club.name.slice(0, 1)}</div>
          )}
          <div>
            <h1 className="text-2xl font-semibold">{club.name}</h1>
            {club.tagline ? <p className="text-muted-foreground">{club.tagline}</p> : null}
            <div className="mt-1 flex gap-2"><Badge>{club.member_count} members</Badge>{club.recruiting ? <Badge tone="success">Recruiting</Badge> : null}</div>
          </div>
        </div>
        <Card title="About">
          <p className="whitespace-pre-line text-sm">{club.description ?? "No description yet."}</p>
          {club.mission ? <><h3 className="mt-4 text-sm font-semibold">Mission</h3><p className="mt-1 whitespace-pre-line text-sm">{club.mission}</p></> : null}
        </Card>
      </div>
      <div className="space-y-6">
        <Card title="Join">{applyArea}</Card>
        <Card title="Contact">
          <p className="text-sm">Club Head: {club.head_name ?? "Not appointed yet"}</p>
          {club.contact_email ? <p className="mt-1 text-sm">{club.contact_email}</p> : null}
          {club.social_links.length ? (
            <ul className="mt-3 space-y-1 text-sm">
              {club.social_links.map((l) => (
                <li key={l.url}><a className="text-primary hover:underline" href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a></li>
              ))}
            </ul>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
