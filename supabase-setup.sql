-- Locksmith Tracker: one-time database setup.
-- Paste this whole thing into Supabase > SQL Editor > New query, then press Run.

create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  id         text        not null,
  kind       text        not null,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted    boolean     not null default false,
  server_ts  timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create index if not exists records_user_server_ts on public.records (user_id, server_ts);

-- Only the signed-in owner can see or change their own rows.
alter table public.records enable row level security;
drop policy if exists "records_select_own" on public.records;
drop policy if exists "records_insert_own" on public.records;
drop policy if exists "records_update_own" on public.records;
drop policy if exists "records_delete_own" on public.records;
create policy "records_select_own" on public.records for select to authenticated using (auth.uid() = user_id);
create policy "records_insert_own" on public.records for insert to authenticated with check (auth.uid() = user_id);
create policy "records_update_own" on public.records for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "records_delete_own" on public.records for delete to authenticated using (auth.uid() = user_id);

grant select, insert, update, delete on public.records to authenticated;

-- Stamp each change with the server time, and never let an older
-- edit overwrite a newer one (protects offline edits from two devices).
create or replace function public.records_touch() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  new.server_ts := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
for each row execute function public.records_touch();
