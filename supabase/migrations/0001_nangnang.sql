-- 냥냥 v0 (contract-v0): decisions · push_subscriptions · app_pin, RLS, RPC, Realtime
-- 시연 PIN 값은 저장소에 넣지 않는다. 설정은 SQL 편집기/서비스 키로:
--   insert into public.app_pin (pin) values (extensions.crypt('<PIN>', extensions.gen_salt('bf')))
--   on conflict (id) do update set pin = excluded.pin;

create extension if not exists pgcrypto with schema extensions;

-- 결재 ------------------------------------------------------------------
create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  head text,
  no int,
  title text,
  kind text,
  reason text,
  tried text,
  why text,
  options jsonb not null default '[]'::jsonb,  -- [{"key":"①","label":"…","recommended":true}, …]
  status text not null default 'pending'
    check (status in ('pending', 'answered', 'delivered', 'done', 'expired')),
  choice text,
  answered_at timestamptz,
  delivered_at timestamptz,
  result text,
  created_at timestamptz not null default now()
);
create index decisions_status_created_idx on public.decisions (status, created_at desc);

alter table public.decisions enable row level security;
-- anon: 읽기만. 쓰기는 RPC(answer_decision)와 service role(RLS 우회)만
create policy "decisions readable" on public.decisions
  for select to anon, authenticated using (true);

-- 푸시 구독 (정책 없음 → anon 직접 접근 불가, RPC로만 저장) ---------------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;

-- PIN (한 줄, bcrypt 해시. 정책 없음 → 비공개) ------------------------------
create table public.app_pin (
  id boolean primary key default true check (id),
  pin text not null
);
alter table public.app_pin enable row level security;

create or replace function public._check_pin(p_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
begin
  select pin into v_hash from public.app_pin where id;
  if v_hash is null or p_pin is null
     or v_hash <> extensions.crypt(p_pin, v_hash) then
    raise exception 'invalid pin' using errcode = '28000';
  end if;
end;
$$;
revoke all on function public._check_pin(text) from public, anon, authenticated;

-- RPC: 결재 답하기 ---------------------------------------------------------
-- pending일 때만 answered로. 같은 답이 다시 오면 그대로 성공(한 번만 바뀜).
create or replace function public.answer_decision(p_id uuid, p_choice text, p_pin text)
returns public.decisions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.decisions;
begin
  perform public._check_pin(p_pin);

  select * into v_row from public.decisions where id = p_id for update;
  if not found then
    raise exception 'decision not found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1 from jsonb_array_elements(coalesce(v_row.options, '[]'::jsonb)) o
    where o->>'key' = p_choice
  ) then
    raise exception 'invalid choice' using errcode = '22023';
  end if;

  if v_row.status = 'pending' then
    update public.decisions
       set status = 'answered', choice = p_choice, answered_at = now()
     where id = p_id
    returning * into v_row;
    return v_row;
  end if;

  if v_row.choice = p_choice then
    return v_row;  -- 같은 답 중복: 변경 없이 성공
  end if;

  raise exception 'already answered' using errcode = '55000';
end;
$$;

-- RPC: 푸시 구독 저장 ------------------------------------------------------
create or replace function public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_pin text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._check_pin(p_pin);
  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'invalid subscription' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (endpoint, p256dh, auth)
  values (p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

revoke all on function public.answer_decision(uuid, text, text) from public;
revoke all on function public.save_push_subscription(text, text, text, text) from public;
grant execute on function public.answer_decision(uuid, text, text) to anon, authenticated;
grant execute on function public.save_push_subscription(text, text, text, text) to anon, authenticated;

-- Realtime ---------------------------------------------------------------
alter publication supabase_realtime add table public.decisions;
