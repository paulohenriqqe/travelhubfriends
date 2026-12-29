-- =====================================================================
-- TravelHub Friends: banco de dados completo (tabelas, permissões e segurança)
-- Onde colar: painel do Supabase > SQL Editor > New query > Run
-- Pode rodar de novo sem perder dados: serve para criar e para atualizar.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABELAS
-- ---------------------------------------------------------------------

-- Um perfil por conta: o nome que os amigos veem (nunca o e-mail), a foto (o app reduz antes de mandar) e a cidade.
-- Conta privada (o padrão): ninguém vê nada além dos momentos de que participa.
-- Conta aberta: quem está ligado a mim vê também a cidade e um resumo dos momentos que criei, menos os em sigilo.
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  avatar       text not null default '' check (avatar = '' or (char_length(avatar) <= 60000 and avatar ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')),
  city         text not null default '' check (char_length(city) <= 80),
  is_private   boolean not null default true,
  created_at   timestamptz not null default now()
);

-- De quem eu escondo o meu perfil, mesmo com a conta aberta.
create table if not exists public.profile_hidden (
  owner_id uuid not null references public.profiles (id) on delete cascade,
  user_id  uuid not null references public.profiles (id) on delete cascade,
  primary key (owner_id, user_id)
);

-- Um momento. O cadastro completo (cidades, conexões, tags, artistas...) fica em "journey",
-- no mesmo formato do TravelHub. As outras colunas são as que o banco precisa entender.
create table if not exists public.trips (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(btrim(name)) between 1 and 160),
  start_date   date,
  end_date     date,
  journey      jsonb not null default '{}',
  version      integer not null default 1,
  last_request text not null default '',
  invite_code  text not null unique,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint trips_dates check (end_date is null or (start_date is not null and end_date >= start_date))
);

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
  category       text not null,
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
-- Quando termina: a saída do hotel ou a chegada do voo. Sem end_date, termina no mesmo dia.
alter table public.itinerary_items add column if not exists end_date date;
alter table public.itinerary_items add column if not exists end_time time;
alter table public.itinerary_items drop constraint if exists items_end;
alter table public.itinerary_items add constraint items_end check ((end_date is null or (item_date is not null and end_date > item_date)) and (end_time is null or item_date is not null));
-- A moeda do valor, e se já está reservado ou é só uma ideia.
alter table public.itinerary_items add column if not exists currency text not null default 'BRL';
alter table public.itinerary_items drop constraint if exists items_currency;
alter table public.itinerary_items add constraint items_currency check (currency ~ '^[A-Z]{3}$');
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'itinerary_items' and column_name = 'booked') then
    alter table public.itinerary_items add column booked boolean not null default false;
    -- O que já estava escrito antes desta opção contava como resolvido.
    update public.itinerary_items set booked = true where category in ('voo', 'transporte', 'hospedagem');
  end if;
end $$;
-- Quem pagou: '' (ninguém ainda), 'cada' (cada um pagou a sua parte) ou a pessoa, pelo id do nome (people) ou da conta.
-- Entre quem divide: {id: peso}. Vazio é todo mundo daquela parte da viagem, por igual; "share_how" diz se os pesos são partes ou valores. A cotação (reais por unidade) fica parada no dia do pagamento, para a conta não mudar depois.
alter table public.itinerary_items add column if not exists paid_by text not null default '';
alter table public.itinerary_items add column if not exists paid_to text not null default '';
alter table public.itinerary_items add column if not exists paid_rate numeric(20, 10);
alter table public.itinerary_items add column if not exists shares jsonb not null default '{}';
alter table public.itinerary_items add column if not exists share_how text not null default '';
alter table public.itinerary_items drop constraint if exists items_paid;
alter table public.itinerary_items add constraint items_paid check (
  paid_by ~ '^(cada|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})?$' and paid_to ~ '^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})?$'
  and (paid_rate is null or paid_rate > 0) and share_how in ('', 'partes', 'valores') and length(shares::text) <= 4000 and shares::text ~ '^\{("[0-9a-f-]{36}": [0-9]+([.][0-9]+)?(, )?)*\}$'
  -- Um acerto é dinheiro que uma pessoa passou para outra: não é custo da viagem.
  and (category = 'acerto') = (paid_to <> '') and (category <> 'acerto' or paid_by not in ('', 'cada', paid_to) and estimated_cost > 0));
alter table public.itinerary_items drop constraint if exists itinerary_items_category_check;
alter table public.itinerary_items add constraint itinerary_items_category_check check (category in ('voo', 'transporte', 'hospedagem', 'passeio', 'restaurante', 'evento', 'custo', 'acerto'));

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

-- O convite de uma pessoa: um link só, que traz todos os momentos em que o nome dela está.
-- "skip" são os momentos que preferi deixar de fora.
create table if not exists public.person_invites (
  person_id  uuid primary key references public.people (id) on delete cascade,
  code       text not null unique,
  skip       uuid[] not null default '{}' check (cardinality(skip) <= 2000),
  created_at timestamptz not null default now()
);

-- Momentos que alguém preparou para outra pessoa guardar na conta dela. Só viram momentos quando ela aceita.
create table if not exists public.prepared (
  id         uuid not null,
  person_id  uuid not null references public.people (id) on delete cascade,
  journey    jsonb not null check (jsonb_typeof(journey) = 'object' and octet_length(journey::text) <= 300000),
  created_at timestamptz not null default now(),
  primary key (person_id, id)
);

-- Quem eu autorizei a colocar momentos direto na minha conta. Só eu ligo e desligo.
create table if not exists public.helpers (
  owner_id  uuid not null references public.profiles (id) on delete cascade,
  helper_id uuid not null references public.profiles (id) on delete cascade,
  primary key (owner_id, helper_id),
  check (owner_id <> helper_id)
);
create index if not exists helpers_helper on public.helpers (helper_id);

-- Onde a pessoa morou em cada época, a de hoje primeiro: é de onde as viagens dela partem. Só ela lê.
create table if not exists public.homes (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  places     jsonb not null check (jsonb_typeof(places) = 'array' and octet_length(places::text) <= 8000),
  updated_at timestamptz not null default now()
);

