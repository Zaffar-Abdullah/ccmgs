import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/fields";
import { Card } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { isoToDhakaLocal } from "@/lib/format";
import { can, getClubWorkspace } from "@/modules/clubs/queries";
import { updateClubProfileAction, updateClubSettingsAction, uploadClubLogoAction } from "@/modules/clubs/actions";

export const metadata = { title: "Club settings" };

type Settings = {
  membership_term_months: number | null;
  recruitment_open: boolean;
  recruitment_opens_at: string | null;
  recruitment_closes_at: string | null;
  application_questions: { id: string; label: string; type: string; required: boolean }[];
  directory_visibility: string;
};

export default async function ClubSettingsPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const viewer = await requireActiveViewer();
  const club = await getClubWorkspace(clubId, viewer);
  if (!club || !can(club, "club.profile.edit")) notFound();
  const supabase = await createClient();
  const { data } = await supabase
    .from("club_settings")
    .select("membership_term_months, recruitment_open, recruitment_opens_at, recruitment_closes_at, application_questions, directory_visibility")
    .eq("club_id", clubId)
    .single<Settings>();
  const s = data;
  const p = club.profile;
  const slots = Array.from({ length: 10 }, (_, i) => s?.application_questions[i]);

  return (
    <div className="space-y-6">
      <Card title="Club profile">
        <ActionForm action={updateClubProfileAction}>
          <input type="hidden" name="club_id" value={clubId} />
          <Field label="Tagline" name="tagline"><Input name="tagline" defaultValue={p?.tagline ?? ""} maxLength={160} /></Field>
          <Field label="Description" name="description"><Textarea name="description" defaultValue={p?.description ?? ""} maxLength={5000} rows={5} /></Field>
          <Field label="Mission" name="mission"><Textarea name="mission" defaultValue={p?.mission ?? ""} maxLength={2000} rows={3} /></Field>
          <Field label="Public contact email" name="contact_email"><Input name="contact_email" type="email" defaultValue={p?.contact_email ?? ""} /></Field>
          <Field label="Links" name="links" hint="One per line: Label | https://address (up to 6).">
            <Textarea name="links" rows={3} defaultValue={(p?.social_links ?? []).map((l) => `${l.label} | ${l.url}`).join("\n")} />
          </Field>
          <SubmitButton>Save profile</SubmitButton>
        </ActionForm>
      </Card>

      <Card title="Logo">
        <ActionForm action={uploadClubLogoAction} resetOnSuccess>
          <input type="hidden" name="club_id" value={clubId} />
          <Field label="Image (PNG, JPEG or WebP, up to 1 MB)" name="logo">
            <Input name="logo" type="file" accept="image/png,image/jpeg,image/webp" required />
          </Field>
          <SubmitButton variant="secondary">Upload logo</SubmitButton>
        </ActionForm>
      </Card>

      <Card title="Membership and recruitment">
        <ActionForm action={updateClubSettingsAction}>
          <input type="hidden" name="club_id" value={clubId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Membership term (months)" name="membership_term_months" hint="Leave empty for memberships that never expire.">
              <Input name="membership_term_months" type="number" min={1} max={60} defaultValue={s?.membership_term_months ?? ""} />
            </Field>
            <Field label="Member directory is visible to" name="directory_visibility">
              <Select name="directory_visibility" defaultValue={s?.directory_visibility ?? "members"}>
                <option value="members">All members (names only)</option>
                <option value="leadership">Leadership only</option>
              </Select>
            </Field>
            <Field label="Recruitment opens (optional)" name="recruitment_opens_at">
              <Input name="recruitment_opens_at" type="datetime-local" defaultValue={isoToDhakaLocal(s?.recruitment_opens_at)} />
            </Field>
            <Field label="Recruitment closes (optional)" name="recruitment_closes_at">
              <Input name="recruitment_closes_at" type="datetime-local" defaultValue={isoToDhakaLocal(s?.recruitment_closes_at)} />
            </Field>
          </div>
          <Checkbox name="recruitment_open" defaultChecked={s?.recruitment_open ?? true} label="Accept applications" />
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Application questions (up to 10, leave a label empty to remove it)</legend>
            <p className="text-xs text-muted-foreground">Each application keeps a copy of the questions it answered, so editing them never changes old answers.</p>
            {slots.map((q, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-center">
                <Input name={`q${i + 1}_label`} defaultValue={q?.label ?? ""} placeholder={`Question ${i + 1}`} aria-label={`Question ${i + 1}`} maxLength={200} />
                <Select name={`q${i + 1}_type`} defaultValue={q?.type ?? "short_text"} aria-label={`Question ${i + 1} type`} className="sm:w-36">
                  <option value="short_text">Short answer</option>
                  <option value="long_text">Long answer</option>
                </Select>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name={`q${i + 1}_required`} defaultChecked={q?.required ?? false} /> required
                </label>
              </div>
            ))}
          </fieldset>
          <SubmitButton>Save settings</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
