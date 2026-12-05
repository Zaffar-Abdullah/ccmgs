import { AppShell } from "@/components/layout/app-shell";
import { requireViewer } from "@/lib/auth/context";

// Every page inside (app) needs a signed-in user. Pages that need an
// approved account call requireActiveViewer() themselves.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  return <AppShell viewer={viewer}>{children}</AppShell>;
}
