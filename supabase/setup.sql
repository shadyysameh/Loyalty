-- =====================================================================
-- Dr. Shady Sameh: Loyalty card database (Supabase / Postgres)
-- Paste this whole file into Supabase -> SQL Editor -> New query -> Run.
-- Safe to run again: it only creates what is missing and replaces functions.
--
-- Security model:
--   * Tables have Row Level Security ON and NO policies, so nobody can read
--     or change them directly with the public key.
--   * Customers can only call register_customer() and get_card().
--   * Everything else requires a logged-in user listed in app_admins.
-- =====================================================================

create table if not exists public.customers (
  id               bigint generated always as identity primary key,
  token            text not null unique default replace(gen_random_uuid()::text, '-', ''),
  name             text not null check (char_length(name) between 2 and 80),
  phone            text not null unique check (phone ~ '^\+[0-9]{8,15}$'),
  status           text not null default 'pending' check (status in ('pending', 'active', 'rejected')),
  stamps           int  not null default 0 check (stamps >= 0),
  total_stamps     int  not null default 0,
  rewards_redeemed int  not null default 0,
  notes            text not null default '',
  created_at       timestamptz not null default now(),
  approved_at      timestamptz,
  last_visit_at    timestamptz
);

create table if not exists public.events (
  id          bigint generated always as identity primary key,
  customer_id bigint not null references public.customers(id) on delete cascade,
  type        text not null check (type in ('signup', 'approve', 'reject', 'stamp', 'unstamp', 'redeem')),
  created_at  timestamptz not null default now()
);
create index if not exists events_customer_idx on public.events (customer_id, created_at desc);
create index if not exists events_time_idx on public.events (created_at, type);

create table if not exists public.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.settings (
  id               int primary key default 1 check (id = 1),
  goal             int not null default 5 check (goal between 2 and 20),
  reward_name      text not null default 'Free GIT service',
  cooldown_hours   numeric not null default 12,
  time_zone        text not null default 'Africa/Cairo'
);
insert into public.settings (id) values (1) on conflict do nothing;

alter table public.customers  enable row level security;
alter table public.events     enable row level security;
alter table public.app_admins enable row level security;
alter table public.settings   enable row level security;
revoke all on public.customers, public.events, public.app_admins, public.settings from anon, authenticated;

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid());
$$;

create or replace function public._require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not_allowed' using hint = 'Log in as the clinic owner.';
  end if;
end $$;

create or replace function public._member_no(p_id bigint) returns text
language sql immutable as $$ select 'SS-' || lpad(p_id::text, 4, '0') $$;

-- Customer as JSON for the admin screens
create or replace function public._admin_view(c public.customers) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id,
    'memberNo', public._member_no(c.id),
    'token', c.token,
    'name', c.name,
    'phone', c.phone,
    'status', c.status,
    'notes', c.notes,
    'stamps', least(c.stamps, s.goal),
    'goal', s.goal,
    'totalStamps', c.total_stamps,
    'rewardsRedeemed', c.rewards_redeemed,
    'rewardReady', c.status = 'active' and c.stamps >= s.goal,
    'createdAt', c.created_at,
    'approvedAt', c.approved_at,
    'lastVisitAt', c.last_visit_at,
    'lastStampAt', (select max(e.created_at) from public.events e where e.customer_id = c.id and e.type = 'stamp')
  ) from public.settings s where s.id = 1;
$$;

