import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Card, PageHeader } from "@/components/ui/display";
import { visibleNav } from "@/components/layout/app-shell";
import { requireViewer } from "@/lib/auth/context";

export const metadata = { title: "Home" };

export default async function HomePage() {
  const viewer = await requireViewer();
  if (viewer.account_status !== "active") redirect("/account");
  const links = visibleNav(viewer).filter((item) => item.href !== "/home");

  return (
    <div className="space-y-6">
      <PageHeader title={`Welcome, ${viewer.full_name ?? "student"}`} description="Choose where to go next." />
      {viewer.roles.length > 0 ? (
        <Card title="Your club roles">
          <ul className="divide-y divide-border">
            {viewer.roles.map((role) => (
              <li key={`${role.club_id}-${role.role}`} className="flex items-center justify-between py-2 text-sm">
                <span>{role.club_name}</span>
                <Badge tone={role.role === "head" ? "info" : "neutral"}>{role.role === "head" ? "Club Head" : "Moderator"}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {links.map((item) => (
          <Link key={item.href} href={item.href} className="rounded-[var(--radius-lg)] border border-border bg-surface p-4 hover:border-primary">
            <span className="font-medium text-foreground">{item.label}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
