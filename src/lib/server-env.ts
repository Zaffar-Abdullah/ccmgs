import "server-only";
import { z } from "zod";

// Server secrets are read lazily so pages that never need them still build.
const serverSchema = z.object({
  SUPABASE_SECRET_KEY: z.string().min(20),
  JOB_SECRET: z.string().min(24),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().min(3).default("CCMGS <no-reply@example.com>"),
});

export type ServerEnv = z.infer<typeof serverSchema>;

export function getServerEnv(): ServerEnv {
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("NEXT_PUBLIC_") && /SECRET|SERVICE_ROLE|RESEND|JOB_SECRET/.test(key)) {
      throw new Error(`Refusing to run: ${key} looks like a secret but is exposed to the browser.`);
    }
  }
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    const missing = Object.keys(z.flattenError(parsed.error).fieldErrors).join(", ");
    throw new Error(`Missing or invalid server environment variables: ${missing}`);
  }
  return parsed.data;
}
