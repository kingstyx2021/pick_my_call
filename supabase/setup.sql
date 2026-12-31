-- Pick My Call: everything the database needs.
--
-- Paste this whole file into the SQL Editor in Supabase and press Run.
-- It's safe to run again after a change, and safe in a project that another
-- app is already using.

-- 1. The tables --------------------------------------------------------------

-- A line is a person: their number, their name and their umbrella.
create table if not exists public.lines (
  id uuid primary key references auth.users (id) on delete cascade,
  number text not null unique check (number ~ '^[2-9][0-9]{7}$'),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  umbrella smallint not null default 0 check (umbrella between 0 and 7),
  -- Clearing the log hides older calls from this person and nobody else.
  log_from timestamptz not null default '-infinity',
  created_at timestamptz not null default now()
);

create table if not exists public.contacts (
  owner uuid not null references public.lines (id) on delete cascade,
  line uuid not null references public.lines (id) on delete cascade,
  -- What the owner calls them. Empty means their own name.
  nickname text check (char_length(btrim(nickname)) between 1 and 40),
  is_blocked boolean not null default false,
  is_saved boolean not null default true,
  primary key (owner, line),
  check (owner <> line)
);

create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  caller uuid not null references public.lines (id) on delete cascade,
  callee uuid not null references public.lines (id) on delete cascade,
  kind text not null check (kind in ('voice', 'video', 'flash')),
  status text not null check (status in ('ringing', 'live', 'ended', 'missed', 'declined', 'busy', 'flash')),
  -- The callee has blocked the caller. The caller hears it ring and isn't told.
  is_hidden boolean not null default false,
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  -- Both phones report in during a call, so a dead battery doesn't leave the
  -- line engaged for ever.
  beat_at timestamptz
);

create index if not exists calls_caller on public.calls (caller, started_at desc);
create index if not exists calls_callee on public.calls (callee, started_at desc);

-- 2. The tables are closed ---------------------------------------------------
-- Nobody reads or writes them directly, not even their own rows. The app goes
-- through the functions below, and each one checks who's asking.

alter table public.lines enable row level security;
alter table public.contacts enable row level security;
alter table public.calls enable row level security;
revoke all on public.lines, public.contacts, public.calls from anon, authenticated;

-- 3. Helpers the app can't call ----------------------------------------------

create or replace function public.pmc_me()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.lines where id = auth.uid()) then
    raise exception 'no_line';
  end if;
  return auth.uid();
end;
$$;

