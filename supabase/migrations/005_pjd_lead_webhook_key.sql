-- The key the submit-lead function shows to the n8n workflow that emails Paul ("PJD New Lead Notification").
-- That workflow was switched off on 26 Nov 2026 because anyone who knew its address could post to it. It now
-- answers only posts that carry this key, and only submit-lead can read the key: the table has row security on
-- with no policies, and the public and signed-in roles have no grants on it, the same as pjd_leads (004).
--
-- The key is made here, on the server, so it is in no file and no one has seen it. The workflow holds only its
-- SHA-256, read with:
--   select encode(extensions.digest(value, 'sha256'), 'hex') from public.pjd_secrets where name = 'lead_webhook_key';
-- To change the key: update the row, then put the new SHA-256 in the workflow's "Key matches?" step.
create table if not exists public.pjd_secrets (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);

alter table public.pjd_secrets enable row level security;
revoke all on table public.pjd_secrets from anon, authenticated;

insert into public.pjd_secrets (name, value)
values ('lead_webhook_key', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (name) do nothing;
