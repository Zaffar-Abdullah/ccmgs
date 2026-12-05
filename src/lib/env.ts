import { z } from "zod";

// Public values are inlined at build time, so they are read explicitly.
const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  NEXT_PUBLIC_SITE_URL: z.url(),
  NEXT_PUBLIC_ENABLED_MODULES: z.string().default("governance,clubs,events"),
});

const parsed = publicSchema.safeParse({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_ENABLED_MODULES: process.env.NEXT_PUBLIC_ENABLED_MODULES,
});

if (!parsed.success) {
  const missing = Object.keys(z.flattenError(parsed.error).fieldErrors).join(", ");
  throw new Error(`Missing or invalid public environment variables: ${missing}. Copy .env.example to .env.local.`);
}

export const publicEnv = parsed.data;

export type ModuleKey = "governance" | "clubs" | "events";

export function isModuleEnabled(module: ModuleKey): boolean {
  return publicEnv.NEXT_PUBLIC_ENABLED_MODULES.split(",")
    .map((m) => m.trim())
    .includes(module);
}

export function siteUrl(path = "/"): string {
  return new URL(path, publicEnv.NEXT_PUBLIC_SITE_URL).toString();
}
