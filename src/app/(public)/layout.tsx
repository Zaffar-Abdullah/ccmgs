import { PublicHeader } from "@/components/layout/public-header";
import { LogoMark } from "@/components/brand/logo";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>
      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <LogoMark className="h-7 w-7" />
            <span>Campus Club Management &amp; Governance System</span>
          </div>
          <p>Department of Information and Communication Engineering, Daffodil International University</p>
        </div>
      </footer>
    </div>
  );
}
