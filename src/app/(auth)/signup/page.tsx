import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/fields";
import { signUpAction } from "@/modules/auth/actions";

export const metadata = { title: "Create account" };

export default function SignUpPage() {
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Create your account</h1>
      <p className="mb-5 text-sm text-muted-foreground">
        Only university email addresses are accepted. We will send you a confirmation link.
      </p>
      <ActionForm action={signUpAction}>
        <Field label="University email" name="email">
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" name="password" hint="At least 10 characters, with a letter and a number.">
          <Input name="password" type="password" autoComplete="new-password" required minLength={10} />
        </Field>
        <Field label="Confirm password" name="confirm">
          <Input name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        <SubmitButton className="w-full">Create account</SubmitButton>
      </ActionForm>
      <p className="mt-5 text-sm text-muted-foreground">
        Already registered?{" "}
        <Link href="/login" className="text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
