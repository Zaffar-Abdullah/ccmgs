import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { getServerEnv } from "@/lib/server-env";

// Secret-key client that BYPASSES RLS. Use it ONLY in the email job route.
// Never import this file from a page, a Server Action or a client component.
export function createAdminClient() {
  const { SUPABASE_SECRET_KEY } = getServerEnv();
  return createClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
