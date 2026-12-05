"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-muted-foreground">The problem was logged. Please try again.</p>
      <button type="button" onClick={reset} className="mt-6 text-primary hover:underline">
        Try again
      </button>
    </main>
  );
}
