-- Mealtrack – Grundschema
-- Tabellen, Fremdschlüssel, Indizes, Row Level Security, Storage-Bucket und RPC.

-- ─────────────────────────────────────────────────────────────
-- Hilfsfunktion: updated_at automatisch setzen
-- ─────────────────────────────────────────────────────────────
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- profiles
-- ─────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  age                smallint     check (age between 10 and 120),
  height_cm          numeric(5,1) check (height_cm between 100 and 250),
  current_weight     numeric(5,2) check (current_weight between 20 and 400),
  target_weight      numeric(5,2) check (target_weight between 20 and 400),
  activity_level     text         check (activity_level in ('sedentary','light','moderate','active','very_active')),
  daily_calorie_goal integer      not null default 2200 check (daily_calorie_goal between 500 and 10000),
  protein_goal       integer      not null default 150  check (protein_goal between 0 and 1000),
  carbs_goal         integer      not null default 220  check (carbs_goal between 0 and 1500),
  fat_goal           integer      not null default 70   check (fat_goal between 0 and 1000),
  created_at         timestamptz  not null default now(),
  updated_at         timestamptz  not null default now()
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Profil beim Registrieren automatisch anlegen
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─────────────────────────────────────────────────────────────
-- food_entries
-- ─────────────────────────────────────────────────────────────
create table if not exists public.food_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  meal_name   text not null check (char_length(meal_name) between 1 and 120),
  meal_type   text not null check (meal_type in ('breakfast','lunch','dinner','snack')),
  image_url   text,                       -- Pfad im Bucket food-images (privat)
  calories    numeric(7,1) not null default 0 check (calories >= 0),
  protein     numeric(6,1) not null default 0 check (protein  >= 0),
  carbs       numeric(6,1) not null default 0 check (carbs    >= 0),
  fat         numeric(6,1) not null default 0 check (fat      >= 0),
  consumed_at timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists food_entries_user_consumed_idx
  on public.food_entries (user_id, consumed_at desc);

create trigger food_entries_updated_at
  before update on public.food_entries
  for each row execute function public.set_updated_at();

-- ─────────────────────────────────────────────────────────────
-- food_items
-- ─────────────────────────────────────────────────────────────
create table if not exists public.food_items (
  id            uuid primary key default gen_random_uuid(),
  food_entry_id uuid not null references public.food_entries (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 120),
  amount_g      numeric(7,1) not null default 0 check (amount_g >= 0),
  calories      numeric(7,1) not null default 0 check (calories >= 0),
  protein       numeric(6,1) not null default 0 check (protein  >= 0),
  carbs         numeric(6,1) not null default 0 check (carbs    >= 0),
  fat           numeric(6,1) not null default 0 check (fat      >= 0)
);

create index if not exists food_items_entry_idx on public.food_items (food_entry_id);

-- ─────────────────────────────────────────────────────────────
-- weight_entries (ein Eintrag pro Tag)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.weight_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  weight_kg   numeric(5,2) not null check (weight_kg between 20 and 400),
  recorded_at date not null default current_date,
  created_at  timestamptz not null default now(),
  unique (user_id, recorded_at)
);

create index if not exists weight_entries_user_recorded_idx
  on public.weight_entries (user_id, recorded_at desc);

-- ─────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────
alter table public.profiles       enable row level security;
alter table public.food_entries   enable row level security;
alter table public.food_items     enable row level security;
alter table public.weight_entries enable row level security;

-- profiles
create policy "profiles_select_own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- food_entries
create policy "food_entries_select_own" on public.food_entries
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "food_entries_insert_own" on public.food_entries
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "food_entries_update_own" on public.food_entries
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "food_entries_delete_own" on public.food_entries
  for delete to authenticated using ((select auth.uid()) = user_id);

-- food_items (Zugriff über den zugehörigen Eintrag)
create policy "food_items_select_own" on public.food_items
  for select to authenticated using (exists (
    select 1 from public.food_entries e
    where e.id = food_entry_id and e.user_id = (select auth.uid())));
create policy "food_items_insert_own" on public.food_items
  for insert to authenticated with check (exists (
    select 1 from public.food_entries e
    where e.id = food_entry_id and e.user_id = (select auth.uid())));
create policy "food_items_update_own" on public.food_items
  for update to authenticated using (exists (
    select 1 from public.food_entries e
    where e.id = food_entry_id and e.user_id = (select auth.uid())));
create policy "food_items_delete_own" on public.food_items
  for delete to authenticated using (exists (
    select 1 from public.food_entries e
    where e.id = food_entry_id and e.user_id = (select auth.uid())));

-- weight_entries
create policy "weight_entries_select_own" on public.weight_entries
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "weight_entries_insert_own" on public.weight_entries
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "weight_entries_update_own" on public.weight_entries
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "weight_entries_delete_own" on public.weight_entries
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ─────────────────────────────────────────────────────────────
-- RPC: Mahlzeit inkl. Lebensmitteln atomar speichern
-- Läuft mit den Rechten des Aufrufers (RLS greift).
-- ─────────────────────────────────────────────────────────────
create or replace function public.save_food_entry(entry jsonb, items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := nullif(entry->>'id', '')::uuid;
begin
  if jsonb_typeof(items) <> 'array' then
    raise exception 'items must be an array';
  end if;

  if v_id is null then
    insert into public.food_entries (meal_name, meal_type, image_url, consumed_at)
    values (
      entry->>'meal_name',
      entry->>'meal_type',
      nullif(entry->>'image_url', ''),
      coalesce((entry->>'consumed_at')::timestamptz, now())
    )
    returning id into v_id;
  else
    update public.food_entries set
      meal_name   = entry->>'meal_name',
      meal_type   = entry->>'meal_type',
      image_url   = coalesce(nullif(entry->>'image_url', ''), image_url),
      consumed_at = coalesce((entry->>'consumed_at')::timestamptz, consumed_at)
    where id = v_id;
    if not found then
      raise exception 'entry not found';
    end if;
    delete from public.food_items where food_entry_id = v_id;
  end if;

  insert into public.food_items (food_entry_id, name, amount_g, calories, protein, carbs, fat)
  select v_id,
         left(coalesce(nullif(trim(i->>'name'), ''), 'Lebensmittel'), 120),
         greatest(coalesce((i->>'amount_g')::numeric, 0), 0),
         greatest(coalesce((i->>'calories')::numeric, 0), 0),
         greatest(coalesce((i->>'protein')::numeric,  0), 0),
         greatest(coalesce((i->>'carbs')::numeric,    0), 0),
         greatest(coalesce((i->>'fat')::numeric,      0), 0)
  from jsonb_array_elements(items) as i;

  -- Summen immer serverseitig aus den Einzelpositionen berechnen
  update public.food_entries e set
    calories = coalesce(s.calories, 0),
    protein  = coalesce(s.protein, 0),
    carbs    = coalesce(s.carbs, 0),
    fat      = coalesce(s.fat, 0)
  from (
    select sum(calories) calories, sum(protein) protein, sum(carbs) carbs, sum(fat) fat
    from public.food_items where food_entry_id = v_id
  ) s
  where e.id = v_id;

  return v_id;
end;
$$;

revoke all on function public.save_food_entry(jsonb, jsonb) from public, anon;
grant execute on function public.save_food_entry(jsonb, jsonb) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Storage: privater Bucket für Essensbilder
-- Pfad-Konvention: <user_id>/<dateiname>.jpg
-- ─────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('food-images', 'food-images', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "food_images_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'food-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "food_images_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'food-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "food_images_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'food-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
