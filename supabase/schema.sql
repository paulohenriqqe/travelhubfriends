-- =====================================================================
-- TravelHub Friends: banco de dados completo (tabelas, permissões e segurança)
-- Onde colar: painel do Supabase > SQL Editor > New query > Run
-- Pode rodar de novo sem perder dados: serve para criar e para atualizar.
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

-- Foto pequena (o app reduz antes de mandar) e cidade, para a página de perfil.
alter table public.profiles add column if not exists avatar text not null default '';
alter table public.profiles add column if not exists city text not null default '';
alter table public.profiles drop constraint if exists profiles_avatar_check;
alter table public.profiles add constraint profiles_avatar_check check (avatar = '' or (char_length(avatar) <= 60000 and avatar ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'));
alter table public.profiles drop constraint if exists profiles_city_check;
alter table public.profiles add constraint profiles_city_check check (char_length(city) <= 80);

-- Conta privada (o padrão): ninguém vê nada além dos momentos de que participa.
-- Conta aberta: quem está ligado a mim vê também a cidade e um resumo dos momentos que criei, menos os em sigilo.
alter table public.profiles add column if not exists is_private boolean not null default true;

-- De quem eu escondo o meu perfil, mesmo com a conta aberta.
create table if not exists public.profile_hidden (
  owner_id uuid not null references public.profiles (id) on delete cascade,
  user_id  uuid not null references public.profiles (id) on delete cascade,
  primary key (owner_id, user_id)
);

-- Um momento. O cadastro completo (cidades, conexões, tags, artistas...) fica em "journey",
-- no mesmo formato do TravelHub. As outras colunas são as que o banco precisa entender.
create table if not exists public.trips (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  start_date  date,
  end_date    date,
  invite_code text not null unique,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint trips_dates check (end_date is null or (start_date is not null and end_date >= start_date))
);
alter table public.trips add column if not exists journey jsonb not null default '{}';
alter table public.trips add column if not exists version integer not null default 1;
alter table public.trips add column if not exists last_request text not null default '';
alter table public.trips drop constraint if exists trips_name_check;
alter table public.trips add constraint trips_name_check check (char_length(btrim(name)) between 1 and 160);

-- Quem tem conta e participa de cada momento. É esta tabela que decide quem vê o quê.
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

-- Os nomes fixos de cada pessoa que cadastra momentos ("Bia", "Léo").
-- Quando a Bia aceita um convite, user_id aponta para a conta dela e o nome fixo continua.
create table if not exists public.people (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 80),
  user_id    uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists people_name on public.people (owner_id, lower(name));
create unique index if not exists people_user on public.people (owner_id, user_id) where user_id is not null;
create index if not exists people_user_id on public.people (user_id);

-- Em quais momentos cada nome fixo está. O banco preenche sozinho ao salvar o momento.
create table if not exists public.trip_people (
  trip_id   uuid not null references public.trips (id) on delete cascade,
  person_id uuid not null references public.people (id) on delete cascade,
  primary key (trip_id, person_id)
);
create index if not exists trip_people_person on public.trip_people (person_id);

-- Convite feito para um nome fixo, num momento.
create table if not exists public.invites (
  code       text primary key,
  trip_id    uuid not null,
  person_id  uuid not null,
  created_at timestamptz not null default now(),
  unique (trip_id, person_id),
  foreign key (trip_id, person_id) references public.trip_people (trip_id, person_id) on delete cascade
);

-- Avisos: o que as outras pessoas fizeram nos momentos de que participo. Só o banco escreve aqui.
create table if not exists public.notices (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('entrou', 'saiu', 'mostrou', 'roteiro', 'mudou')),
  trip_id    uuid references public.trips (id) on delete cascade,
  actor_id   uuid references public.profiles (id) on delete set null,
  actor_name text not null default '',
  amount     integer not null default 1,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index if not exists notices_user on public.notices (user_id, created_at desc);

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

-- Duas contas estão ligadas quando uma convidou a outra. Dois convidados do mesmo momento, não.
create or replace function private.linked(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.people where (owner_id = p_a and user_id = p_b) or (owner_id = p_b and user_id = p_a))
      or exists (select 1 from public.trip_members a join public.trip_members b on b.trip_id = a.trip_id
                 where a.user_id = p_a and b.user_id = p_b and 'dono' in (a.role, b.role));
$$;

-- Posso ver o perfil desta pessoa?
create or replace function private.sees_profile(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p_user and not is_private)
     and private.linked(p_user, (select auth.uid()))
     and not exists (select 1 from public.profile_hidden where owner_id = p_user and user_id = (select auth.uid()));
$$;

-- Vejo um nome fixo se fui eu que cadastrei ou se participo de um momento em que ele está.
create or replace function private.sees_person(p_person uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.people p where p.id = p_person and p.owner_id = (select auth.uid()))
      or exists (select 1 from public.trip_people tp
                 join public.trip_members m on m.trip_id = tp.trip_id
                 where tp.person_id = p_person and m.user_id = (select auth.uid()));
$$;

-- Escreve um aviso. O que a mesma pessoa repete antes de ser lido vira um aviso só ("adicionou 3 itens").
create or replace function private.notify(p_user uuid, p_kind text, p_trip uuid, p_amount integer default 1)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if p_user is null or me is null or p_user = me or p_amount < 1 then return; end if;
  update public.notices set amount = amount + p_amount, created_at = now()
    where user_id = p_user and kind = p_kind and actor_id = me and trip_id is not distinct from p_trip and read_at is null;
  if not found then
    insert into public.notices (user_id, kind, trip_id, actor_id, actor_name, amount)
      values (p_user, p_kind, p_trip, me, coalesce((select display_name from public.profiles where id = me), ''), p_amount);
  end if;
  delete from public.notices where user_id = p_user and created_at < now() - interval '90 days';
end $$;

-- Troca um nome por outro numa lista, sem repetir.
create or replace function private.swap_name(p_list jsonb, p_from text, p_to text)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(name order by place), '[]') from (
    select case when lower(btrim(value)) = lower(p_from) then p_to else value end as name, min(ordinality) as place
    from jsonb_array_elements_text(case when jsonb_typeof(p_list) = 'array' then p_list else '[]' end) with ordinality
    group by 1) names;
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

-- Quem é tirado de um momento não volta pelo convite antigo.
create or replace function private.forget_invites()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.invites i using public.people p
  where i.trip_id = old.trip_id and p.id = i.person_id and p.user_id = old.user_id;
  if old.user_id = auth.uid() then
    perform private.notify((select created_by from public.trips where id = old.trip_id), 'saiu', old.trip_id);
  end if;
  return old;
end $$;

drop trigger if exists members_forget_invites on public.trip_members;
create trigger members_forget_invites after delete on public.trip_members
  for each row execute function private.forget_invites();

-- Item novo no roteiro: avisa todo mundo do momento, menos quem adicionou.
create or replace function private.notify_item()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify(user_id, 'roteiro', new.trip_id) from public.trip_members where trip_id = new.trip_id;
  return new;
end $$;

drop trigger if exists items_notify on public.itinerary_items;
create trigger items_notify after insert on public.itinerary_items
  for each row execute function private.notify_item();

-- Contas criadas antes deste script também ganham perfil.
insert into public.profiles (id, display_name)
select u.id, coalesce(nullif(btrim(left(btrim(coalesce(u.raw_user_meta_data ->> 'display_name', u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name')), 60)), ''), 'Viajante')
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 3. AÇÕES QUE O APP CHAMA
-- Salvar e entrar passam por aqui: ninguém se coloca num momento sem convite.
-- ---------------------------------------------------------------------
drop function if exists public.create_trip(text, text, text, date, date);

-- Cria ou atualiza um momento e devolve a nova versão.
-- p_expected é a versão que a pessoa estava editando: se alguém salvou antes, não sobrescreve.
create or replace function public.save_moment(p_id uuid, p_journey jsonb, p_expected integer, p_request text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  saved public.trips;
  was jsonb;
  names text[];
begin
  if me is null then raise exception 'login_required'; end if;
  if jsonb_typeof(p_journey) is distinct from 'object' or octet_length(p_journey::text) > 300000 then raise exception 'too_big'; end if;

  select * into saved from public.trips where id = p_id for update;
  if not found then
    if p_expected <> 0 then raise exception 'not_allowed'; end if;
    insert into public.trips (id, name, start_date, end_date, journey, invite_code, created_by, last_request)
    values (p_id, btrim(p_journey ->> 'name'), nullif(p_journey ->> 'startDate', '')::date, nullif(p_journey ->> 'endDate', '')::date,
            p_journey, private.new_invite_code(), me, p_request)
    returning * into saved;
    insert into public.trip_members (trip_id, user_id, role) values (p_id, me, 'dono');
  else
    if not private.is_owner(p_id) then raise exception 'not_allowed'; end if;
    if saved.last_request = p_request then return saved.version; end if; -- a mesma gravação chegou duas vezes
    if saved.version <> p_expected then raise exception 'stale_version'; end if;
    was := saved.journey;
    -- Só o que muda o plano dos outros vira aviso: nome, datas, situação ou cidades.
    if (saved.journey ->> 'name', saved.journey ->> 'startDate', saved.journey ->> 'endDate', saved.journey ->> 'status', jsonb_path_query_array(saved.journey, '$.locations[*].city'))
       is distinct from (p_journey ->> 'name', p_journey ->> 'startDate', p_journey ->> 'endDate', p_journey ->> 'status', jsonb_path_query_array(p_journey, '$.locations[*].city')) then
      perform private.notify(user_id, 'mudou', p_id) from public.trip_members where trip_id = p_id;
    end if;
    update public.trips set name = btrim(p_journey ->> 'name'), start_date = nullif(p_journey ->> 'startDate', '')::date,
      end_date = nullif(p_journey ->> 'endDate', '')::date, journey = p_journey, version = saved.version + 1, last_request = p_request
    where id = p_id returning * into saved;
    -- Entrou em sigilo: os convites já mandados param de funcionar.
    if (p_journey ->> 'secret') = 'true' and (was ->> 'secret') is distinct from 'true' then
      delete from public.invites where trip_id = p_id;
      update public.trips set invite_code = private.new_invite_code() where id = p_id;
    end if;
  end if;

  -- Os acompanhantes do momento e de cada parada viram nomes fixos.
  select coalesce(array_agg(distinct name), '{}') into names from (
    select btrim(one) as name
    from (select p_journey as part union all
          select stop from jsonb_array_elements(case when jsonb_typeof(p_journey -> 'locations') = 'array' then p_journey -> 'locations' else '[]' end) as stop) parts,
         jsonb_array_elements_text(case when jsonb_typeof(parts.part -> 'travelers') = 'array' then parts.part -> 'travelers' else '[]' end) as t(name),
         regexp_split_to_table(t.name, '[,;\n]+') as one -- "Ana,Bia" são duas pessoas
  ) found where char_length(name) between 1 and 80;
  if cardinality(names) > 200 then raise exception 'too_big'; end if;

  insert into public.people (owner_id, name) select distinct on (lower(n)) me, n from unnest(names) n on conflict do nothing;
  delete from public.trip_people tp using public.people p
    where tp.trip_id = p_id and p.id = tp.person_id and lower(p.name) not in (select lower(n) from unnest(names) n);
  insert into public.trip_people (trip_id, person_id)
    select p_id, p.id from public.people p where p.owner_id = me and lower(p.name) in (select lower(n) from unnest(names) n)
    on conflict do nothing;
  -- Nome sem conta que não está em mais nenhum momento sai da lista.
  delete from public.people p where p.owner_id = me and p.user_id is null and not exists (select 1 from public.trip_people tp where tp.person_id = p.id);
  return saved.version;
end $$;

-- Convite para um nome fixo: quem abrir passa a ser aquela pessoa.
create or replace function public.invite_person(p_trip uuid, p_person uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  result text;
begin
  if not private.is_owner(p_trip) then raise exception 'not_allowed'; end if;
  if not exists (select 1 from public.trip_people tp join public.people p on p.id = tp.person_id
                 where tp.trip_id = p_trip and tp.person_id = p_person and p.owner_id = auth.uid() and p.user_id is null)
  then raise exception 'not_allowed'; end if;
  insert into public.invites (code, trip_id, person_id) values (private.new_invite_code(), p_trip, p_person)
  on conflict (trip_id, person_id) do nothing;
  select code into result from public.invites where trip_id = p_trip and person_id = p_person;
  return result;
end $$;

-- Entra com qualquer código: o de um nome fixo ou o geral do momento.
create or replace function public.join_trip(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  clean text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  found_id uuid;
  person public.people;
begin
  if me is null then raise exception 'login_required'; end if;
  select p.* into person from public.invites i join public.people p on p.id = i.person_id where i.code = clean for update of p;
  if found then
    select trip_id into found_id from public.invites where code = clean;
    if person.owner_id = me then raise exception 'own_invite'; end if;
    if person.user_id is not null and person.user_id <> me then raise exception 'invite_used'; end if;
    -- Se a conta já é outro nome da mesma lista, só entra no momento.
    if person.user_id is null and not exists (select 1 from public.people where owner_id = person.owner_id and user_id = me) then
      update public.people set user_id = me where id = person.id;
    end if;
  else
    select id into found_id from public.trips where invite_code = clean;
    if found_id is null then raise exception 'invite_not_found'; end if;
  end if;
  insert into public.trip_members (trip_id, user_id) values (found_id, me) on conflict do nothing;
  if found then perform private.notify((select created_by from public.trips where id = found_id), 'entrou', found_id); end if;
  return found_id;
end $$;

-- O código geral de um momento, só para quem criou.
create or replace function public.trip_code(p_trip uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_trip) then raise exception 'not_allowed'; end if;
  return (select invite_code from public.trips where id = p_trip);
end $$;

-- Mostra a uma pessoa já conectada um momento (p_trip) ou todos em que o nome dela está.
-- "Todos" nunca inclui os em sigilo: esses, só um por um.
create or replace function public.share_with_person(p_person uuid, p_trip uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  friend uuid;
  total integer;
  shown uuid[];
begin
  select user_id into friend from public.people where id = p_person and owner_id = auth.uid();
  if friend is null then raise exception 'not_allowed'; end if;
  with added as (
    insert into public.trip_members (trip_id, user_id)
      select tp.trip_id, friend from public.trip_people tp
      where tp.person_id = p_person and private.is_owner(tp.trip_id)
        and (tp.trip_id = p_trip or p_trip is null and not exists (select 1 from public.trips t where t.id = tp.trip_id and t.journey ->> 'secret' = 'true'))
    on conflict do nothing returning trip_id)
  select coalesce(array_agg(trip_id), '{}') into shown from added;
  total := cardinality(shown);
  perform private.notify(friend, 'mostrou', case when total = 1 then shown[1] end, total);
  return total;
end $$;

-- Corrige um nome em todos os meus momentos. Se o nome novo já existe, os dois viram uma pessoa só.
create or replace function public.rename_person(p_person uuid, p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  clean text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  person public.people;
  other public.people;
begin
  select * into person from public.people where id = p_person and owner_id = me for update;
  if not found then raise exception 'not_allowed'; end if;
  if char_length(clean) not between 1 and 80 or clean ~ '[,;]' then raise exception 'bad_name'; end if;
  select * into other from public.people where owner_id = me and lower(name) = lower(clean) and id <> p_person for update;
  if other.user_id is not null and person.user_id is not null then raise exception 'both_linked'; end if;

  update public.trips t set version = t.version + 1, journey = t.journey
      || jsonb_build_object('travelers', private.swap_name(private.swap_name(t.journey -> 'travelers', person.name, clean), clean, clean))
      || jsonb_build_object('locations', coalesce((select jsonb_agg(case when stop ? 'travelers' then stop || jsonb_build_object('travelers', private.swap_name(private.swap_name(stop -> 'travelers', person.name, clean), clean, clean)) else stop end order by place)
           from jsonb_array_elements(case when jsonb_typeof(t.journey -> 'locations') = 'array' then t.journey -> 'locations' else '[]' end) with ordinality as l(stop, place)), '[]'))
    where private.is_owner(t.id) and t.id in (select trip_id from public.trip_people where person_id in (p_person, other.id));

  if other.id is null then
    update public.people set name = clean where id = p_person;
    return p_person;
  end if;
  insert into public.trip_people (trip_id, person_id) select trip_id, other.id from public.trip_people where person_id = p_person on conflict do nothing;
  delete from public.people where id = p_person;
  update public.people set name = clean, user_id = coalesce(other.user_id, person.user_id) where id = other.id;
  return other.id;
end $$;

-- Troca nomes de uma lista por outro (ou tira, sem p_to), sem repetir.
create or replace function private.relabel(p_list jsonb, p_from text[], p_to text)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(name order by place), '[]') from (
    select name, min(place) as place from (
      select case when lower(btrim(value)) = any (p_from) or lower(btrim(value)) = lower(p_to) then p_to else value end as name, ordinality as place
      from jsonb_array_elements_text(case when jsonb_typeof(p_list) = 'array' then p_list else '[]' end) with ordinality) swapped
    where name is not null group by name) names;
$$;

-- Apaga uma tag (ou artista) de todos os meus momentos, ou troca por outra. p_from traz as grafias da mesma tag.
create or replace function public.change_label(p_field text, p_from text[], p_to text default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  clean text := nullif(btrim(regexp_replace(coalesce(p_to, ''), '\s+', ' ', 'g')), '');
  old text[];
  total integer;
begin
  if auth.uid() is null then raise exception 'login_required'; end if;
  if p_field is null or p_field not in ('tags', 'artists') then raise exception 'not_allowed'; end if;
  -- "Conexão" não é uma tag comum: marca a cidade em que só se passou.
  select array_agg(lower(btrim(name))) into old from unnest(p_from) name where lower(btrim(name)) not in ('', 'conexão', 'conexao');
  if old is null then raise exception 'bad_name'; end if;
  if clean is not null and (char_length(clean) > 80 or clean ~ ';' or p_field = 'tags' and (clean ~ ',' or lower(clean) in ('conexão', 'conexao'))) then raise exception 'bad_name'; end if;

  with changed as (
    select t.id, t.journey
        || case when t.journey ? p_field then jsonb_build_object(p_field, private.relabel(t.journey -> p_field, old, clean)) else '{}' end
        || case when jsonb_typeof(t.journey -> 'locations') = 'array' then jsonb_build_object('locations', coalesce(
             (select jsonb_agg(case when jsonb_typeof(stop -> p_field) = 'array' then stop || jsonb_build_object(p_field, private.relabel(stop -> p_field, old, clean)) else stop end order by place)
              from jsonb_array_elements(t.journey -> 'locations') with ordinality as l(stop, place)), '[]')) else '{}' end as journey
    from public.trips t where private.is_owner(t.id))
  update public.trips t set journey = c.journey, version = t.version + 1 from changed c where c.id = t.id and c.journey is distinct from t.journey;
  get diagnostics total = row_count;
  return total;
end $$;

-- As pessoas que conheço no app. Cidade só de quem deixa ver o perfil.
create or replace function public.company()
returns table (id uuid, display_name text, avatar text, city text, is_private boolean, is_open boolean, is_hidden boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, p.avatar, case when p.id = auth.uid() or v.seen then p.city else '' end,
         case when p.id = auth.uid() then p.is_private end, v.seen,
         exists (select 1 from public.profile_hidden h where h.owner_id = auth.uid() and h.user_id = p.id)
  from public.profiles p, lateral (select private.sees_profile(p.id) as seen) v
  where auth.uid() is not null and (p.id = auth.uid() or private.shares_trip_with(p.id) or private.linked(p.id, auth.uid()));
$$;

-- O resumo dos momentos que a pessoa criou: nome, datas e cidades. Nunca quem foi, roteiro, custos ou anotações.
-- Para mim mesmo, responde o que os outros veriam com a conta aberta.
create or replace function public.profile_moments(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (p_user = auth.uid() or private.sees_profile(p_user)) then return null; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'startDate', coalesce(t.start_date::text, ''), 'endDate', coalesce(t.end_date::text, ''), 'status', t.journey ->> 'status',
      'locations', (select coalesce(jsonb_agg(jsonb_build_object('city', stop ->> 'city', 'region', stop ->> 'region', 'country', stop ->> 'country') order by place), '[]')
                    from jsonb_array_elements(case when jsonb_typeof(t.journey -> 'locations') = 'array' then t.journey -> 'locations' else '[]' end) with ordinality as l(stop, place)))
      order by t.start_date desc nulls first), '[]')
    from public.trips t join public.trip_members m on m.trip_id = t.id and m.user_id = p_user and m.role = 'dono'
    where (t.journey ->> 'secret') is distinct from 'true' and (t.journey ->> 'status') is distinct from 'cancelada');
end $$;

-- Esconde (ou volta a mostrar) o meu perfil para uma pessoa.
create or replace function public.hide_profile(p_user uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_user = auth.uid() then raise exception 'not_allowed'; end if;
  if p_hidden then insert into public.profile_hidden (owner_id, user_id) values (auth.uid(), p_user) on conflict do nothing;
  else delete from public.profile_hidden where owner_id = auth.uid() and user_id = p_user; end if;
end $$;

-- Marca todos os meus avisos como lidos.
create or replace function public.read_notices()
returns void language sql security definer set search_path = '' as $$
  update public.notices set read_at = now() where user_id = (select auth.uid()) and read_at is null;
$$;

-- Desfaz a ligação: a conta sai dos meus momentos e fica só o nome fixo.
create or replace function public.unlink_person(p_person uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  friend uuid;
begin
  select user_id into friend from public.people where id = p_person and owner_id = auth.uid() for update;
  if friend is null then raise exception 'not_allowed'; end if;
  delete from public.trip_members m where m.user_id = friend and m.role <> 'dono' and private.is_owner(m.trip_id);
  update public.people set user_id = null where id = p_person;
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
revoke all on public.profiles, public.trips, public.trip_members, public.itinerary_items, public.people, public.trip_people, public.invites, public.notices, public.profile_hidden from public, anon, authenticated;

grant usage on schema public to authenticated;
-- O código do convite fica de fora: participante não chama gente para o momento dos outros.
grant select (id, name, start_date, end_date, journey, version, created_by, created_at) on public.trips to authenticated;
-- Cidade e privacidade só saem pela função company(), que confere quem pergunta.
grant select (id, display_name, avatar, created_at) on public.profiles to authenticated;
grant select on public.trip_members, public.itinerary_items, public.people, public.trip_people, public.notices to authenticated;
grant update (display_name, avatar, city, is_private) on public.profiles to authenticated;
grant delete on public.trips, public.trip_members, public.itinerary_items to authenticated;
grant insert (trip_id, title, category, item_date, item_time, city, address, lat, lng, estimated_cost, is_shared, url, notes)
  on public.itinerary_items to authenticated;
grant update (title, category, item_date, item_time, city, address, lat, lng, estimated_cost, is_shared, url, notes)
  on public.itinerary_items to authenticated;

revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid), private.is_owner(uuid), private.shares_trip_with(uuid), private.sees_person(uuid) to authenticated;

revoke all on function public.save_moment(uuid, jsonb, integer, text), public.invite_person(uuid, uuid), public.join_trip(text),
  public.share_with_person(uuid, uuid), public.unlink_person(uuid), public.renew_invite(uuid), public.trip_code(uuid),
  public.rename_person(uuid, text), public.read_notices(), public.company(), public.profile_moments(uuid), public.hide_profile(uuid, boolean),
  public.change_label(text, text[], text) from public, anon;
grant execute on function public.save_moment(uuid, jsonb, integer, text), public.invite_person(uuid, uuid), public.join_trip(text),
  public.share_with_person(uuid, uuid), public.unlink_person(uuid), public.renew_invite(uuid), public.trip_code(uuid),
  public.rename_person(uuid, text), public.read_notices(), public.company(), public.profile_moments(uuid), public.hide_profile(uuid, boolean),
  public.change_label(text, text[], text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY: quem enxerga e mexe em cada linha
-- ---------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.trips           enable row level security;
alter table public.trip_members    enable row level security;
alter table public.itinerary_items enable row level security;
alter table public.people          enable row level security;
alter table public.trip_people     enable row level security;
alter table public.notices         enable row level security;
alter table public.profile_hidden  enable row level security; -- sem regra: só as funções enxergam
alter table public.invites         enable row level security; -- sem regra de leitura: só as funções enxergam

-- Perfis: o meu e o de quem viaja comigo.
drop policy if exists "ver perfis do grupo" on public.profiles;
create policy "ver perfis do grupo" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_trip_with(id));
drop policy if exists "mudar o meu nome" on public.profiles;
create policy "mudar o meu nome" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Momentos: participantes veem; só quem criou edita e apaga.
drop policy if exists "participantes veem a viagem" on public.trips;
create policy "participantes veem a viagem" on public.trips for select to authenticated
  using (private.is_member(id));
drop policy if exists "dono edita a viagem" on public.trips; -- agora só por save_moment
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

-- Nomes fixos: quem cadastrou e quem participa do momento.
drop policy if exists "ver nomes dos meus momentos" on public.people;
create policy "ver nomes dos meus momentos" on public.people for select to authenticated
  using (private.sees_person(id));
drop policy if exists "participantes veem os nomes" on public.trip_people;
create policy "participantes veem os nomes" on public.trip_people for select to authenticated
  using (private.is_member(trip_id));

-- Avisos: cada um vê os seus.
drop policy if exists "ver os meus avisos" on public.notices;
create policy "ver os meus avisos" on public.notices for select to authenticated
  using (user_id = (select auth.uid()));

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
