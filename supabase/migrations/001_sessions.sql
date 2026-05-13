create extension if not exists moddatetime;

create table if not exists sessions (
  session_id    uuid primary key,
  step          int not null default 0,
  fields        jsonb not null default '{}',
  lang          text not null default 'en' check (lang in ('en', 'fr')),
  notify_status text not null default 'pending' check (notify_status in ('pending', 'sent', 'failed')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger set_updated_at
  before update on sessions
  for each row execute function moddatetime('updated_at');
