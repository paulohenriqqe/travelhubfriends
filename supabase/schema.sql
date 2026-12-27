-- =====================================================================
-- Bora: banco de dados completo (tabelas, permissões e segurança)
-- Onde colar: painel do Supabase > SQL Editor > New query > Run
-- Pode rodar de novo sem perder dados.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABELAS
-- ---------------------------------------------------------------------

-- Um perfil por conta. Guarda só o nome que os amigos veem, nunca o e-mail.
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  created_at   timestamptz not null default now()
);

create table if not exists public.trips (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  kind        text not null default 'viagem' check (kind in ('viagem', 'evento')),
  destination text not null default '' check (char_length(destination) <= 120),
  start_date  date,
  end_date    date,
  invite_code text not null unique,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint trips_dates check (end_date is null or (start_date is not null and end_date >= start_date))
);

-- Quem participa de cada viagem. É esta tabela que decide quem vê o quê.
create table if not exists public.trip_members (
  trip_id   uuid not null references public.trips (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  role      text not null default 'participante' check (role in ('dono', 'participante')),
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

create table if not exists public.itinerary_items (
  id             uuid primary key default gen_random_uuid(),
  trip_id        uuid not null references public.trips (id) on delete cascade,
  title          text not null check (char_length(btrim(title)) between 1 and 120),
  category       text not null check (category in ('voo', 'hospedagem', 'passeio', 'restaurante', 'evento', 'custo')),
  -- Data e hora do lugar, sem fuso: voo das 10h continua às 10h para todo mundo.
  item_date      date,
  item_time      time,
  city           text not null default '' check (char_length(city) <= 120),
  address        text not null default '' check (char_length(address) <= 200),
  lat            double precision check (lat between -90 and 90),
  lng            double precision check (lng between -180 and 180),
  estimated_cost numeric(12, 2) not null default 0 check (estimated_cost >= 0),
  -- true: divide entre todos. false: o valor é só de quem adicionou.
  is_shared      boolean not null default true,
  -- Só http e https, para ninguém salvar um link que roda código.
  url            text not null default '' check (url = '' or (url ~* '^https?://' and char_length(url) <= 500)),
  notes          text not null default '' check (char_length(notes) <= 1000),
  created_by     uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint items_point check ((lat is null) = (lng is null)),
  constraint items_time  check (item_time is null or item_date is not null)
);

create index if not exists trip_members_user on public.trip_members (user_id);
create index if not exists items_trip_date   on public.itinerary_items (trip_id, item_date, item_time);
create index if not exists items_created_by  on public.itinerary_items (created_by);
create index if not exists trips_created_by  on public.trips (created_by);

-- ---------------------------------------------------------------------
-- 2. FUNÇÕES INTERNAS
-- Ficam no schema "private", que a API não publica. São "security definer"
-- para consultar trip_members sem a regra da tabela chamar a si mesma.
-- ---------------------------------------------------------------------
create schema if not exists private;

create or replace function private.is_member(p_trip uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_members m
                 where m.trip_id = p_trip and m.user_id = (select auth.uid()));
$$;

create or replace function private.is_owner(p_trip uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_members m
                 where m.trip_id = p_trip and m.user_id = (select auth.uid()) and m.role = 'dono');
$$;

create or replace function private.shares_trip_with(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_members me
                 join public.trip_members other on other.trip_id = me.trip_id
                 where me.user_id = (select auth.uid()) and other.user_id = p_user);
$$;

-- Dez letras e números, sem 0/O e 1/I, para ninguém errar ao digitar nem conseguir adivinhar.
create or replace function private.new_invite_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  random bytea := uuid_send(gen_random_uuid());
  place integer;
  code text := '';
begin
  -- As posições 6 e 8 do uuid têm partes fixas, por isso ficam de fora.
  foreach place in array array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12] loop
    code := code || substr(alphabet, get_byte(random, place) % 32 + 1, 1);
  end loop;
  return code;
end $$;

-- Conta nova ganha um perfil sozinha, com o nome digitado no cadastro ou o do Google.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(
    nullif(btrim(left(btrim(new.raw_user_meta_data ->> 'display_name'), 60)), ''),
    nullif(btrim(left(btrim(new.raw_user_meta_data ->> 'full_name'), 60)), ''),
    nullif(btrim(left(btrim(new.raw_user_meta_data ->> 'name'), 60)), ''),
    'Viajante'))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists items_touch on public.itinerary_items;
create trigger items_touch before update on public.itinerary_items
  for each row execute function private.touch_updated_at();

