create table if not exists public.focus_memory (
  user_id uuid not null references public.profiles (id) on delete cascade,
  archetype text not null check (archetype in ('upper-body', 'lower-body', 'full-body', 'core-stability', 'cardio-endurance', 'mobility-recovery')),
  focus_id text not null,
  label text not null,
  is_balanced boolean not null default false,
  remembered_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, archetype)
);

create index if not exists idx_focus_memory_user_id on public.focus_memory (user_id);

drop trigger if exists set_focus_memory_updated_at on public.focus_memory;
create trigger set_focus_memory_updated_at
  before update on public.focus_memory
  for each row execute procedure public.set_updated_at();

alter table public.focus_memory enable row level security;

drop policy if exists "focus_memory_all_own" on public.focus_memory;
create policy "focus_memory_all_own" on public.focus_memory
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
