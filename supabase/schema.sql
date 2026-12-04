-- Run once in the Supabase SQL Editor for this site's project.
-- Passwords and sessions stay in Supabase Auth. This table contains only
-- learning progress and is never readable without a signed-in user.

create table if not exists public.learning_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_key text not null check (char_length(item_key) between 1 and 160),
  item_value jsonb not null check (octet_length(item_value::text) <= 65536),
  updated_at timestamptz not null default now(),
  primary key (user_id, item_key)
);

alter table public.learning_progress enable row level security;
alter table public.learning_progress force row level security;

revoke all on public.learning_progress from anon;
grant select, insert, update, delete on public.learning_progress to authenticated;

drop policy if exists "read own progress" on public.learning_progress;
create policy "read own progress"
on public.learning_progress for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "insert own progress" on public.learning_progress;
create policy "insert own progress"
on public.learning_progress for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "update own progress" on public.learning_progress;
create policy "update own progress"
on public.learning_progress for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "delete own progress" on public.learning_progress;
create policy "delete own progress"
on public.learning_progress for delete to authenticated
using ((select auth.uid()) = user_id);

create or replace function public.touch_learning_progress()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists learning_progress_updated_at on public.learning_progress;
create trigger learning_progress_updated_at
before update on public.learning_progress
for each row execute function public.touch_learning_progress();
