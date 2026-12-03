-- Shared Home Inventory - core schema (SPECIFICATION.md v1.1, §7 and §8)
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- The whole script runs in one transaction: if any statement fails, nothing is applied.

begin;

-- ---------------------------------------------------------------------------
-- 1. Table: items
-- ---------------------------------------------------------------------------
create table public.items (
  id          uuid        primary key default gen_random_uuid(),
  name        text        not null
                          check (char_length(btrim(name)) >= 1 and char_length(name) <= 100),
  quantity    integer     not null default 1
                          check (quantity between 0 and 999),
  place       text        not null
                          check (place in ('fridge', 'wardrobe', 'cupboard')),
  expiry_date date,
  note        text        check (note is null or char_length(note) <= 200),
  -- Nullable + "on delete set null": if a test user is later deleted from Supabase Auth,
  -- their items stay and are shown as "Unknown". Normal inserts always set it (see trigger).
  created_by  uuid        references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid        references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now()
);

comment on table public.items is 'Household inventory shared by all approved users.';

-- F03: list sorted by place then name, filter by place.
create index items_place_name_idx on public.items (place, name);

-- ---------------------------------------------------------------------------
-- 2. Triggers: the database, not the client, records who changed what and when
-- ---------------------------------------------------------------------------

-- On insert: author = signed-in user, timestamps = now, updated_* = created_*.
create function public.items_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_by := auth.uid();
  new.created_at := pg_catalog.now();
  new.updated_by := new.created_by;
  new.updated_at := new.created_at;
  return new;
end;
$$;

-- On update: record the editor and time; id and creation fields cannot change.
create or replace function public.items_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.id         := old.id;
  new.created_at := old.created_at;

  -- Deleting a user from Supabase Auth runs ON DELETE SET NULL, which is an UPDATE that sets
  -- created_by and/or updated_by to null. Clients cannot write these columns (see the column
  -- grants below), so a change from a value to null can only come from that cascade:
  -- let it through and keep the rest of the row (last editor, updated_at) as it was.
  if (new.created_by is null and old.created_by is not null)
     or (new.updated_by is null and old.updated_by is not null) then
    return new;
  end if;

  -- Normal edit by a signed-in user.
  new.created_by := old.created_by;
  new.updated_by := auth.uid();
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create trigger items_set_insert_fields
  before insert on public.items
  for each row execute function public.items_before_insert();

create trigger items_set_update_fields
  before update on public.items
  for each row execute function public.items_before_update();

-- ---------------------------------------------------------------------------
-- 3. Row Level Security: items
--    Signed-in family members share everything; anonymous users get nothing.
--    (WITH CHECK is evaluated after the BEFORE triggers above.)
-- ---------------------------------------------------------------------------
alter table public.items enable row level security;

create policy items_select_authenticated
  on public.items for select
  to authenticated
  using (true);

create policy items_insert_own
  on public.items for insert
  to authenticated
  with check (created_by = (select auth.uid()));

create policy items_update_authenticated
  on public.items for update
  to authenticated
  using (true)
  with check (updated_by = (select auth.uid()));

create policy items_delete_authenticated
  on public.items for delete
  to authenticated
  using (true);

-- Privileges: no access for anon; authenticated may only write the editable columns.
revoke all on table public.items from anon, authenticated;
grant select, delete on table public.items to authenticated;
grant insert (name, quantity, place, expiry_date, note) on table public.items to authenticated;
grant update (name, quantity, place, expiry_date, note) on table public.items to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Table: profiles (short label shown instead of the email)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id    uuid primary key references auth.users (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 30)
);

comment on table public.profiles is 'Display label per user. Filled by the developer in the SQL Editor; read-only for the app.';

alter table public.profiles enable row level security;

create policy profiles_select_authenticated
  on public.profiles for select
  to authenticated
  using (true);

-- No insert/update/delete policy and no write privilege: the app can only read labels.
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;

commit;

-- ---------------------------------------------------------------------------
-- AFTER creating the two test users (Authentication -> Users -> Add user),
-- run this separately, replacing the emails and labels:
--
-- insert into public.profiles (id, label)
-- select id, 'Mom' from auth.users where email = 'user-a@example.com'
-- union all
-- select id, 'Rassoul' from auth.users where email = 'user-b@example.com';
--
-- Check:
-- select p.label, u.email from public.profiles p join auth.users u on u.id = p.id;
-- ---------------------------------------------------------------------------
