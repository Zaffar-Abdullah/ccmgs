import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/fields";
import { Alert } from "@/components/ui/display";
import { signInAction } from "@/modules/auth/actions";
import { safeNext } from "@/modules/auth/schemas";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Sign in</h1>
      <p className="mb-5 text-sm text-muted-foreground">Use your university email and password.</p>
      {error === "link" ? (
        <div className="mb-4">
          <Alert tone="warning">That email link is invalid or has expired. Please sign in or request a new link.</Alert>
        </div>
      ) : null}
      <ActionForm action={signInAction}>
        <input type="hidden" name="next" value={safeNext(next)} />
        <Field label="Email" name="email">
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" name="password">
          <Input name="password" type="password" autoComplete="current-password" required />
        </Field>
        <SubmitButton className="w-full">Sign in</SubmitButton>
      </ActionForm>
      <div className="mt-5 flex justify-between text-sm">
        <Link href="/forgot-password" className="text-primary hover:underline">
          Forgot password?
        </Link>
        <Link href="/signup" className="text-primary hover:underline">
          Create an account
        </Link>
      </div>
    </>
  );
}
