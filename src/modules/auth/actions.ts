"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/env";
import { fail, fromZodError, ok, formString, type ActionState } from "@/lib/result";
import { emailOnlySchema, newPasswordSchema, safeNext, signInSchema, signUpSchema } from "@/modules/auth/schemas";

export async function signInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = signInSchema.safeParse({ email: formString(formData, "email"), password: formString(formData, "password") });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") return fail("Please confirm your email first. Check your inbox.");
    if (error.status === 429) return fail("Too many attempts. Please wait a few minutes.");
    return fail("Email or password is incorrect.");
  }
  redirect(safeNext(formString(formData, "next")));
}

export async function signUpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = signUpSchema.safeParse({
    email: formString(formData, "email"),
    password: formString(formData, "password"),
    confirm: formString(formData, "confirm"),
  });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { emailRedirectTo: siteUrl("/auth/confirm?next=/account") },
  });
  if (error) {
    if (error.status === 429) return fail("Too many sign-up attempts. Please wait and try again.");
    if (error.status === 403 || /university email/i.test(error.message)) {
      return fail("Please sign up with your university email address.");
    }
    if (/password/i.test(error.message)) return fail(error.message);
    return fail("Sign-up failed. Please check your email address and try again.");
  }
  // With email confirmation turned off in Supabase, sign-up returns a session and the
  // student goes straight to the profile form; an administrator still approves the account.
  // If confirmation is turned back on, there is no session yet and the check-email page explains the next step.
  if (data.session) redirect("/account");
  redirect(`/check-email?email=${encodeURIComponent(parsed.data.email)}`);
}

export async function forgotPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = emailOnlySchema.safeParse({ email: formString(formData, "email") });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: siteUrl("/auth/confirm?next=/reset-password"),
  });
  if (error?.status === 429) return fail("Too many requests. Please wait and try again.");
  // Same answer whether or not the account exists, so emails cannot be probed.
  return ok("If an account exists for that email, a reset link is on its way.");
}

export async function resetPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = newPasswordSchema.safeParse({ password: formString(formData, "password"), confirm: formString(formData, "confirm") });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return fail("Your reset link has expired. Please request a new one.");
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return fail(error.message.includes("different") ? error.message : "Could not update the password. Try again.");
  redirect("/home");
}

export async function changePasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = newPasswordSchema.safeParse({ password: formString(formData, "password"), confirm: formString(formData, "confirm") });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return fail(error.message.includes("different") ? error.message : "Could not update the password. Try again.");
  return ok("Password updated.");
}

export async function changeEmailAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = emailOnlySchema.safeParse({ email: formString(formData, "email") });
  if (!parsed.success) return fromZodError(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser(
    { email: parsed.data.email },
    { emailRedirectTo: siteUrl("/auth/confirm?next=/account") },
  );
  if (error) {
    if (error.status === 429) return fail("Too many requests. Please wait and try again.");
    return fail("Could not start the email change. Use another university email address.");
  }
  return ok("Check both your old and new inbox and confirm the change.");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
