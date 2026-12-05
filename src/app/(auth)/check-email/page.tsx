import Link from "next/link";

export const metadata = { title: "Check your email" };

export default async function CheckEmailPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  return (
    <>
      <h1 className="mb-2 text-xl font-semibold">Confirm your email</h1>
      <p className="text-sm text-muted-foreground">
        We sent a confirmation link to <span className="font-medium text-foreground">{email ?? "your inbox"}</span>.
        Open it on this device to activate your sign-in. Check your spam folder if you do not see it within a few
        minutes.
      </p>
      <p className="mt-4 text-sm text-muted-foreground">
        After confirming, complete your profile. A Master Admin then approves your account.
      </p>
      <Link href="/login" className="mt-6 inline-block text-sm text-primary hover:underline">
        Back to sign in
      </Link>
    </>
  );
}
