import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/fields";
import { resetPasswordAction } from "@/modules/auth/actions";
import { getViewer } from "@/lib/auth/context";

export const metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage() {
  // The reset link signs the user in through /auth/confirm first.
  const viewer = await getViewer();
  if (!viewer) redirect("/login?error=link");
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Choose a new password</h1>
      <p className="mb-5 text-sm text-muted-foreground">For {viewer.email}</p>
      <ActionForm action={resetPasswordAction}>
        <Field label="New password" name="password" hint="At least 10 characters, with a letter and a number.">
          <Input name="password" type="password" autoComplete="new-password" required minLength={10} />
        </Field>
        <Field label="Confirm new password" name="confirm">
          <Input name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        <SubmitButton className="w-full">Save password</SubmitButton>
      </ActionForm>
    </>
  );
}