-- Contas criadas antes deste script também ganham perfil.
insert into public.profiles (id, display_name)
select u.id, coalesce(nullif(btrim(left(btrim(coalesce(u.raw_user_meta_data ->> 'display_name', u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name')), 60)), ''), 'Viajante')
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 3. AÇÕES QUE O APP CHAMA
-- Criar e entrar passam por aqui: ninguém se coloca numa viagem sem o código.
-- ---------------------------------------------------------------------
create or replace function public.create_trip(
  p_name text, p_kind text default 'viagem', p_destination text default '',
  p_start date default null, p_end date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  new_id uuid;
begin
  if me is null then raise exception 'login_required'; end if;
  insert into public.trips (name, kind, destination, start_date, end_date, invite_code, created_by)
  values (btrim(p_name), p_kind, btrim(coalesce(p_destination, '')), p_start, p_end, private.new_invite_code(), me)
  returning id into new_id;
  insert into public.trip_members (trip_id, user_id, role) values (new_id, me, 'dono');
  return new_id;
end $$;

create or replace function public.join_trip(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  found_id uuid;
begin
  if me is null then raise exception 'login_required'; end if;
  select id into found_id from public.trips
  where invite_code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if found_id is null then raise exception 'invite_not_found'; end if;
  insert into public.trip_members (trip_id, user_id) values (found_id, me) on conflict do nothing;
  return found_id;
end $$;

-- Troca o código, para o convite antigo parar de valer.
create or replace function public.renew_invite(p_trip uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  code text := private.new_invite_code();
begin
  if not private.is_owner(p_trip) then raise exception 'not_allowed'; end if;
  update public.trips set invite_code = code where id = p_trip;
  return code;
end $$;

-- ---------------------------------------------------------------------
-- 4. PERMISSÕES
-- Desde 2026 o Supabase não publica tabela nova sozinho: sem estes "grant"
-- o app recebe erro 42501. Visitante sem login (anon) não recebe nada.
-- As colunas listadas são as únicas que dá para gravar.
-- ---------------------------------------------------------------------
revoke all on public.profiles, public.trips, public.trip_members, public.itinerary_items from public, anon, authenticated;

grant usage on schema public to authenticated;
grant select on public.profiles, public.trips, public.trip_members, public.itinerary_items to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant update (name, kind, destination, start_date, end_date) on public.trips to authenticated;
grant delete on public.trips, public.trip_members, public.itinerary_items to authenticated;
grant insert (trip_id, title, category, item_date, item_time, city, address, lat, lng, estimated_cost, is_shared, url, notes)
  on public.itinerary_items to authenticated;
grant update (title, category, item_date, item_time, city, address, lat, lng, estimated_cost, is_shared, url, notes)
  on public.itinerary_items to authenticated;

revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid), private.is_owner(uuid), private.shares_trip_with(uuid) to authenticated;

revoke all on function public.create_trip(text, text, text, date, date), public.join_trip(text), public.renew_invite(uuid) from public, anon;
grant execute on function public.create_trip(text, text, text, date, date), public.join_trip(text), public.renew_invite(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY: quem enxerga e mexe em cada linha
-- ---------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.trips           enable row level security;
alter table public.trip_members    enable row level security;
alter table public.itinerary_items enable row level security;

-- Perfis: o meu e o de quem viaja comigo.
drop policy if exists "ver perfis do grupo" on public.profiles;
create policy "ver perfis do grupo" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_trip_with(id));
drop policy if exists "mudar o meu nome" on public.profiles;
create policy "mudar o meu nome" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Viagens: participantes veem; só quem criou edita e apaga.
drop policy if exists "participantes veem a viagem" on public.trips;
create policy "participantes veem a viagem" on public.trips for select to authenticated
  using (private.is_member(id));
drop policy if exists "dono edita a viagem" on public.trips;
create policy "dono edita a viagem" on public.trips for update to authenticated
  using (private.is_owner(id)) with check (private.is_owner(id));
drop policy if exists "dono apaga a viagem" on public.trips;
create policy "dono apaga a viagem" on public.trips for delete to authenticated
  using (private.is_owner(id));

-- Participantes: todos se veem; cada um pode sair e o dono pode tirar alguém.
drop policy if exists "participantes se veem" on public.trip_members;
create policy "participantes se veem" on public.trip_members for select to authenticated
  using (private.is_member(trip_id));
drop policy if exists "sair ou tirar alguem" on public.trip_members;
create policy "sair ou tirar alguem" on public.trip_members for delete to authenticated
  using (role <> 'dono' and (user_id = (select auth.uid()) or private.is_owner(trip_id)));

-- Roteiro: qualquer participante vê, adiciona, edita e apaga.
drop policy if exists "participantes veem o roteiro" on public.itinerary_items;
create policy "participantes veem o roteiro" on public.itinerary_items for select to authenticated
  using (private.is_member(trip_id));
drop policy if exists "participantes adicionam no roteiro" on public.itinerary_items;
create policy "participantes adicionam no roteiro" on public.itinerary_items for insert to authenticated
  with check (private.is_member(trip_id) and created_by = (select auth.uid()));
drop policy if exists "participantes editam o roteiro" on public.itinerary_items;
create policy "participantes editam o roteiro" on public.itinerary_items for update to authenticated
  using (private.is_member(trip_id)) with check (private.is_member(trip_id));
drop policy if exists "participantes apagam do roteiro" on public.itinerary_items;
create policy "participantes apagam do roteiro" on public.itinerary_items for delete to authenticated
  using (private.is_member(trip_id));

-- Avisa a API que as tabelas mudaram.
notify pgrst, 'reload schema';