-- Momentos para os quais alguém com conta foi chamado e ainda não respondeu. Só entra em trip_members quem aceita.
-- Quem recusa fica marcado, para não ser chamado de novo sem alguém pedir.
create table if not exists public.pending (
  trip_id    uuid not null references public.trips (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  from_id    uuid references public.profiles (id) on delete set null,
  person_id  uuid references public.people (id) on delete set null, -- o nome novo que passa a ser esta conta ao aceitar
  created_at timestamptz not null default now(),
  refused_at timestamptz,
  primary key (trip_id, user_id)
);
create index if not exists pending_user on public.pending (user_id);

-- Avisos: o que as outras pessoas fizeram nos momentos de que participo. Só o banco escreve aqui.
create table if not exists public.notices (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null constraint notices_kind_check check (kind in ('entrou', 'saiu', 'mostrou', 'roteiro', 'mudou', 'preparou', 'guardou', 'colocou', 'convidou', 'aceitou')),
  trip_id    uuid references public.trips (id) on delete cascade,
  actor_id   uuid references public.profiles (id) on delete set null,
  actor_name text not null default '',
  amount     integer not null default 1,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
alter table public.notices drop constraint if exists notices_kind_check;
alter table public.notices add constraint notices_kind_check check (kind in ('entrou', 'saiu', 'mostrou', 'roteiro', 'mudou', 'preparou', 'guardou', 'colocou', 'convidou', 'aceitou'));
create index if not exists notices_user on public.notices (user_id, created_at desc);

create index if not exists trip_members_user on public.trip_members (user_id);
create index if not exists items_trip_date   on public.itinerary_items (trip_id, item_date, item_time);
create index if not exists items_created_by  on public.itinerary_items (created_by);
create index if not exists trips_created_by  on public.trips (created_by);
create index if not exists notices_trip      on public.notices (trip_id);
create index if not exists notices_actor     on public.notices (actor_id);
create index if not exists pending_from      on public.pending (from_id);
create index if not exists pending_person    on public.pending (person_id);
create index if not exists hidden_user       on public.profile_hidden (user_id);

-- ---------------------------------------------------------------------
-- 2. FUNÇÕES INTERNAS
-- Ficam no schema "private", que a API não publica. São "security definer"
-- para consultar trip_members sem a regra da tabela chamar a si mesma.
-- ---------------------------------------------------------------------
create schema if not exists private;

-- Os momentos de que participo. As regras de leitura usam esta lista uma vez só por consulta, e não uma vez por linha.
create or replace function private.my_trips()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select trip_id from public.trip_members where user_id = (select auth.uid());
$$;

create or replace function private.is_owner(p_trip uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_members m
                 where m.trip_id = p_trip and m.user_id = (select auth.uid()) and m.role = 'dono');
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

-- Uma lista do cadastro, ou vazia quando o campo não é uma lista.
create or replace function private.list(p_value jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_value) = 'array' then p_value else '[]' end;
$$;

-- Troca nomes de uma lista por outro (ou tira, sem p_to), sem repetir. p_from vem em minúsculas.
create or replace function private.relabel(p_list jsonb, p_from text[], p_to text)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(name order by place), '[]') from (
    select name, min(place) as place from (
      select case when lower(btrim(value)) = any (p_from) or lower(btrim(value)) = lower(p_to) then p_to else value end as name, ordinality as place
      from jsonb_array_elements_text(private.list(p_list)) with ordinality) swapped
    where name is not null group by name) names;
$$;

-- O mesmo, no momento inteiro: na lista dele (pessoas, tags ou artistas) e na de cada parada.
create or replace function private.relabel_moment(p_journey jsonb, p_field text, p_from text[], p_to text)
returns jsonb language sql immutable set search_path = '' as $$
  select p_journey
    || case when p_journey ? p_field then jsonb_build_object(p_field, private.relabel(p_journey -> p_field, p_from, p_to)) else '{}' end
    || case when jsonb_typeof(p_journey -> 'locations') = 'array' then jsonb_build_object('locations', coalesce(
         (select jsonb_agg(case when jsonb_typeof(stop -> p_field) = 'array' then stop || jsonb_build_object(p_field, private.relabel(stop -> p_field, p_from, p_to)) else stop end order by place)
          from jsonb_array_elements(p_journey -> 'locations') with ordinality as l(stop, place)), '[]')) else '{}' end;
$$;

-- A lista com mais um nome, se ele ainda não está nela.
create or replace function private.with_name(p_list jsonb, p_name text)
returns jsonb language sql immutable set search_path = '' as $$
  select private.list(p_list) || case when exists (select 1 from jsonb_array_elements_text(private.list(p_list)) name where lower(btrim(name)) = lower(p_name)) then '[]' else to_jsonb(array[p_name]) end;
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

-- O nome digitado no cadastro ou o do Google.
create or replace function private.first_name(p_meta jsonb)
returns text language sql immutable set search_path = '' as $$
  select coalesce((select name from (values (1, p_meta ->> 'display_name'), (2, p_meta ->> 'full_name'), (3, p_meta ->> 'name')) as options(place, raw),
                   lateral (select nullif(btrim(left(btrim(raw), 60)), '') as name) clean
                   where name is not null order by place limit 1), 'Viajante');
$$;

-- Os momentos que o convite de uma pessoa traz: os meus em que ela está, menos os cancelados e os que deixei de fora.
create or replace function private.invite_trips(p_person uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select t.id from public.people p
    join public.trip_people tp on tp.person_id = p.id
    join public.trips t on t.id = tp.trip_id
    join public.trip_members m on m.trip_id = t.id and m.user_id = p.owner_id and m.role = 'dono'
  where p.id = p_person and (t.journey ->> 'status') is distinct from 'cancelada'
    and not exists (select 1 from public.person_invites i where i.person_id = p.id and t.id = any (i.skip));
$$;

-- Chama uma conta para momentos: fica pendente até ela responder. Devolve quantos chamados são novos.
-- p_again chama de novo quem já recusou; p_quiet é o próprio dono da conta abrindo o convite que recebeu.
create or replace function private.ask(p_user uuid, p_trips uuid[], p_from uuid, p_again boolean default false, p_quiet boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  fresh uuid[];
begin
  if p_user = auth.uid() and not p_quiet then -- quem está salvando não precisa aceitar o que ele mesmo escreveu
    insert into public.trip_members (trip_id, user_id) select id, p_user from unnest(p_trips) id on conflict do nothing;
    return 0;
  end if;
  if p_again then delete from public.pending where user_id = p_user and trip_id = any (p_trips) and refused_at is not null; end if;
  with added as (
    insert into public.pending (trip_id, user_id, from_id)
      select id, p_user, p_from from unnest(p_trips) id
      where not exists (select 1 from public.trip_members m where m.trip_id = id and m.user_id = p_user)
      on conflict do nothing returning trip_id)
  select coalesce(array_agg(trip_id), '{}') into fresh from added;
  if not p_quiet then perform private.notify(p_user, 'convidou', case when cardinality(fresh) = 1 then fresh[1] end, cardinality(fresh)); end if;
  return cardinality(fresh);
end $$;

-- Quem aceita um convite passa a ter quem convidou entre os seus nomes, já ligado: ao marcar, ele é chamado para o momento.
create or replace function private.know(p_owner uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  label text := (select btrim(regexp_replace(display_name, '[,;\s]+', ' ', 'g')) from public.profiles where id = p_user);
begin
  if p_owner = p_user or coalesce(label, '') = '' or exists (select 1 from public.people where owner_id = p_owner and user_id = p_user) then return; end if;
  insert into public.people (owner_id, name, user_id) values (p_owner, label, p_user)
    on conflict (owner_id, lower(name)) do update set user_id = p_user where people.user_id is null;
end $$;

-- O código que veio no link, sem traços nem espaços.
create or replace function private.clean_code(p_code text)
returns text language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- Conta nova ganha um perfil sozinha.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name) values (new.id, private.first_name(new.raw_user_meta_data)) on conflict (id) do nothing;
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

-- Quem sai de um momento por conta própria avisa quem criou.
create or replace function private.notify_exit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.user_id = auth.uid() then
    perform private.notify((select created_by from public.trips where id = old.trip_id), 'saiu', old.trip_id);
  end if;
  return old;
end $$;

drop trigger if exists members_forget_invites on public.trip_members;
drop trigger if exists members_exit on public.trip_members;
create trigger members_exit after delete on public.trip_members
  for each row execute function private.notify_exit();

-- Item novo no roteiro: avisa todo mundo do momento, menos quem adicionou.
create or replace function private.notify_item()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.itinerary_items where trip_id = new.trip_id) > 1000 then raise exception 'too_many'; end if;
  perform private.notify(user_id, 'roteiro', new.trip_id) from public.trip_members where trip_id = new.trip_id;
  return new;
end $$;

drop trigger if exists items_notify on public.itinerary_items;
create trigger items_notify after insert on public.itinerary_items
  for each row execute function private.notify_item();

-- Contas criadas antes deste script também ganham perfil.
insert into public.profiles (id, display_name)
select id, private.first_name(raw_user_meta_data) from auth.users
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 3. AÇÕES QUE O APP CHAMA
-- Salvar e entrar passam por aqui: ninguém se coloca num momento sem convite.
-- ---------------------------------------------------------------------
-- Cria ou atualiza um momento e devolve a nova versão.
-- p_expected é a versão que a pessoa estava editando: se alguém salvou antes, não sobrescreve.
-- "me" é o dono da conta: quem salva pelo app ou, nos preparados, quem autorizou a ajuda.
-- Todo participante edita. Só quem criou cancela, põe em sigilo ou tira da retrospectiva, e os nomes são sempre os da lista dele.
create or replace function private.save_as(me uuid, p_id uuid, p_journey jsonb, p_expected integer, p_request text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  saved public.trips;
  boss uuid;
  closing boolean;
  opening boolean := false;
  names text[];
  fresh uuid[];
  gone uuid[];
  guest record;
begin
  if me is null then raise exception 'login_required'; end if;
  if jsonb_typeof(p_journey) is distinct from 'object' or octet_length(p_journey::text) > 300000 then raise exception 'too_big'; end if;

  select * into saved from public.trips where id = p_id for update;
  if not found then
    if p_expected <> 0 then raise exception 'not_allowed'; end if;
    -- O cadastro é aberto na internet: o limite protege o plano grátis de quem quisesse encher o banco.
    if (select count(*) from public.trips where created_by = me) >= 3000 then raise exception 'too_many'; end if;
    insert into public.trips (id, name, start_date, end_date, journey, invite_code, created_by, last_request)
    values (p_id, btrim(p_journey ->> 'name'), nullif(p_journey ->> 'startDate', '')::date, nullif(p_journey ->> 'endDate', '')::date,
            p_journey, private.new_invite_code(), me, p_request)
    returning * into saved;
    insert into public.trip_members (trip_id, user_id, role) values (p_id, me, 'dono');
    boss := me;
  else
    if not exists (select 1 from public.trip_members where trip_id = p_id and user_id = me) then raise exception 'not_allowed'; end if;
    boss := coalesce((select user_id from public.trip_members where trip_id = p_id and role = 'dono'), me);
    if saved.last_request = p_request then return saved.version; end if; -- a mesma gravação chegou duas vezes
    if saved.version <> p_expected then raise exception 'stale_version'; end if;
    if boss <> me then
      if (p_journey ->> 'status') = 'cancelada' and (saved.journey ->> 'status') is distinct from 'cancelada' then raise exception 'not_allowed'; end if;
      p_journey := (p_journey - 'secret' - 'unlisted')
        || coalesce((select jsonb_object_agg(key, value) from jsonb_each(saved.journey) where key in ('secret', 'unlisted')), '{}');
    end if;
    -- Só o que muda o plano dos outros vira aviso: nome, datas, situação ou cidades.
    if (saved.journey ->> 'name', saved.journey ->> 'startDate', saved.journey ->> 'endDate', saved.journey ->> 'status', jsonb_path_query_array(saved.journey, '$.locations[*].city'))
       is distinct from (p_journey ->> 'name', p_journey ->> 'startDate', p_journey ->> 'endDate', p_journey ->> 'status', jsonb_path_query_array(p_journey, '$.locations[*].city')) then
      perform private.notify(user_id, 'mudou', p_id) from public.trip_members where trip_id = p_id;
    end if;
    -- Entrou em sigilo: o link geral para de funcionar.
    closing := (p_journey ->> 'secret') = 'true' and (saved.journey ->> 'secret') is distinct from 'true';
    opening := (saved.journey ->> 'secret') = 'true';
    update public.trips set name = btrim(p_journey ->> 'name'), start_date = nullif(p_journey ->> 'startDate', '')::date,
      end_date = nullif(p_journey ->> 'endDate', '')::date, journey = p_journey, version = saved.version + 1, last_request = p_request,
      invite_code = case when closing then private.new_invite_code() else invite_code end
    where id = p_id returning * into saved;
  end if;

  -- Os acompanhantes do momento e de cada parada viram nomes fixos.
  select coalesce(array_agg(distinct name), '{}') into names from (
    select btrim(one) as name
    from (select p_journey as part union all select stop from jsonb_array_elements(private.list(p_journey -> 'locations')) as stop) parts,
         jsonb_array_elements_text(private.list(parts.part -> 'travelers')) as t(name),
         regexp_split_to_table(t.name, '[,;\n]+') as one -- "Ana,Bia" são duas pessoas
  ) found where char_length(name) between 1 and 80;
  if cardinality(names) > 200 then raise exception 'too_big'; end if;

  insert into public.people (owner_id, name) select distinct on (lower(n)) boss, n from unnest(names) n on conflict do nothing;
  with removed as (
    delete from public.trip_people tp using public.people p
      where tp.trip_id = p_id and p.id = tp.person_id and lower(p.name) not in (select lower(n) from unnest(names) n) returning p.user_id)
  select coalesce(array_agg(user_id), '{}') into gone from removed where user_id is not null;
  delete from public.pending where trip_id = p_id and user_id = any (gone);
  with added as (
    insert into public.trip_people (trip_id, person_id)
      select p_id, p.id from public.people p where p.owner_id = boss and lower(p.name) in (select lower(n) from unnest(names) n)
      on conflict do nothing returning person_id)
  select coalesce(array_agg(person_id), '{}') into fresh from added;
  -- Quem já tem conta é chamado para o momento em que acabou de ser marcado, ou que saiu do sigilo. Quem saiu não é chamado de novo ao salvar.
  if (p_journey ->> 'secret') is distinct from 'true' and (p_journey ->> 'status') is distinct from 'cancelada' then
    perform private.ask(p.user_id, array[p_id], me) from public.trip_people tp join public.people p on p.id = tp.person_id
      where tp.trip_id = p_id and p.user_id is not null and p.user_id <> boss and (opening or p.id = any (fresh));
    -- O nome que um participante pôs pode ser alguém que só ele conhece com conta.
    if boss <> me then
      for guest in select mine.user_id, p.id from public.people p join public.people mine on mine.owner_id = me and lower(mine.name) = lower(p.name)
                   where p.id = any (fresh) and p.user_id is null and mine.user_id is not null and mine.user_id <> boss loop
        perform private.ask(guest.user_id, array[p_id], me);
        update public.pending set person_id = guest.id where trip_id = p_id and user_id = guest.user_id
          and not exists (select 1 from public.trip_people where person_id = guest.id and trip_id <> p_id);
      end loop;
    end if;
  end if;
  -- Nome sem conta que não está em mais nenhum momento sai da lista.
  delete from public.people p where p.owner_id = boss and p.user_id is null and not exists (select 1 from public.trip_people tp where tp.person_id = p.id)
    and not exists (select 1 from public.prepared r where r.person_id = p.id);
  return saved.version;
end $$;

create or replace function public.save_moment(p_id uuid, p_journey jsonb, p_expected integer, p_request text)
returns integer language sql security definer set search_path = '' as $$
  select private.save_as(auth.uid(), p_id, p_journey, p_expected, p_request);
$$;

-- O link de uma pessoa, sempre o mesmo. p_skip troca os momentos que ficam de fora; p_renew faz o link antigo parar de valer.
create or replace function public.person_link(p_person uuid, p_skip uuid[] default null, p_renew boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.people where id = p_person and owner_id = auth.uid() and user_id is null for update;
  if not found then raise exception 'not_allowed'; end if;
  insert into public.person_invites (person_id, code) values (p_person, private.new_invite_code()) on conflict do nothing;
  update public.person_invites set skip = coalesce(p_skip, skip), code = case when p_renew then private.new_invite_code() else code end where person_id = p_person;
  return (select jsonb_build_object('code', code, 'skip', skip) from public.person_invites where person_id = p_person);
end $$;

-- Autoriza (ou deixa de autorizar) alguém ligado a mim a colocar momentos direto na minha conta.
create or replace function public.allow_helper(p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not p_on then delete from public.helpers where owner_id = auth.uid() and helper_id = p_user; return; end if;
  if auth.uid() is null or not private.linked(auth.uid(), p_user) then raise exception 'not_allowed'; end if;
  insert into public.helpers (owner_id, helper_id) values (auth.uid(), p_user) on conflict do nothing;
end $$;

-- Prepara momentos para uma pessoa da minha lista. O mesmo id de novo corrige o que ainda não foi guardado.
-- Com a autorização dela, entram direto; o mesmo id corrige o que coloquei, se ela não mexeu depois. Devolve quantos ficaram certos.
create or replace function public.prepare_moments(p_person uuid, p_moments jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  friend uuid;
  one jsonb;
  total integer := 0;
  direct boolean;
  old public.trips;
  fresh uuid;
begin
  select user_id into friend from public.people where id = p_person and owner_id = auth.uid() for update;
  if not found then raise exception 'not_allowed'; end if;
  if jsonb_typeof(p_moments) is distinct from 'array' or jsonb_array_length(p_moments) not between 1 and 200 then raise exception 'too_big'; end if;
  direct := friend is not null and exists (select 1 from public.helpers where owner_id = friend and helper_id = auth.uid());
  for one in select value from jsonb_array_elements(p_moments) loop
    if char_length(btrim(coalesce(one ->> 'name', ''))) not between 1 and 200 or nullif(one ->> 'endDate', '')::date < nullif(one ->> 'startDate', '')::date then raise exception 'bad_moment'; end if;
    if direct then
      select * into old from public.trips where created_by = friend and journey ->> 'fed' = one ->> 'id' limit 1;
      if found and old.version > 1 and old.last_request not like 'preparado-%' then continue; end if;
      fresh := coalesce(old.id, gen_random_uuid());
      perform private.save_as(friend, fresh, one || jsonb_build_object('id', fresh, 'fed', one ->> 'id'), coalesce(old.version, 0), 'preparado-' || gen_random_uuid());
      delete from public.prepared where person_id = p_person and id = (one ->> 'id')::uuid;
      total := total + 1;
      continue;
    end if;
    insert into public.prepared (id, person_id, journey) values ((one ->> 'id')::uuid, p_person, one)
      on conflict (person_id, id) do update set journey = excluded.journey;
    total := total + 1;
  end loop;
  if (select count(*) from public.prepared where person_id = p_person) > 500 then raise exception 'too_big'; end if;
  perform private.notify(friend, case when direct then 'colocou' else 'preparou' end, null, total);
  return total;
end $$;

-- O que preparei e ainda não foi guardado, e o que prepararam para mim.
create or replace function public.prepared_moments()
returns table (id uuid, person_id uuid, from_id uuid, journey jsonb) language sql stable security definer set search_path = '' as $$
  select r.id, r.person_id, p.owner_id, r.journey from public.prepared r join public.people p on p.id = r.person_id
  where auth.uid() in (p.owner_id, p.user_id) order by r.created_at, r.id;
$$;

-- Tira da lista: quem preparou desiste, ou quem recebeu não quer.
create or replace function public.drop_prepared(p_ids uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  total integer;
begin
  delete from public.prepared r using public.people p where p.id = r.person_id and r.id = any (p_ids) and auth.uid() in (p.owner_id, p.user_id);
  get diagnostics total = row_count;
  return total;
end $$;

-- Guarda na minha conta o que prepararam para mim. Sou eu quem cria cada momento: quem preparou não passa a ver nem a mexer.
create or replace function public.keep_prepared(p_ids uuid[] default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  one record;
  fresh uuid;
  kept integer := 0;
begin
  if me is null then raise exception 'login_required'; end if;
  for one in select r.id, r.person_id, r.journey, p.owner_id from public.prepared r join public.people p on p.id = r.person_id
             where p.user_id = me and (p_ids is null or r.id = any (p_ids)) order by r.created_at, r.id for update of r loop
    begin
      fresh := gen_random_uuid();
      perform public.save_moment(fresh, one.journey || jsonb_build_object('id', fresh, 'fed', one.id), 0, 'preparado-' || one.id);
      delete from public.prepared where person_id = one.person_id and id = one.id;
      perform private.notify(one.owner_id, 'guardou', null);
      kept := kept + 1;
    exception when others then null; -- um momento com defeito fica na lista e não atrapalha os outros
    end;
  end loop;
  return kept;
end $$;

-- O que o convite traz, para mostrar antes do cadastro. É a única função aberta a quem não tem conta, e só responde a quem tem o link.
create or replace function public.peek_invite(p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  clean text := private.clean_code(p_code);
  person public.people;
  owner uuid;
  shown uuid[];
  listed boolean := true; -- sigilo entra na conta, mas o nome só aparece para quem já entrou
begin
  select p.* into person from public.people p join public.person_invites i on i.person_id = p.id where i.code = clean;
  if found then
    listed := false;
    select array_agg(id) into shown from private.invite_trips(person.id) id;
  else
    select array[id] into shown from public.trips where invite_code = clean;
    if not found then return null; end if;
  end if;
  if person.user_id is not null and person.user_id is distinct from auth.uid() then return jsonb_build_object('used', true); end if;
  owner := coalesce(person.owner_id, (select created_by from public.trips where id = shown[1]));
  return jsonb_build_object('name', coalesce(person.name, ''), 'total', coalesce(cardinality(shown), 0),
    'prepared', case when exists (select 1 from public.person_invites i where i.code = clean) then (select count(*) from public.prepared where person_id = person.id) else 0 end,
    'from', (select display_name from public.profiles where id = owner), 'avatar', (select avatar from public.profiles where id = owner),
    'since', (select min(start_date) from public.trips where id = any (shown)),
    'moments', (select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'startDate', coalesce(t.start_date::text, ''), 'endDate', coalesce(t.end_date::text, ''), 'cities',
        (select coalesce(jsonb_agg(stop ->> 'city' order by place), '[]') from jsonb_array_elements(private.list(t.journey -> 'locations')) with ordinality as l(stop, place) where place <= 3))
        order by t.start_date desc nulls first), '[]')
      from (select * from public.trips where id = any (shown) and (listed or (journey ->> 'secret') is distinct from 'true') order by start_date desc nulls first limit 3) t));
end $$;

-- Usa qualquer convite. O de uma pessoa liga a conta ao nome dela e deixa todos os momentos pendentes, para ela escolher; o geral entra no momento.
create or replace function public.accept_invite(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  person public.people;
  only_one uuid;
begin
  if me is null then raise exception 'login_required'; end if;
  select p.* into person from public.people p join public.person_invites i on i.person_id = p.id where i.code = private.clean_code(p_code) for update of p;
  if not found then
    select id into only_one from public.trips where invite_code = private.clean_code(p_code);
    if not found then raise exception 'invite_not_found'; end if;
    delete from public.pending where trip_id = only_one and user_id = me;
    insert into public.trip_members (trip_id, user_id) values (only_one, me) on conflict do nothing;
    if found then perform private.notify((select created_by from public.trips where id = only_one), 'entrou', only_one); end if;
    return jsonb_build_object('trip', only_one);
  end if;
  if person.owner_id = me then raise exception 'own_invite'; end if;
  if person.user_id is not null and person.user_id <> me then raise exception 'invite_used'; end if;
  -- Quem já usou e abre o link de novo não ganha o que foi tirado depois.
  if person.user_id is null then
    if not exists (select 1 from public.people where owner_id = person.owner_id and user_id = me) then update public.people set user_id = me where id = person.id; end if;
    perform private.ask(me, (select coalesce(array_agg(id), '{}') from private.invite_trips(person.id) id), person.owner_id, p_quiet => true);
    perform private.know(me, person.owner_id);
    perform private.notify(person.owner_id, 'entrou', null);
  end if;
  return jsonb_build_object('owner', person.owner_id, 'from', (select display_name from public.profiles where id = person.owner_id));
end $$;

-- Os momentos que esperam a minha resposta: o bastante para reconhecer cada um.
create or replace function public.pending_moments()
returns table (id uuid, from_id uuid, from_name text, journey jsonb) language sql stable security definer set search_path = '' as $$
  select t.id, r.from_id, coalesce(f.display_name, ''), jsonb_build_object('id', t.id, 'name', t.name, 'startDate', coalesce(t.start_date::text, ''), 'endDate', coalesce(t.end_date::text, ''),
      'status', t.journey ->> 'status', 'secret', (t.journey ->> 'secret') = 'true', 'tags', private.list(t.journey -> 'tags'), 'artists', private.list(t.journey -> 'artists'), 'travelers', private.list(t.journey -> 'travelers'),
      'locations', (select coalesce(jsonb_agg(jsonb_build_object('city', stop ->> 'city', 'region', stop ->> 'region', 'country', stop ->> 'country') order by place), '[]')
                    from jsonb_array_elements(private.list(t.journey -> 'locations')) with ordinality as l(stop, place)))
  from public.pending r join public.trips t on t.id = r.trip_id left join public.profiles f on f.id = r.from_id
  where r.user_id = auth.uid() and r.refused_at is null and (t.journey ->> 'status') is distinct from 'cancelada'
  order by t.start_date desc nulls first, t.id;
$$;

-- Responde: entra nos primeiros e recusa os segundos. Devolve em quantos entrou.
create or replace function public.answer_pending(p_yes uuid[], p_no uuid[] default '{}')
returns integer language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  one record;
  total integer := 0;
begin
  if me is null then raise exception 'login_required'; end if;
  update public.pending set refused_at = now() where user_id = me and trip_id = any (p_no);
  update public.people p set user_id = me from public.pending r
    where r.user_id = me and r.trip_id = any (p_yes) and p.id = r.person_id and p.user_id is null
      and not exists (select 1 from public.people o where o.owner_id = p.owner_id and o.user_id = me);
  for one in with taken as (delete from public.pending where user_id = me and trip_id = any (p_yes) returning trip_id, from_id)
             select from_id, array_agg(trip_id) as trips from taken group by from_id loop
    insert into public.trip_members (trip_id, user_id) select id, me from unnest(one.trips) id on conflict do nothing;
    total := total + cardinality(one.trips);
    if cardinality(one.trips) = 1 then perform private.notify(one.from_id, 'entrou', one.trips[1]); else perform private.notify(one.from_id, 'aceitou', null, cardinality(one.trips)); end if;
    -- Quem criou também fica sabendo, quando foi outra pessoa que chamou.
    perform private.notify(created_by, 'entrou', id) from public.trips where id = any (one.trips) and created_by is distinct from one.from_id;
  end loop;
  return total;
end $$;

-- O código geral de um momento, só para quem criou.
create or replace function public.trip_code(p_trip uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_trip) then raise exception 'not_allowed'; end if;
  return (select invite_code from public.trips where id = p_trip);
end $$;

-- Chama uma pessoa já conectada para um momento (p_trip) ou para todos em que o nome dela está. Um por um, chama de novo quem recusou.
create or replace function public.share_with_person(p_person uuid, p_trip uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  friend uuid;
  shown uuid[];
begin
  select user_id into friend from public.people where id = p_person and owner_id = auth.uid();
  if friend is null then raise exception 'not_allowed'; end if;
  select coalesce(array_agg(tp.trip_id), '{}') into shown from public.trip_people tp join public.trips t on t.id = tp.trip_id
    where tp.person_id = p_person and private.is_owner(tp.trip_id) and (tp.trip_id = p_trip or p_trip is null and (t.journey ->> 'status') is distinct from 'cancelada');
  return private.ask(friend, shown, auth.uid(), p_again => p_trip is not null);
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

  update public.trips t set version = t.version + 1, journey = private.relabel_moment(t.journey, 'travelers', array[lower(person.name)], clean)
    where private.is_owner(t.id) and t.id in (select trip_id from public.trip_people where person_id in (p_person, other.id));

  if other.id is null then
    update public.people set name = clean where id = p_person;
    return p_person;
  end if;
  insert into public.trip_people (trip_id, person_id) select trip_id, other.id from public.trip_people where person_id = p_person on conflict do nothing;
  -- O link já mandado para um dos dois nomes continua valendo.
  update public.person_invites set person_id = other.id where person_id = p_person and not exists (select 1 from public.person_invites where person_id = other.id);
  update public.prepared r set person_id = other.id where person_id = p_person and not exists (select 1 from public.prepared o where o.person_id = other.id and o.id = r.id);
  -- O que uma pagou para a outra deixa de existir: agora são uma pessoa só. O resto das contas segue no nome que fica.
  delete from public.itinerary_items where category = 'acerto' and (paid_by, paid_to) in ((p_person::text, other.id::text), (other.id::text, p_person::text));
  update public.itinerary_items set paid_by = case paid_by when p_person::text then other.id::text else paid_by end, paid_to = case paid_to when p_person::text then other.id::text else paid_to end,
    shares = case when shares ? p_person::text then shares - p_person::text || jsonb_build_object(other.id::text, case share_how when '' then 1 else (shares ->> p_person::text)::numeric + coalesce((shares ->> other.id::text)::numeric, 0) end) else shares end
    where p_person::text in (paid_by, paid_to) or shares ? p_person::text;
  delete from public.people where id = p_person;
  update public.people set name = clean, user_id = coalesce(other.user_id, person.user_id) where id = other.id;
  return other.id;
end $$;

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

  with changed as (select t.id, private.relabel_moment(t.journey, p_field, old, clean) as journey from public.trips t where private.is_owner(t.id))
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
  where p.id in (select auth.uid() union select user_id from public.trip_members where trip_id in (select private.my_trips())
                 union select user_id from public.people where owner_id = auth.uid() union select owner_id from public.people where user_id = auth.uid()
                 union select user_id from public.pending where trip_id in (select private.my_trips()) union select from_id from public.pending where user_id = auth.uid());
$$;

-- O resumo dos momentos que a pessoa criou: nome, datas e cidades. Nunca quem foi, roteiro, custos ou anotações.
-- Para mim mesmo, responde o que os outros veriam com a conta aberta.
create or replace function public.profile_moments(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (p_user = auth.uid() or private.sees_profile(p_user)) then return null; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'startDate', coalesce(t.start_date::text, ''), 'endDate', coalesce(t.end_date::text, ''), 'status', t.journey ->> 'status',
      'locations', (select coalesce(jsonb_agg(jsonb_build_object('city', stop ->> 'city', 'region', stop ->> 'region', 'country', stop ->> 'country') order by place), '[]')
                    from jsonb_array_elements(private.list(t.journey -> 'locations')) with ordinality as l(stop, place)))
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

-- Guarda onde morei. "since" é ano-mês ou só o ano, do mais novo para o mais antigo; o mais antigo não tem. A cidade de hoje vai para o perfil.
create or replace function public.save_homes(p_places jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  one jsonb;
  before text := '9999';
  place integer := 0;
  total integer;
begin
  if me is null then raise exception 'login_required'; end if;
  if jsonb_typeof(p_places) is distinct from 'array' or jsonb_array_length(p_places) not between 1 and 20 then raise exception 'bad_home'; end if;
  total := jsonb_array_length(p_places);
  for one in select value from jsonb_array_elements(p_places) loop
    place := place + 1;
    if char_length(btrim(coalesce(one ->> 'city', ''))) not between 1 and 60 or char_length(coalesce(one ->> 'region', '')) > 60 or char_length(coalesce(one ->> 'country', '')) not between 1 and 60
      or jsonb_typeof(one -> 'lat') is distinct from 'number' or jsonb_typeof(one -> 'lng') is distinct from 'number'
      or (one ->> 'lat')::numeric not between -90 and 90 or (one ->> 'lng')::numeric not between -180 and 180 then raise exception 'bad_home'; end if;
    if place = total then
      if coalesce(one ->> 'since', '') <> '' then raise exception 'bad_home'; end if;
    elsif coalesce(one ->> 'since', '') !~ '^[12][0-9]{3}(-(0[1-9]|1[0-2]))?$' or one ->> 'since' >= before then raise exception 'bad_home';
    end if;
    before := one ->> 'since';
  end loop;
  insert into public.homes (user_id, places) values (me, p_places) on conflict (user_id) do update set places = excluded.places, updated_at = now();
  one := p_places -> 0;
  update public.profiles set city = left((one ->> 'city') || ', ' || case when one ->> 'country' = 'Brasil' and coalesce(one ->> 'region', '') <> '' then one ->> 'region' else one ->> 'country' end, 80) where id = me;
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
  delete from public.pending r where r.user_id = friend and private.is_owner(r.trip_id);
  update public.people set user_id = null where id = p_person or (owner_id = friend and user_id = auth.uid());
  delete from public.helpers where (owner_id, helper_id) in ((friend, auth.uid()), (auth.uid(), friend));
  delete from public.person_invites where person_id = p_person; -- o link antigo não traz a pessoa de volta
end $$;

-- Apaga a minha conta e tudo o que é só meu. O momento em que há amigos fica com quem entrou primeiro, com o meu nome sem conta
-- e sem a minha ida e volta, que diz de onde eu saí.
create or replace function public.delete_account()
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  mine text;
  label text;
  heir uuid;
  their text;
  one record;
begin
  if me is null then raise exception 'login_required'; end if;
  select btrim(regexp_replace(display_name, '[,;\s]+', ' ', 'g')) into mine from public.profiles where id = me;
  for one in select t.id, t.journey from public.trips t join public.trip_members m on m.trip_id = t.id and m.user_id = me and m.role = 'dono' order by t.id for update of t loop
    select user_id into heir from public.trip_members where trip_id = one.id and user_id <> me order by joined_at, user_id limit 1;
    if not found then delete from public.trips where id = one.id; continue; end if;
    label := coalesce((select name from public.people where owner_id = heir and user_id = me), mine);
    their := (select name from public.people where owner_id = me and user_id = heir);
    -- Na lista, o meu nome entra no lugar do de quem fica com o momento: quem cria não aparece nela.
    one.journey := private.relabel_moment(one.journey - 'ways' - 'fed', 'travelers', array[lower(coalesce(their, label))], label);
    one.journey := one.journey || jsonb_build_object('travelers', private.with_name(one.journey -> 'travelers', label), 'locations', coalesce(
      (select jsonb_agg(case when jsonb_typeof(stop -> 'travelers') = 'array' then stop || jsonb_build_object('travelers', private.with_name(stop -> 'travelers', label)) else stop end order by place)
       from jsonb_array_elements(private.list(one.journey -> 'locations')) with ordinality as l(stop, place)), '[]'));
    -- Os outros nomes passam para a lista de quem fica, já ligados às mesmas contas.
    insert into public.people (owner_id, name) select heir, n from (select p.name as n from public.trip_people tp join public.people p on p.id = tp.person_id where tp.trip_id = one.id and p.user_id is distinct from heir union select label) names
      on conflict do nothing;
    update public.people p set user_id = old.user_id from public.trip_people tp join public.people old on old.id = tp.person_id
      where tp.trip_id = one.id and p.owner_id = heir and p.user_id is null and lower(p.name) = lower(old.name) and old.user_id is not null and old.user_id <> heir
        and exists (select 1 from public.trip_members m where m.trip_id = one.id and m.user_id = old.user_id)
        and not exists (select 1 from public.people twin where twin.owner_id = heir and twin.user_id = old.user_id);
    insert into public.trip_people (trip_id, person_id)
      select one.id, p.id from public.people p where p.owner_id = heir and lower(p.name) in (select lower(btrim(value)) from jsonb_array_elements_text(private.list(one.journey -> 'travelers')))
      on conflict do nothing;
    update public.trips set journey = one.journey, created_by = heir, version = version + 1, last_request = '' where id = one.id;
    update public.trip_members set role = 'dono' where trip_id = one.id and user_id = heir;
  end loop;
  delete from public.trip_members where user_id = me; -- antes da conta, para o aviso de saída ainda levar o meu nome
  delete from auth.users where id = me;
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
-- o app recebe erro 42501. Visitante sem login (anon) só pode ver a prévia do convite que recebeu.
-- As colunas listadas são as únicas que dá para gravar.
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from public, anon, authenticated;

grant usage on schema public to authenticated;
-- O código do convite fica de fora: participante não chama gente para o momento dos outros.
grant select (id, name, start_date, end_date, journey, version, created_by, created_at) on public.trips to authenticated;
-- Cidade e privacidade só saem pela função company(), que confere quem pergunta.
grant select (id, display_name, avatar, created_at) on public.profiles to authenticated;
grant select on public.trip_members, public.itinerary_items, public.people, public.trip_people, public.notices, public.helpers, public.pending, public.homes to authenticated;
grant update (display_name, avatar, city, is_private) on public.profiles to authenticated;
grant delete on public.trips, public.trip_members, public.itinerary_items, public.pending to authenticated;
grant insert (trip_id, title, category, item_date, item_time, end_date, end_time, city, address, lat, lng, estimated_cost, currency, booked, is_shared, paid_by, paid_to, paid_rate, shares, share_how, url, notes)
  on public.itinerary_items to authenticated;
grant update (title, category, item_date, item_time, end_date, end_time, city, address, lat, lng, estimated_cost, currency, booked, is_shared, paid_by, paid_to, paid_rate, shares, share_how, url, notes)
  on public.itinerary_items to authenticated;

revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.my_trips(), private.is_owner(uuid) to authenticated;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function public.save_moment(uuid, jsonb, integer, text), public.delete_account(),
  public.share_with_person(uuid, uuid), public.unlink_person(uuid), public.renew_invite(uuid), public.trip_code(uuid),
  public.rename_person(uuid, text), public.read_notices(), public.company(), public.profile_moments(uuid), public.hide_profile(uuid, boolean),
  public.change_label(text, text[], text), public.person_link(uuid, uuid[], boolean), public.accept_invite(text),
  public.prepare_moments(uuid, jsonb), public.prepared_moments(), public.drop_prepared(uuid[]), public.keep_prepared(uuid[]), public.allow_helper(uuid, boolean),
  public.pending_moments(), public.answer_pending(uuid[], uuid[]), public.save_homes(jsonb) to authenticated;
grant usage on schema public to anon;
grant execute on function public.peek_invite(text) to anon, authenticated;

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
alter table public.person_invites  enable row level security; -- idem
alter table public.prepared        enable row level security; -- idem
alter table public.helpers         enable row level security;
alter table public.pending         enable row level security;
alter table public.homes           enable row level security;

-- Perfis: o meu e o de quem viaja comigo.
drop policy if exists "ver perfis do grupo" on public.profiles;
create policy "ver perfis do grupo" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or id in (select user_id from public.trip_members)); -- só enxerga os participantes dos meus momentos
drop policy if exists "mudar o meu nome" on public.profiles;
create policy "mudar o meu nome" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Momentos: participantes veem (e editam, por save_moment); só quem criou apaga.
drop policy if exists "participantes veem a viagem" on public.trips;
create policy "participantes veem a viagem" on public.trips for select to authenticated
  using (id in (select private.my_trips()));
drop policy if exists "dono apaga a viagem" on public.trips;
create policy "dono apaga a viagem" on public.trips for delete to authenticated
  using (private.is_owner(id));

-- Participantes: todos se veem; cada um pode sair e o dono pode tirar alguém.
drop policy if exists "participantes se veem" on public.trip_members;
create policy "participantes se veem" on public.trip_members for select to authenticated
  using (trip_id in (select private.my_trips()));
drop policy if exists "sair ou tirar alguem" on public.trip_members;
create policy "sair ou tirar alguem" on public.trip_members for delete to authenticated
  using (role <> 'dono' and (user_id = (select auth.uid()) or private.is_owner(trip_id)));

-- Nomes fixos: quem cadastrou e quem participa do momento.
drop policy if exists "ver nomes dos meus momentos" on public.people;
create policy "ver nomes dos meus momentos" on public.people for select to authenticated
  using (owner_id = (select auth.uid()) or id in (select person_id from public.trip_people)); -- idem
drop policy if exists "participantes veem os nomes" on public.trip_people;
create policy "participantes veem os nomes" on public.trip_people for select to authenticated
  using (trip_id in (select private.my_trips()));

-- Autorizações: quem deu e quem recebeu.
drop policy if exists "ver as minhas autorizacoes" on public.helpers;
create policy "ver as minhas autorizacoes" on public.helpers for select to authenticated
  using ((select auth.uid()) in (owner_id, helper_id));

-- Onde morei: só eu.
drop policy if exists "ver onde morei" on public.homes;
create policy "ver onde morei" on public.homes for select to authenticated
  using (user_id = (select auth.uid()));

-- Pendentes: quem foi chamado e quem já está no momento veem; quem criou ou chamou desiste do chamado.
drop policy if exists "ver pendentes" on public.pending;
create policy "ver pendentes" on public.pending for select to authenticated
  using (user_id = (select auth.uid()) or trip_id in (select private.my_trips()));
drop policy if exists "desistir do chamado" on public.pending;
create policy "desistir do chamado" on public.pending for delete to authenticated
  using (from_id = (select auth.uid()) or private.is_owner(trip_id));

-- Avisos: cada um vê os seus.
drop policy if exists "ver os meus avisos" on public.notices;
create policy "ver os meus avisos" on public.notices for select to authenticated
  using (user_id = (select auth.uid()));

-- Roteiro: qualquer participante vê, adiciona, edita e apaga.
drop policy if exists "participantes veem o roteiro" on public.itinerary_items;
create policy "participantes veem o roteiro" on public.itinerary_items for select to authenticated
  using (trip_id in (select private.my_trips()));
drop policy if exists "participantes adicionam no roteiro" on public.itinerary_items;
create policy "participantes adicionam no roteiro" on public.itinerary_items for insert to authenticated
  with check (trip_id in (select private.my_trips()) and created_by = (select auth.uid()));
drop policy if exists "participantes editam o roteiro" on public.itinerary_items;
create policy "participantes editam o roteiro" on public.itinerary_items for update to authenticated
  using (trip_id in (select private.my_trips())) with check (trip_id in (select private.my_trips()));
drop policy if exists "participantes apagam do roteiro" on public.itinerary_items;
create policy "participantes apagam do roteiro" on public.itinerary_items for delete to authenticated
  using (trip_id in (select private.my_trips()));

-- Sobras de versões anteriores.
drop function if exists private.is_member(uuid), private.shares_trip_with(uuid), private.sees_person(uuid), private.swap_name(jsonb, text, text),
  private.forget_invites(), public.invite_person(uuid, uuid), public.join_trip(text);
drop table if exists public.invites;

-- Quem já estava ligado antes de private.know existir.
do $$ begin perform private.know(user_id, owner_id) from public.people where user_id is not null; end $$;

-- Avisa a API que as tabelas mudaram.
notify pgrst, 'reload schema';
