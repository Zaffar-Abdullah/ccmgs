import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/fields";
import { isoToDhakaLocal } from "@/lib/format";
import { saveEventAction } from "@/modules/events/actions";

export type EventRow = {
  id: string;
  club_id: string;
  title: string;
  description: string | null;
  venue_id: string | null;
  location_text: string | null;
  starts_at: string;
  ends_at: string;
  registration_opens_at: string | null;
  registration_closes_at: string | null;
  capacity: number | null;
  waitlist_enabled: boolean;
  visibility: string;
  status: string;
  certificates_enabled: boolean;
};

export function EventForm({ clubId, event, venues }: { clubId: string; event?: EventRow; venues: { id: string; name: string }[] }) {
  return (
    <ActionForm action={saveEventAction}>
      <input type="hidden" name="id" value={event?.id ?? ""} />
      <input type="hidden" name="club_id" value={clubId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" name="title"><Input name="title" defaultValue={event?.title ?? ""} required maxLength={150} /></Field>
        <Field label="Who can register" name="visibility">
          <Select name="visibility" defaultValue={event?.visibility ?? "members"}>
            <option value="members">Club members only</option>
            <option value="campus">Any approved student</option>
          </Select>
        </Field>
        <Field label="Starts" name="starts_at"><Input name="starts_at" type="datetime-local" defaultValue={isoToDhakaLocal(event?.starts_at)} required /></Field>
        <Field label="Ends" name="ends_at"><Input name="ends_at" type="datetime-local" defaultValue={isoToDhakaLocal(event?.ends_at)} required /></Field>
        <Field label="Venue (booked without overlaps)" name="venue_id">
          <Select name="venue_id" defaultValue={event?.venue_id ?? ""}>
            <option value="">No booked venue</option>
            {venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </Select>
        </Field>
        <Field label="Location text" name="location_text" hint="Room or online link description."><Input name="location_text" defaultValue={event?.location_text ?? ""} maxLength={200} /></Field>
        <Field label="Registration opens (optional)" name="registration_opens_at" hint="Default: when published.">
          <Input name="registration_opens_at" type="datetime-local" defaultValue={isoToDhakaLocal(event?.registration_opens_at)} />
        </Field>
        <Field label="Registration closes (optional)" name="registration_closes_at" hint="Default: when the event starts.">
          <Input name="registration_closes_at" type="datetime-local" defaultValue={isoToDhakaLocal(event?.registration_closes_at)} />
        </Field>
        <Field label="Capacity" name="capacity" hint="Empty means unlimited."><Input name="capacity" type="number" min={1} defaultValue={event?.capacity ?? ""} /></Field>
      </div>
      <Field label="Description" name="description"><Textarea name="description" defaultValue={event?.description ?? ""} rows={4} maxLength={5000} /></Field>
      <div className="flex flex-wrap gap-6">
        <Checkbox name="waitlist_enabled" defaultChecked={event?.waitlist_enabled ?? true} label="Waitlist when full" />
        <Checkbox name="certificates_enabled" defaultChecked={event?.certificates_enabled ?? false} label="Issue certificates to attendees" />
      </div>
      <SubmitButton>{event ? "Save changes" : "Create draft"}</SubmitButton>
    </ActionForm>
  );
}
