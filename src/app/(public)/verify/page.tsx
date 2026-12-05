import { redirect } from "next/navigation";
import { Input } from "@/components/ui/fields";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "Verify a certificate" };

async function goToCode(formData: FormData) {
  "use server";
  const code = String(formData.get("code") ?? "").trim().toLowerCase();
  redirect(/^[0-9a-f]{32}$/.test(code) ? `/verify/${code}` : "/verify?invalid=1");
}

export default async function VerifyFormPage({ searchParams }: { searchParams: Promise<{ invalid?: string }> }) {
  const { invalid } = await searchParams;
  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-semibold">Verify a certificate</h1>
      <p className="mt-2 text-sm text-muted-foreground">Scan the QR code on the certificate, or type its 32-character verification code.</p>
      <form action={goToCode} className="mt-6 flex gap-2">
        <label htmlFor="code" className="sr-only">Verification code</label>
        <Input name="code" placeholder="e.g. 3f9a…" required maxLength={64} />
        <button className={buttonClass("primary")}>Verify</button>
      </form>
      {invalid ? <p role="alert" className="mt-3 text-sm text-danger">That code has the wrong format.</p> : null}
    </div>
  );
}
