import { cn } from "@/lib/cn";

// The CCMGS mark: an open club ring with a seat waiting to be filled (the marigold dot)
// and a check for verified membership and certificates.
export function LogoMark({ className, title = "CCMGS", tone = "dark" }: { className?: string; title?: string; tone?: "dark" | "light" }) {
  // "light" is for dark backgrounds: a white tile with the ring in campus green.
  const tile = tone === "light" ? "#fff" : "var(--color-primary)";
  const ink = tone === "light" ? "var(--color-primary)" : "#fff";
  return (
    <svg viewBox="0 0 64 64" role="img" aria-label={title} className={cn("h-9 w-9 shrink-0", className)}>
      <rect width="64" height="64" rx="15" fill={tile} />
      <path d="M47.76 29.22 A16 16 0 1 1 40 18.14" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      <circle cx="45.11" cy="22.82" r="4.2" fill="var(--color-marigold)" />
      <path d="M24.5 32.5 L29.5 37.5 L39 27.5" fill="none" stroke={ink} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className, tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark tone={tone} />
      <span className="leading-none">
        <span className={cn("block font-display text-lg font-bold tracking-tight", tone === "light" ? "text-white" : "text-foreground")}>
          CCMGS
        </span>
        <span className={cn("hidden text-[11px] font-medium sm:block", tone === "light" ? "text-white/75" : "text-muted-foreground")}>
          Campus clubs, well governed
        </span>
      </span>
    </span>
  );
}
