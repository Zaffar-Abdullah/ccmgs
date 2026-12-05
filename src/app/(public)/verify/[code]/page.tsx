import Link from "next/link";
import { Alert, Card } from "@/components/ui/display";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/format";

export const metadata = { title: "Certificate verification", robots: { index: false } };

type Result = {
  status: "valid" | "revoked" | "superseded";
  certificate_no: string;
  recipient_name: string;
  event_title: string;
  club_name: string;
  event_date: string;
  issued_at: string;
  revoked_at: string | null;
};

// Public page: shows only the minimum needed to confirm a certificate.
export default async function VerifyResultPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const supabase = await createClient();
  const { data } = /^[0-9a-f]{32}$/i.test(code) ? await supabase.rpc("verify_certificate", { p_code: code }) : { data: null };
  const result = data as Result | null;

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">Certificate verification</h1>
      {!result ? (
        <Alert tone="danger" title="Not found">No certificate matches this code. Check the code and try again.</Alert>
      ) : (
        <>
          {result.status === "valid" ? <Alert tone="success" title="This certificate is valid" >Issued by CCMGS for {result.club_name}.</Alert> : null}
          {result.status === "revoked" ? <Alert tone="danger" title="This certificate was revoked">Revoked on {formatDateTime(result.revoked_at)}. It is no longer valid.</Alert> : null}
          {result.status === "superseded" ? <Alert tone="warning" title="This certificate was replaced">A newer certificate was issued to the same person. This copy is no longer valid.</Alert> : null}
          <Card>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-muted-foreground">Name</dt><dd className="font-medium">{result.recipient_name}</dd></div>
              <div><dt className="text-muted-foreground">Event</dt><dd>{result.event_title}</dd></div>
              <div><dt className="text-muted-foreground">Club</dt><dd>{result.club_name}</dd></div>
              <div><dt className="text-muted-foreground">Event date</dt><dd>{formatDate(result.event_date)}</dd></div>
              <div><dt className="text-muted-foreground">Certificate number</dt><dd>{result.certificate_no}</dd></div>
              <div><dt className="text-muted-foreground">Issued</dt><dd>{formatDate(result.issued_at)}</dd></div>
            </dl>
          </Card>
        </>
      )}
      <Link href="/verify" className="text-sm text-primary hover:underline">Verify another certificate</Link>
    </div>
  );
}