-- ---------------------------------------------------------------------
-- Public (customers, no login)
-- ---------------------------------------------------------------------
create or replace function public.register_customer(p_name text, p_phone text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_name  text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  v_token text;
  v_id    bigint;
begin
  -- normalise phone: 01xxxxxxxxx (Egypt) -> +201xxxxxxxxx, 00.. -> +..
  if v_phone ~ '^01[0-9]{9}$' then v_phone := '+20' || substr(v_phone, 2);
  elsif v_phone ~ '^00' then v_phone := '+' || substr(v_phone, 3);
  elsif v_phone !~ '^\+' then v_phone := '+' || v_phone;
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then raise exception 'bad_name'; end if;
  if v_phone !~ '^\+[0-9]{8,15}$' then raise exception 'bad_phone'; end if;
  -- simple flood protection
  if (select count(*) from public.customers where created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'busy';
  end if;
  if exists (select 1 from public.customers where phone = v_phone) then raise exception 'exists'; end if;

  insert into public.customers (name, phone) values (v_name, v_phone) returning id, token into v_id, v_token;
  insert into public.events (customer_id, type) values (v_id, 'signup');
  return v_token;
end $$;

create or replace function public.get_card(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', c.name,
    'memberNo', public._member_no(c.id),
    'status', c.status,
    'stamps', least(c.stamps, s.goal),
    'goal', s.goal,
    'rewardName', s.reward_name,
    'rewardsRedeemed', c.rewards_redeemed
  )
  from public.customers c, public.settings s
  where c.token = p_token and s.id = 1;
$$;

-- ---------------------------------------------------------------------
-- Owner (admin) functions
-- ---------------------------------------------------------------------
create or replace function public.admin_customers(p_search text default '') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_q text := '%' || lower(btrim(coalesce(p_search, ''))) || '%';
begin
  perform public._require_admin();
  return coalesce((
    select jsonb_agg(public._admin_view(c) order by
      case c.status when 'pending' then 0 else 1 end, coalesce(c.last_visit_at, c.created_at) desc)
    from public.customers c
    where lower(c.name) like v_q or c.phone like v_q or lower(public._member_no(c.id)) like v_q
  ), '[]'::jsonb);
end $$;

create or replace function public.admin_customer(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  perform public._require_admin();
  select public._admin_view(c) || jsonb_build_object('events', coalesce((
      select jsonb_agg(jsonb_build_object('type', e.type, 'createdAt', e.created_at) order by e.created_at desc, e.id desc)
      from (select * from public.events where customer_id = c.id order by created_at desc, id desc limit 100) e
    ), '[]'::jsonb))
  into v from public.customers c where c.id = p_id;
  if v is null then raise exception 'not_found'; end if;
  return v;
end $$;

-- Finds a card by QR token, member number (SS-0042 / 42) or phone number
create or replace function public.admin_lookup(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_code text := btrim(coalesce(p_code, ''));
  v_digits text;
  c public.customers;
begin
  perform public._require_admin();
  -- a scanned card link: take the token after ?c=
  if v_code ~ '[?&]c=' then v_code := substring(v_code from '[?&]c=([A-Za-z0-9]+)'); end if;
  select * into c from public.customers where token = v_code;
  if not found and v_code ~* '^(ss-?)?0*[0-9]{1,6}$' then
    select * into c from public.customers where id = (regexp_replace(v_code, '\D', '', 'g'))::bigint;
  end if;
  if c.id is null then
    v_digits := regexp_replace(v_code, '[^0-9]', '', 'g');
    if v_digits ~ '^01[0-9]{9}$' then v_digits := '20' || substr(v_digits, 2);
    elsif v_digits ~ '^00' then v_digits := substr(v_digits, 3);
    end if;
    if char_length(v_digits) >= 8 then select * into c from public.customers where phone = '+' || v_digits; end if;
  end if;
  if c.id is null then raise exception 'not_found'; end if;
  return public._admin_view(c);
end $$;

create or replace function public.admin_approve(p_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare c public.customers;
begin
  perform public._require_admin();
  update public.customers set status = 'active', approved_at = coalesce(approved_at, now())
    where id = p_id returning * into c;
  if c.id is null then raise exception 'not_found'; end if;
  insert into public.events (customer_id, type) values (p_id, 'approve');
  return public._admin_view(c);
end $$;

create or replace function public.admin_reject(p_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare c public.customers;
begin
  perform public._require_admin();
  update public.customers set status = 'rejected' where id = p_id returning * into c;
  if c.id is null then raise exception 'not_found'; end if;
  insert into public.events (customer_id, type) values (p_id, 'reject');
  return public._admin_view(c);
end $$;

create or replace function public.admin_add_stamp(p_id bigint, p_override boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  c public.customers;
  s public.settings;
  v_last timestamptz;
begin
  perform public._require_admin();
  select * into s from public.settings where id = 1;
  select * into c from public.customers where id = p_id for update;
  if c.id is null then raise exception 'not_found'; end if;
  if c.status = 'pending' then raise exception 'not_approved'; end if;
  if c.status = 'rejected' then raise exception 'rejected'; end if;
  if c.stamps >= s.goal then raise exception 'reward_ready'; end if;
  select max(created_at) into v_last from public.events where customer_id = p_id and type = 'stamp';
  if not p_override and v_last is not null and v_last > now() - make_interval(secs => s.cooldown_hours * 3600) then
    raise exception 'cooldown';
  end if;
  update public.customers set stamps = stamps + 1, total_stamps = total_stamps + 1, last_visit_at = now()
    where id = p_id returning * into c;
  insert into public.events (customer_id, type) values (p_id, 'stamp');
  return public._admin_view(c);
end $$;

create or replace function public.admin_remove_stamp(p_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare c public.customers;
begin
  perform public._require_admin();
  update public.customers set stamps = stamps - 1, total_stamps = greatest(total_stamps - 1, 0)
    where id = p_id and stamps > 0 returning * into c;
  if c.id is null then raise exception 'no_stamps'; end if;
  delete from public.events where id = (
    select id from public.events where customer_id = p_id and type = 'stamp' order by created_at desc, id desc limit 1);
  insert into public.events (customer_id, type) values (p_id, 'unstamp');
  return public._admin_view(c);
end $$;

create or replace function public.admin_redeem(p_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare c public.customers; s public.settings;
begin
  perform public._require_admin();
  select * into s from public.settings where id = 1;
  update public.customers set stamps = 0, rewards_redeemed = rewards_redeemed + 1, last_visit_at = now()
    where id = p_id and status = 'active' and stamps >= s.goal returning * into c;
  if c.id is null then raise exception 'not_ready'; end if;
  insert into public.events (customer_id, type) values (p_id, 'redeem');
  return public._admin_view(c);
end $$;

create or replace function public.admin_update(p_id bigint, p_name text, p_phone text, p_notes text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  c public.customers;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
begin
  perform public._require_admin();
  if v_phone ~ '^01[0-9]{9}$' then v_phone := '+20' || substr(v_phone, 2);
  elsif v_phone ~ '^00' then v_phone := '+' || substr(v_phone, 3);
  elsif v_phone !~ '^\+' then v_phone := '+' || v_phone;
  end if;
  if v_phone !~ '^\+[0-9]{8,15}$' then raise exception 'bad_phone'; end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'bad_name'; end if;
  if exists (select 1 from public.customers where phone = v_phone and id <> p_id) then raise exception 'exists'; end if;
  update public.customers set name = left(btrim(p_name), 80), phone = v_phone, notes = left(coalesce(p_notes, ''), 2000)
    where id = p_id returning * into c;
  if c.id is null then raise exception 'not_found'; end if;
  return public._admin_view(c);
end $$;

create or replace function public.admin_delete(p_id bigint) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._require_admin();
  delete from public.customers where id = p_id;
end $$;

create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s public.settings; v_days jsonb;
begin
  perform public._require_admin();
  select * into s from public.settings where id = 1;
  select jsonb_agg(jsonb_build_object('date', d::date, 'visits', coalesce(n, 0)) order by d) into v_days
  from generate_series((now() at time zone s.time_zone)::date - 13, (now() at time zone s.time_zone)::date, interval '1 day') d
  left join (
    select (created_at at time zone s.time_zone)::date as day, count(*) as n
    from public.events
    where type in ('stamp', 'redeem') and created_at > now() - interval '15 days'
    group by 1
  ) v on v.day = d::date;

  return jsonb_build_object(
    'goal', s.goal,
    'rewardName', s.reward_name,
    'customers', (select count(*) from public.customers where status = 'active'),
    'pending', (select count(*) from public.customers where status = 'pending'),
    'newThisWeek', (select count(*) from public.customers where created_at > now() - interval '7 days'),
    'stampsThisWeek', (select count(*) from public.events where type = 'stamp' and created_at > now() - interval '7 days'),
    'rewardsReady', (select count(*) from public.customers where status = 'active' and stamps >= s.goal),
    'redeemedTotal', (select coalesce(sum(rewards_redeemed), 0) from public.customers),
    'redeemedThisMonth', (select count(*) from public.events where type = 'redeem' and created_at > now() - interval '30 days'),
    'inactive', (select count(*) from public.customers where status = 'active' and coalesce(last_visit_at, created_at) < now() - interval '60 days'),
    'visitsByDay', coalesce(v_days, '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on function public._admin_view(public.customers), public._member_no(bigint), public._require_admin() from authenticated;
grant execute on function public.register_customer(text, text) to anon, authenticated;
grant execute on function public.get_card(text) to anon, authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function
  public.admin_customers(text), public.admin_customer(bigint), public.admin_lookup(text),
  public.admin_approve(bigint), public.admin_reject(bigint), public.admin_add_stamp(bigint, boolean),
  public.admin_remove_stamp(bigint), public.admin_redeem(bigint),
  public.admin_update(bigint, text, text, text), public.admin_delete(bigint), public.admin_stats()
  to authenticated;

-- =====================================================================
-- LAST STEP (run once, after creating the owner's user in
-- Authentication -> Users). Replace the email, then run just this line:
--
--   insert into public.app_admins (user_id)
--   select id from auth.users where email = 'owner@example.com'
--   on conflict do nothing;
-- =====================================================================
