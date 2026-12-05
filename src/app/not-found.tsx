import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-muted-foreground">The page does not exist, or you do not have access to it.</p>
      <Link href="/home" className="mt-6 inline-block text-primary hover:underline">
        Go to home
      </Link>
    </main>
  );
}