-- Closes calls that nobody closed, and forgets calls older than 30 days.
create or replace function public.pmc_settle(who uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.calls set status = 'missed', ended_at = started_at + interval '35 seconds'
  where status = 'ringing' and started_at < now() - interval '35 seconds' and who in (caller, callee);

  update public.calls set status = 'ended', ended_at = beat_at
  where status = 'live' and beat_at < now() - interval '60 seconds' and who in (caller, callee);

  delete from public.calls
  where started_at < now() - interval '30 days' and who in (caller, callee);
$$;

-- Tells both phones to look again. It carries no details, so there's nothing in
-- it to leak. A failure here must never stop the call itself.
create or replace function public.pmc_ring()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return null;
  end if;
  begin
    perform realtime.send('{}'::jsonb, 'calls', 'line:' || new.caller, true);
    if not new.is_hidden then
      perform realtime.send('{}'::jsonb, 'calls', 'line:' || new.callee, true);
    end if;
  exception when others then
    raise warning 'Pick My Call could not ring: %', sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists pmc_ring on public.calls;
create trigger pmc_ring
  after insert or update on public.calls
  for each row execute function public.pmc_ring();

-- 4. What the app can call ---------------------------------------------------

-- Opens a line, or changes the name and umbrella on one that's already open.
create or replace function public.open_line(my_name text, my_umbrella integer)
returns table (number text, name text, umbrella smallint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
  candidate text;
begin
  if me is null then
    raise exception 'signed_out';
  end if;
  update public.lines l set name = btrim(my_name), umbrella = my_umbrella where l.id = me;
  while not exists (select 1 from public.lines l where l.id = me) loop
    candidate := (20000000 + floor(random() * 80000000))::bigint::text;
    insert into public.lines (id, number, name, umbrella)
    values (me, candidate, btrim(my_name), my_umbrella)
    on conflict on constraint lines_number_key do nothing;
  end loop;
  return query select l.number, l.name, l.umbrella from public.lines l where l.id = me;
end;
$$;

create or replace function public.my_line()
returns table (number text, name text, umbrella smallint)
language sql
stable
security definer
set search_path = ''
as $$
  select l.number, l.name, l.umbrella from public.lines l where l.id = auth.uid();
$$;

-- Looks up one exact number. There's no way to search or list.
create or replace function public.find_line(wanted text)
returns table (number text, name text, umbrella smallint, is_me boolean, is_saved boolean, is_blocked boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select l.number, coalesce(c.nickname, l.name), l.umbrella, l.id = auth.uid(),
         coalesce(c.is_saved, false), coalesce(c.is_blocked, false)
  from public.lines l
  left join public.contacts c on c.owner = auth.uid() and c.line = l.id
  where l.number = wanted and auth.uid() is not null;
$$;

create or replace function public.my_contacts()
returns table (number text, name text, umbrella smallint, is_blocked boolean, is_saved boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select l.number, coalesce(c.nickname, l.name), l.umbrella, c.is_blocked, c.is_saved
  from public.contacts c
  join public.lines l on l.id = c.line
  where c.owner = auth.uid() and (c.is_saved or c.is_blocked)
  order by lower(coalesce(c.nickname, l.name));
$$;

-- Saves, renames, blocks, unblocks or removes. Empty values stay as they were.
create or replace function public.set_contact(
  their_number text,
  new_nickname text default null,
  saved boolean default null,
  blocked boolean default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := public.pmc_me();
  them uuid;
begin
  select l.id into them from public.lines l where l.number = their_number;
  if them is null then
    raise exception 'no_such_number';
  end if;
  if them = me then
    raise exception 'own_number';
  end if;
  if (select count(*) from public.contacts c where c.owner = me) >= 500 then
    raise exception 'contacts_full';
  end if;
  insert into public.contacts as c (owner, line, nickname, is_saved, is_blocked)
  values (me, them, nullif(btrim(new_nickname), ''), coalesce(saved, false), coalesce(blocked, false))
  on conflict (owner, line) do update set
    nickname = case when new_nickname is null then c.nickname else nullif(btrim(new_nickname), '') end,
    is_saved = coalesce(saved, c.is_saved),
    is_blocked = coalesce(blocked, c.is_blocked);
  -- A block also cuts a call that's ringing or going on right now.
  if blocked then
    update public.calls set status = 'ended', ended_at = now()
    where status in ('ringing', 'live') and me in (caller, callee) and them in (caller, callee);
  end if;
end;
$$;

-- Starts a call and returns its id. A flash is one ring that can't be picked:
-- "I called, call me back".
create or replace function public.start_call(their_number text, call_kind text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := public.pmc_me();
  them uuid;
  waiting uuid;
  blocked boolean;
  new_status text := 'ringing';
  new_id uuid;
begin
  select l.id into them from public.lines l where l.number = their_number;
  if them is null then
    raise exception 'no_such_number';
  end if;
  if them = me then
    raise exception 'own_number';
  end if;

  -- One at a time for these two people, so calling each other at the same
  -- moment can't create two calls. The order stops them locking each other out.
  perform 1 from public.lines l where l.id in (me, them) order by l.id for update;
  perform public.pmc_settle(me);
  perform public.pmc_settle(them);

  if exists (select 1 from public.calls c where c.status in ('ringing', 'live') and me = c.caller)
     or exists (select 1 from public.calls c where c.status = 'live' and me = c.callee) then
    raise exception 'already_calling';
  end if;
  if (select count(*) from public.calls c where c.caller = me and c.started_at > now() - interval '10 minutes') >= 20
     or (select count(*) from public.calls c
         where c.caller = me and c.callee = them and c.started_at > now() - interval '10 minutes') >= 6 then
    raise exception 'too_many_calls';
  end if;

  select coalesce(bool_or(c.is_blocked), false) into blocked
  from public.contacts c where c.owner = them and c.line = me;

  if call_kind = 'flash' then
    new_status := 'flash';
  else
    -- They're already ringing me, so this picks their call.
    select c.id into waiting from public.calls c
    where c.caller = them and c.callee = me and c.status = 'ringing' and not c.is_hidden;
    if waiting is not null then
      update public.calls set status = 'live', answered_at = now(), beat_at = now() where id = waiting;
      return waiting;
    end if;
    if not blocked and exists (
      select 1 from public.calls c
      where c.status in ('ringing', 'live') and not c.is_hidden and them in (c.caller, c.callee)
    ) then
      new_status := 'busy';
    end if;
  end if;

  insert into public.calls (caller, callee, kind, status, is_hidden, ended_at)
  values (me, them, call_kind, new_status, blocked, case when new_status <> 'ringing' then now() end)
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.answer_call(call_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := public.pmc_me();
begin
  perform public.pmc_settle(me);
  if exists (select 1 from public.calls c where c.status = 'live' and me in (c.caller, c.callee)) then
    raise exception 'already_calling';
  end if;
  update public.calls set status = 'live', answered_at = now(), beat_at = now()
  where id = call_id and callee = me and status = 'ringing' and not is_hidden;
  if not found then
    raise exception 'call_over';
  end if;
end;
$$;

-- Ends a live call, stops one that's ringing out, or refuses one that's ringing
-- in. Ending a call that's already over does nothing.
create or replace function public.end_call(call_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.calls set
    status = case
      when status = 'live' then 'ended'
      when callee = auth.uid() then 'declined'
      else 'missed'
    end,
    ended_at = now()
  where id = call_id and auth.uid() in (caller, callee) and status in ('ringing', 'live')
    and not (is_hidden and callee = auth.uid());
$$;

-- Each phone calls this every 20 seconds during a call. False means it's over.
create or replace function public.keep_call(call_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.calls set beat_at = now()
  where id = call_id and auth.uid() in (caller, callee) and status = 'live';
  return found;
end;
$$;

create or replace function public.my_calls()
returns table (
  id uuid,
  kind text,
  status text,
  is_outgoing boolean,
  number text,
  name text,
  umbrella smallint,
  is_saved boolean,
  started_at timestamptz,
  answered_at timestamptz,
  ended_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
begin
  perform public.pmc_settle(me);
  return query
    select c.id, c.kind,
           -- A caller only learns that nobody picked, not that they were refused.
           case when c.caller = me and c.status = 'declined' then 'missed' else c.status end,
           c.caller = me, l.number, coalesce(k.nickname, l.name), l.umbrella, coalesce(k.is_saved, false),
           c.started_at, c.answered_at, c.ended_at
    from public.calls c
    join public.lines l on l.id = case when c.caller = me then c.callee else c.caller end
    left join public.contacts k on k.owner = me and k.line = l.id
    where (c.caller = me or (c.callee = me and not c.is_hidden))
      and (c.status in ('ringing', 'live')
           or c.started_at > (select mine.log_from from public.lines mine where mine.id = me))
    order by c.started_at desc
    limit 100;
end;
$$;

create or replace function public.clear_my_calls()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.lines set log_from = now() where id = auth.uid();
$$;

-- Which side of a live call someone is on: 1 for the caller, 2 for the callee.
-- api/token.ts asks this before it hands out a key to the audio.
create or replace function public.call_seat(call_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when c.caller = auth.uid() then 1 else 2 end
  from public.calls c
  where c.id = call_id and c.status = 'live' and auth.uid() in (c.caller, c.callee);
$$;

-- Supabase used to open new functions to everyone. Start from nothing, then
-- open the ones the app needs, and only to people who are signed in.
revoke execute on function
  public.pmc_me(), public.pmc_settle(uuid), public.pmc_ring(),
  public.open_line(text, integer), public.my_line(), public.find_line(text), public.my_contacts(),
  public.set_contact(text, text, boolean, boolean), public.start_call(text, text), public.answer_call(uuid),
  public.end_call(uuid), public.keep_call(uuid), public.my_calls(), public.clear_my_calls(), public.call_seat(uuid)
  from public, anon, authenticated;
grant execute on function
  public.open_line(text, integer), public.my_line(), public.find_line(text), public.my_contacts(),
  public.set_contact(text, text, boolean, boolean), public.start_call(text, text), public.answer_call(uuid),
  public.end_call(uuid), public.keep_call(uuid), public.my_calls(), public.clear_my_calls(), public.call_seat(uuid)
  to authenticated;

-- 5. Live updates ------------------------------------------------------------
-- Each person can listen to their own line and nobody else's.

drop policy if exists "Pick My Call: hear your own line" on realtime.messages;
create policy "Pick My Call: hear your own line" on realtime.messages
  for select to authenticated
  using (extension = 'broadcast' and (select realtime.topic()) = 'line:' || (select auth.uid())::text);
