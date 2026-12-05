import { requireAdmin } from "@/lib/auth/context";

// Hides admin pages from everyone else. The database checks again on every action.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <>{children}</>;
}
