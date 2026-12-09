import { ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/fields";
import { buttonClass } from "@/components/ui/button";
import { goToCertificateAction } from "@/modules/certificates/verify-action";

export const metadata = { title: "Verify a certificate" };

export default async function VerifyFormPage({ searchParams }: { searchParams: Promise<{ invalid?: string }> }) {
  const { invalid } = await searchParams;
  return (
    <div className="mx-auto max-w-xl py-6">
      <ShieldCheck aria-hidden className="h-10 w-10 text-primary" />
      <h1 className="mt-3 font-display text-3xl font-bold">Verify a certificate</h1>
      <p className="mt-2 text-sm text-muted-foreground">Scan the QR code on the certificate, or type its 32-character verification code.</p>
      <form action={goToCertificateAction} className="mt-6 flex gap-2">
        <label htmlFor="code" className="sr-only">Verification code</label>
        <Input name="code" placeholder="e.g. 3f9a…" required maxLength={64} />
        <button className={buttonClass("primary")}>Verify</button>
      </form>
      {invalid ? <p role="alert" className="mt-3 text-sm text-danger">That code has the wrong format.</p> : null}
    </div>
  );
}
