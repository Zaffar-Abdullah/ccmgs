import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { FieldError } from "@/components/ui/action-form";

const control =
  "block w-full rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring";

export function Field({
  label,
  name,
  hint,
  children,
}: {
  label: string;
  name: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={name} className="mb-1 block text-sm font-medium text-foreground">
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      <FieldError name={name} />
    </div>
  );
}

export function Input({ className, name, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input id={name} name={name} aria-describedby={name ? `${name}-error` : undefined} className={cn(control, className)} {...props} />;
}

export function Textarea({ className, name, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea id={name} name={name} rows={4} className={cn(control, className)} {...props} />;
}

export function Select({ className, name, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select id={name} name={name} className={cn(control, className)} {...props}>
      {children}
    </select>
  );
}

export function Checkbox({ name, label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className="flex items-start gap-2 text-sm text-foreground">
      <input type="checkbox" name={name} className="mt-1 h-4 w-4 accent-[var(--color-primary)]" {...props} />
      <span>{label}</span>
    </label>
  );
}
