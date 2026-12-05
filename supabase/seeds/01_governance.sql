-- LOCAL development seed (synthetic only). Runs on `npx supabase db reset`.
-- No users and no passwords are created here. To get a local Master Admin:
--   1. sign up at http://localhost:3000/signup with any name@example.edu address,
--   2. open the confirmation email in the local inbox (http://localhost:54324),
--   3. in Supabase Studio (http://localhost:54323) SQL editor run:
--        select app.bootstrap_master_admin('name@example.edu');
insert into public.allowed_email_domains (domain) values ('example.edu')
on conflict (domain) do nothing;
