create table if not exists public.eitaa_welcome_messages (
  eitaa_user_id text primary key
    check (eitaa_user_id ~ '^[0-9]{1,16}$'),
  status text not null
    check (status in ('sending', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);

alter table public.eitaa_welcome_messages enable row level security;
revoke all on table public.eitaa_welcome_messages from anon, authenticated;
grant all on table public.eitaa_welcome_messages to service_role;
