import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/fields";
import { Card, EmptyState, PageHeader, StatusBadge, Table, Td } from "@/components/ui/display";
import { createClient } from "@/lib/supabase/server";
import { saveVenueAction } from "@/modules/events/actions";

export const metadata = { title: "Venues" };

type Venue = { id: string; name: string; location_note: string | null; capacity: number | null; is_active: boolean };

export default async function VenuesPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("venues").select("id, name, location_note, capacity, is_active").order("name");
  const venues = (data ?? []) as Venue[];
  return (
    <div className="space-y-6">
      <PageHeader title="Venues" description="Rooms that clubs can book for events. The database blocks overlapping confirmed bookings." />
      <Card title="Add a venue">
        <ActionForm action={saveVenueAction} resetOnSuccess>
          <input type="hidden" name="id" value="" />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Name" name="name"><Input name="name" required maxLength={120} /></Field>
            <Field label="Location note" name="location_note"><Input name="location_note" maxLength={200} /></Field>
            <Field label="Capacity" name="capacity"><Input name="capacity" type="number" min={1} /></Field>
          </div>
          <SubmitButton>Save venue</SubmitButton>
        </ActionForm>
      </Card>
      {venues.length === 0 ? <EmptyState title="No venues yet" /> : (
        <Table head={["Venue", "Location", "Capacity", "Status", ""]}>
          {venues.map((v) => (
            <tr key={v.id}>
              <Td className="font-medium">{v.name}</Td>
              <Td>{v.location_note ?? "—"}</Td>
              <Td>{v.capacity ?? "—"}</Td>
              <Td><StatusBadge status={v.is_active ? "active" : "archived"} /></Td>
              <Td>
                <ActionForm action={saveVenueAction} inline>
                  <input type="hidden" name="id" value={v.id} />
                  <input type="hidden" name="name" value={v.name} />
                  <input type="hidden" name="location_note" value={v.location_note ?? ""} />
                  <input type="hidden" name="capacity" value={v.capacity ?? ""} />
                  <input type="hidden" name="is_active" value={v.is_active ? "false" : "true"} />
                  <SubmitButton size="sm" variant="secondary">{v.is_active ? "Deactivate" : "Activate"}</SubmitButton>
                </ActionForm>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
