import { createClient } from '@supabase/supabase-js';

const rawUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  'https://hctdbcrymoztnfcdqqvp.supabase.co';

// Normalize if user supplied /rest/v1/ suffix
export const SUPABASE_URL = rawUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');

export const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
  'sb_publishable_O0EFUvhsspnlVSv6nYPO1g_vuP3c6Et';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});

export function isMissingTableError(error: unknown): boolean {
  if (!error) return false;
  const obj = error as { code?: string; message?: string; status?: number };
  const msg = String(obj.message || error);
  return (
    obj.code === 'PGRST205' ||
    obj.code === '42P01' ||
    msg.includes('Could not find the table') ||
    msg.includes('does not exist')
  );
}

export const SUPABASE_SETUP_SQL = `-- Jalankan script ini satu kali di Supabase SQL Editor
-- (Dashboard Supabase -> SQL Editor -> New Query -> Paste -> Run)

create table if not exists public.events (
  id text primary key,
  title text not null,
  organization text not null default 'Sekolah Islam Plus Tahfizh Attaufiq',
  date text not null,
  time_label text not null default '07:30 - 12:00 WIB',
  location text not null default '',
  description text not null default '',
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.participants (
  id text primary key,
  event_id text not null references public.events(id) on delete cascade,
  code text not null,
  name text not null,
  group_name text not null default '',
  role_label text not null default 'SISWA',
  order_number integer not null default 1,
  status text not null default 'absent' check (status in ('present', 'absent')),
  checked_in_at timestamptz null,
  checked_in_method text not null default 'none' check (checked_in_method in ('qr', 'manual', 'none')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, code)
);

create index if not exists idx_participants_event_id on public.participants(event_id);
create index if not exists idx_participants_code on public.participants(code);

alter table public.events enable row level security;
alter table public.participants enable row level security;

drop policy if exists "events_public_all" on public.events;
create policy "events_public_all" on public.events
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "participants_public_all" on public.participants;
create policy "participants_public_all" on public.participants
  for all
  to anon, authenticated
  using (true)
  with check (true);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'events'
  ) then
    alter publication supabase_realtime add table public.events;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'participants'
  ) then
    alter publication supabase_realtime add table public.participants;
  end if;
end $$;`;
