export const metadata = { title: "Privacy notice" };

export default function PrivacyPage() {
  return (
    <article className="max-w-3xl space-y-4 text-sm leading-6">
      <h1 className="text-2xl font-semibold">Privacy notice</h1>
      <p>CCMGS is an academic project of the department. This notice explains what it stores and why.</p>
      <h2 className="text-lg font-semibold">What we store</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Your university email, name, student ID, department and batch, to verify that you are a student.</li>
        <li>Your club applications, memberships, roles, event registrations, attendance and certificates.</li>
        <li>Messages you post in club chat channels and notices you publish.</li>
        <li>An audit trail of administrative actions, which cannot be edited.</li>
      </ul>
      <h2 className="text-lg font-semibold">Who can see it</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Master Admins (department staff) can see account details to approve and manage accounts.</li>
        <li>Club Heads see the details of their own club&apos;s applicants and members only.</li>
        <li>Other students see only your name, department and batch inside clubs you share, and only if the club allows it.</li>
        <li>The public certificate verification page shows only the certificate holder&apos;s name, event, club, date and status.</li>
      </ul>
      <h2 className="text-lg font-semibold">Emails</h2>
      <p>We send account, application and event emails. They never include passwords, tokens or your student ID.</p>
      <h2 className="text-lg font-semibold">Deletion</h2>
      <p>
        Ask a Master Admin to deactivate your account. Audit entries and issued certificates are kept so that records
        stay truthful.
      </p>
    </article>
  );
}
