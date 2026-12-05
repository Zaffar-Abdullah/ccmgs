import Link from "next/link";
import { EmptyState, PageHeader, StatusBadge, Table, Td } from "@/components/ui/display";
import { requireActiveViewer } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";

export const metadata = { title: "My certificates" };

type Cert = { id: string; certificate_no: string; verification_code: string; event_title_snapshot: string; club_name_snapshot: string; event_date_snapshot: string; status: string };

export default async function MyCertificatesPage() {
  const viewer = await requireActiveViewer();
  const supabase = await createClient();
  const { data } = await supabase
    .from("certificates")
    .select("id, certificate_no, verification_code, event_title_snapshot, club_name_snapshot, event_date_snapshot, status")
    .eq("user_id", viewer.user_id)
    .order("issued_at", { ascending: false });
  const certs = (data ?? []) as Cert[];
  return (
    <div>
      <PageHeader title="My certificates" description="Download your certificates. Anyone can verify them with the QR code or link." />
      {certs.length === 0 ? <EmptyState title="No certificates yet">Attend an event with certificates enabled.</EmptyState> : (
        <Table head={["Event", "Club", "Date", "Number", "Status", ""]}>
          {certs.map((c) => (
            <tr key={c.id}>
              <Td className="font-medium">{c.event_title_snapshot}</Td>
              <Td>{c.club_name_snapshot}</Td>
              <Td>{formatDate(c.event_date_snapshot)}</Td>
              <Td>{c.certificate_no}</Td>
              <Td><StatusBadge status={c.status} /></Td>
              <Td>
                {c.status === "valid" ? (
                  <span className="flex gap-3">
                    <a className="text-primary hover:underline" href={`/api/certificates/${c.id}/pdf`}>Download PDF</a>
                    <Link className="text-primary hover:underline" href={`/verify/${c.verification_code}`}>Verify link</Link>
                  </span>
                ) : null}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
