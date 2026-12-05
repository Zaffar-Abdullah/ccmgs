import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/env";
import { buildCertificatePdf, type CertificateData } from "@/modules/certificates/pdf";

// Renders a certificate PDF on demand for its holder or a certificate manager.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ certificateId: string }> }) {
  const { certificateId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(certificateId)) return new NextResponse("Not found", { status: 404 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_certificate_document", { p_certificate_id: certificateId });
  if (error || !data) return new NextResponse("Not found", { status: 404 });
  const cert = data as CertificateData;
  const pdf = await buildCertificatePdf(cert, siteUrl(`/verify/${cert.verification_code}`));
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${cert.certificate_no}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
