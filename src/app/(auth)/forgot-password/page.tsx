import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/fields";
import { forgotPasswordAction } from "@/modules/auth/actions";

export const metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Reset your password</h1>
      <p className="mb-5 text-sm text-muted-foreground">We will email you a link to choose a new password.</p>
      <ActionForm action={forgotPasswordAction} resetOnSuccess>
        <Field label="Email" name="email">
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <SubmitButton className="w-full">Send reset link</SubmitButton>
      </ActionForm>
      <Link href="/login" className="mt-5 inline-block text-sm text-primary hover:underline">
        Back to sign in
      </Link>
    </>
  );
}
