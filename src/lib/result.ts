import { z } from "zod";

// Shape returned by every Server Action and shown by <ActionForm>.
export type ActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

export const idleState: ActionState = { status: "idle" };

export function ok(message: string): ActionState {
  return { status: "success", message };
}

export function fail(message: string): ActionState {
  return { status: "error", message };
}

export function fromZodError(error: z.ZodError): ActionState {
  return {
    status: "error",
    message: "Please fix the highlighted fields.",
    fieldErrors: z.flattenError(error).fieldErrors as Record<string, string[] | undefined>,
  };
}

// Default text for the stable codes raised by database functions (app.fail).
const DEFAULT_MESSAGES: Record<string, string> = {
  UNAUTHENTICATED: "Please sign in again.",
  ACCOUNT_NOT_ACTIVE: "Your account is not active yet.",
  FORBIDDEN: "You do not have permission to do that.",
  NOT_FOUND: "That item no longer exists.",
  INVALID_STATE: "That action is not possible in the current state.",
  DUPLICATE: "This already exists.",
  VALIDATION: "Some values are not valid.",
  RATE_LIMITED: "Too many requests. Please wait a moment and try again.",
  NON_DELEGABLE: "That permission cannot be given to a Moderator.",
};

type DbError = { message?: string; details?: string | null; code?: string } | null | undefined;

// Turns a Supabase/PostgREST error into a friendly message. Raw database
// errors are never shown; unknown errors get a generic message.
export function fromDbError(error: DbError, overrides: Record<string, string> = {}): ActionState {
  const code = error?.message ?? "";
  const detail = error?.details?.trim();
  const known = overrides[code] ?? DEFAULT_MESSAGES[code];
  if (known) {
    return { status: "error", message: detail && !overrides[code] ? detail : known };
  }
  if (error?.code === "42501") {
    return { status: "error", message: DEFAULT_MESSAGES.FORBIDDEN };
  }
  return { status: "error", message: "Something went wrong. Please try again." };
}

export function formString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}
