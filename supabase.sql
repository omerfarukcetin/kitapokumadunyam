-- Kitap Okuma Dünyam — bulut senkronu için tek tablo.
-- Supabase > SQL Editor'e yapıştırıp "Run" de.

create table if not exists public.reading_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.reading_state enable row level security;

-- Herkes yalnızca kendi satırını görebilir ve değiştirebilir.
drop policy if exists "kendi verim - oku" on public.reading_state;
drop policy if exists "kendi verim - ekle" on public.reading_state;
drop policy if exists "kendi verim - güncelle" on public.reading_state;

create policy "kendi verim - oku" on public.reading_state
  for select using (auth.uid() = user_id);
create policy "kendi verim - ekle" on public.reading_state
  for insert with check (auth.uid() = user_id);
create policy "kendi verim - güncelle" on public.reading_state
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Bir cihazdaki değişiklik ötekine anında gelsin.
do $$
begin
  alter publication supabase_realtime add table public.reading_state;
exception when duplicate_object then null;
end $$;
