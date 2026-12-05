"use client";

import { createContext, useActionState, useContext, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { idleState, type ActionState } from "@/lib/result";
import { cn } from "@/lib/cn";
import { buttonClass } from "@/components/ui/button";

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

const FormStateContext = createContext<ActionState>(idleState);

// Wraps a Server Action: shows pending state, field errors and the result message.
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  inline = false,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  inline?: boolean;
}) {
  const [state, formAction] = useActionState(action, idleState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (resetOnSuccess && state.status === "success") formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <FormStateContext.Provider value={state}>
      <form ref={formRef} action={formAction} className={cn(inline ? "inline-flex flex-wrap items-center gap-2" : "space-y-4", className)}>
        {children}
        <FormMessage state={state} />
      </form>
    </FormStateContext.Provider>
  );
}

function FormMessage({ state }: { state: ActionState }) {
  if (state.status === "idle" || !state.message) return null;
  return (
    <p
      role={state.status === "error" ? "alert" : "status"}
      className={cn(
        "rounded-[var(--radius-sm)] px-3 py-2 text-sm",
        state.status === "error" ? "bg-danger-soft text-danger" : "bg-success-soft text-success",
      )}
    >
      {state.message}
    </p>
  );
}

export function FieldError({ name }: { name: string }) {
  const state = useContext(FormStateContext);
  const errors = state.fieldErrors?.[name];
  if (!errors?.length) return null;
  return (
    <p id={`${name}-error`} className="mt-1 text-sm text-danger">
      {errors[0]}
    </p>
  );
}

export function SubmitButton({
  children,
  variant = "primary",
  size = "md",
  className,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={buttonClass(variant, size, className)}>
      {pending ? "Working…" : children}
    </button>
  );
}
