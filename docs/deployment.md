# Deployment guide

This guide takes CCMGS from an empty Supabase project and an empty Vercel project to a working site.
Every secret stays in the Supabase dashboard, Vercel environment settings or your own `.env.local`.
**Never commit a secret and never paste one into a chat or an issue.**

## 1. Supabase project

1. Create a project at supabase.com. Pick the region closest to Bangladesh (Singapore).
2. Link and push the database from your computer:

   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push          # applies supabase/migrations in order
   ```

3. Run the seed **once** in the SQL editor: paste `supabase/seeds/01_governance.sql`, and **before
   pressing Run** replace `example.edu` with the university's real email domain (for example
   `diu.edu.bd`). Otherwise the sign-up hook rejects everyone, including the first admin.
   Do not commit the real domain change; later domains are managed in **Admin → Settings**.

### 1.1 Auth settings (Dashboard → Authentication)

| Setting | Value |
|---|---|
| Site URL | `https://<your-vercel-domain>` |
| Redirect URLs | `https://<your-vercel-domain>/**` and `http://localhost:3000/**` |
| Email confirmations | On |
| Hooks → Before User Created | Postgres function `app.hook_check_email_domain` |
| Email templates | Copy the three files in `supabase/templates/` into Confirm signup, Reset password and Change email |

The hook rejects sign-ups from domains that are not in the allowed list, so it must be turned on.

### 1.2 SMTP for Auth emails (Dashboard → Authentication → SMTP)

Supabase's built-in mailer is rate-limited and only for testing. Use Resend:

| Field | Value |
|---|---|
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | your Resend API key (typed in the dashboard only) |
| Sender | an address on a domain you verified in Resend |

### 1.3 Scheduled jobs (pg_cron + pg_net + Vault)

Enable the `pg_cron` and `pg_net` extensions (Dashboard → Database → Extensions).
Then run this in the SQL editor. Replace the two placeholders; the secret goes into Vault, not into the job text.

```sql
select vault.create_secret('<same value as JOB_SECRET in Vercel>', 'job_secret');
select vault.create_secret('https://<your-vercel-domain>', 'site_url');

-- Send queued notification emails every 5 minutes.
select cron.schedule('email-outbox', '*/5 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'site_url') || '/api/jobs/email-outbox',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-job-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'job_secret')
    ),
    body := '{}'::jsonb
  );
$$);

-- Reminders for events starting in about 24 hours (hourly, idempotent).
select cron.schedule('event-reminders', '7 * * * *', $$ select app.enqueue_event_reminders(); $$);

-- Expire memberships whose end date has passed (daily, 00:15 Dhaka = 18:15 UTC).
select cron.schedule('expire-memberships', '15 18 * * *', $$ select app.expire_memberships(); $$);

-- Delete old rate-limit rows, read notifications, sent email rows; blank deleted chat text.
select cron.schedule('daily-cleanup', '45 18 * * *', $$ select app.run_daily_cleanup(); $$);
```

Check it works: **Admin → System health** shows each job run, and failed emails with their error.

### 1.4 First Master Admin

Nobody can approve accounts until one admin exists. Sign up normally with your university email,
confirm the email, complete the profile, then run in the SQL editor:

```sql
select app.bootstrap_master_admin('your.name@your-university.edu');
```

The function only works while there is no admin yet; after that, admins are granted from
**Admin → Accounts** and every grant is written to the audit log.

## 2. Vercel

1. Import the GitHub repository. Framework preset: Next.js. Node 22.
2. Add these environment variables (Production and Preview):

| Name | Where to get it | Browser? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → API keys → publishable | yes (RLS protects data) |
| `NEXT_PUBLIC_SITE_URL` | your Vercel domain with `https://` | yes |
| `NEXT_PUBLIC_ENABLED_MODULES` | `governance,clubs,events` | yes |
| `SUPABASE_SECRET_KEY` | Supabase → API keys → secret | **server only** |
| `RESEND_API_KEY` | Resend dashboard | **server only** |
| `EMAIL_FROM` | e.g. `CCMGS <no-reply@your-domain>` | server only |
| `JOB_SECRET` | any random string of 32+ characters | **server only** |

`src/lib/server-env.ts` refuses to start if a secret name is given a `NEXT_PUBLIC_` prefix.

3. Deploy. Then set the Supabase Site URL (step 1.1) to the final domain.

## 3. Checklist after the first deploy

- [ ] Sign-up with a non-university address is rejected.
- [ ] The confirmation email arrives and its link opens `/auth/confirm` on the live domain.
- [ ] The Master Admin can open `/admin` and approve a second account.
- [ ] `curl -X POST https://<domain>/api/jobs/email-outbox` returns 401.
- [ ] **Admin → System health** shows an `email-outbox` run within 5 minutes.
- [ ] `/verify/<code>` of an issued certificate says "valid" in a private browser window.

## 4. Backups and recovery

- Free Supabase projects have daily backups for a short period only. Before presentations and before
  each `db push`, export a dump: `npx supabase db dump --data-only -f backup.sql` (keep it out of git).
- Migrations are the source of truth. Never edit tables by hand in the dashboard; write a new migration.
- To roll back an app release, use Vercel → Deployments → "Promote" on the previous deployment.
