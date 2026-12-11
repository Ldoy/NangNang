-- 냥냥 v1.2 기반: 개인 공간(spaces) + space_id + 토큰·PIN 읽기 RPC + 공간별 PIN 시도 제한
-- 하위 호환: 옛 RPC(answer_decision 3인자, save_push_subscription 4인자)·anon 직접 읽기·app_pin은 그대로.
-- 기존 행은 이 마이그레이션이 만드는 '기본 공간'으로 채우고, space_id 열 기본값도 기본 공간이라
-- space_id 없이 쓰는 기존 작성자(맥 CLI·옛 RPC)는 계속 기본 공간에 쓴다.
-- 기본 공간 토큰 보기(운영자, service role): select id, token from public.spaces order by created_at limit 1;
-- 공간 PIN 넣기(운영자): update public.spaces set pin_hash = extensions.crypt('<PIN>', extensions.gen_salt('bf')) where id = '<id>';
-- 공간 시도 제한 풀기(운영자): select setval(format('private.%I', 'pin_fail_' || replace('<id>', '-', ''))::regclass, 0);

-- 공간 ------------------------------------------------------------------
create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  -- 링크 토큰: 무작위 24바이트(base64url 32자), 추측 불가
  token text not null unique
    default translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_')
    check (length(token) >= 32),
  pin_hash text,                     -- bcrypt. null이면 어떤 PIN도 안 맞음
  owner_user_id uuid,                -- 나중에 Supabase Auth 붙일 자리(지금은 비움)
  created_at timestamptz not null default now()
);
alter table public.spaces enable row level security;
create policy "no direct access" on public.spaces
  for all to anon, authenticated using (false) with check (false);

-- 공간별 PIN 틀림 기록 ----------------------------------------------------
-- 'invalid pin' 예외가 트랜잭션을 되돌리므로 테이블 대신 되돌려지지 않는 시퀀스에 남긴다(0003과 같은 이유).
-- 공간마다 시퀀스 하나: 값 = 창 시작 epoch초 * 8 + 틀린 횟수. 창(10분) 안에 5번 틀리면 창 끝까지 막힘.
create or replace function private.create_space_pin_seq()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  execute format('create sequence private.%I minvalue 0 start with 0',
                 'pin_fail_' || replace(new.id::text, '-', ''));
  execute format('revoke all on sequence private.%I from public, anon, authenticated',
                 'pin_fail_' || replace(new.id::text, '-', ''));
  return new;
end;
$$;
revoke all on function private.create_space_pin_seq() from public, anon, authenticated;

create trigger spaces_pin_seq after insert on public.spaces
  for each row execute function private.create_space_pin_seq();

-- 토큰+PIN 확인 → 공간 id. 모르는 토큰도 'invalid pin'(토큰이 있는지 알리지 않음)
create or replace function private.check_space_pin(p_token text, p_pin text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space public.spaces;
  v_seq regclass;
  v_val bigint;
  v_start bigint;
  v_cnt int;
  v_now bigint := extract(epoch from clock_timestamp())::bigint;
begin
  select * into v_space from public.spaces where token = p_token;
  if not found then
    raise exception 'invalid pin' using errcode = '28000';
  end if;

  v_seq := format('private.%I', 'pin_fail_' || replace(v_space.id::text, '-', ''))::regclass;
  execute format('select last_value from %s', v_seq) into v_val;
  v_start := v_val / 8;
  v_cnt := v_val % 8;
  if v_cnt >= 5 and v_start > v_now - 600 then
    raise exception 'too many attempts' using errcode = '28000';
  end if;

  if v_space.pin_hash is null or p_pin is null
     or v_space.pin_hash <> extensions.crypt(p_pin, v_space.pin_hash) then
    if v_start <= v_now - 600 then
      perform setval(v_seq, v_now * 8 + 1);
    else
      perform setval(v_seq, v_start * 8 + v_cnt + 1);
    end if;
    raise exception 'invalid pin' using errcode = '28000';
  end if;

  return v_space.id;
end;
$$;
revoke all on function private.check_space_pin(text, text) from public, anon, authenticated;

-- space_id 열 + 기본 공간 --------------------------------------------------
alter table public.decisions add column space_id uuid references public.spaces (id);
alter table public.sessions add column space_id uuid references public.spaces (id);
alter table public.push_subscriptions add column space_id uuid references public.spaces (id);
create index decisions_space_created_idx on public.decisions (space_id, created_at desc);
create index sessions_space_idx on public.sessions (space_id);
create index push_subscriptions_space_idx on public.push_subscriptions (space_id);

do $$
declare
  v_id uuid;
begin
  -- 기본 공간 PIN = 지금 쓰는 앱 PIN(app_pin) 해시. 없으면 비움
  insert into public.spaces (pin_hash)
  values ((select pin from public.app_pin where id))
  returning id into v_id;

  update public.decisions set space_id = v_id where space_id is null;
  update public.sessions set space_id = v_id where space_id is null;
  update public.push_subscriptions set space_id = v_id where space_id is null;

  execute format('alter table public.decisions alter column space_id set default %L::uuid', v_id);
  execute format('alter table public.sessions alter column space_id set default %L::uuid', v_id);
  execute format('alter table public.push_subscriptions alter column space_id set default %L::uuid', v_id);
end;
$$;

-- RPC 본체 (private, SECURITY DEFINER) ------------------------------------
-- 공간 피드: {space_id, sessions:[…], decisions:[최근 200개, 최신 먼저]}
create or replace function private.get_space_feed(p_token text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space uuid;
begin
  v_space := private.check_space_pin(p_token, p_pin);
  return jsonb_build_object(
    'space_id', v_space,
    'sessions', coalesce((
      select jsonb_agg(to_jsonb(s) - 'space_id' order by s.head)
        from public.sessions s
       where s.space_id = v_space), '[]'::jsonb),
    'decisions', coalesce((
      select jsonb_agg(to_jsonb(d) - 'space_id' order by d.created_at desc)
        from (select * from public.decisions
               where space_id = v_space
               order by created_at desc
               limit 200) d), '[]'::jsonb)
  );
end;
$$;

-- 결재 답하기(토큰판): 자기 공간의 결재만. 동작은 옛 answer_decision과 같음
create or replace function private.answer_decision(
  p_token text, p_id uuid, p_choice text, p_pin text
)
returns public.decisions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space uuid;
  v_row public.decisions;
begin
  v_space := private.check_space_pin(p_token, p_pin);

  select * into v_row from public.decisions
   where id = p_id and space_id = v_space
     for update;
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

-- 푸시 구독 저장(토큰판): 구독을 그 공간에 붙인다(같은 endpoint면 공간도 옮김)
create or replace function private.save_push_subscription(
  p_token text, p_endpoint text, p_p256dh text, p_auth text, p_pin text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space uuid;
begin
  v_space := private.check_space_pin(p_token, p_pin);
  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'invalid subscription' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (endpoint, p256dh, auth, space_id)
  values (p_endpoint, p_p256dh, p_auth, v_space)
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, space_id = excluded.space_id;
end;
$$;

revoke all on function private.get_space_feed(text, text) from public;
revoke all on function private.answer_decision(text, uuid, text, text) from public;
revoke all on function private.save_push_subscription(text, text, text, text, text) from public;
grant execute on function private.get_space_feed(text, text) to anon, authenticated;
grant execute on function private.answer_decision(text, uuid, text, text) to anon, authenticated;
grant execute on function private.save_push_subscription(text, text, text, text, text) to anon, authenticated;

-- public 래퍼 (SECURITY INVOKER, 0002와 같은 방식) ---------------------------
create or replace function public.get_space_feed(p_token text, p_pin text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.get_space_feed(p_token, p_pin) $$;

create or replace function public.answer_decision(
  p_token text, p_id uuid, p_choice text, p_pin text
)
returns public.decisions
language sql
security invoker
set search_path = ''
as $$ select * from private.answer_decision(p_token, p_id, p_choice, p_pin) $$;

create or replace function public.save_push_subscription(
  p_token text, p_endpoint text, p_p256dh text, p_auth text, p_pin text
)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.save_push_subscription(p_token, p_endpoint, p_p256dh, p_auth, p_pin) $$;

revoke all on function public.get_space_feed(text, text) from public;
revoke all on function public.answer_decision(text, uuid, text, text) from public;
revoke all on function public.save_push_subscription(text, text, text, text, text) from public;
grant execute on function public.get_space_feed(text, text) to anon, authenticated;
grant execute on function public.answer_decision(text, uuid, text, text) to anon, authenticated;
grant execute on function public.save_push_subscription(text, text, text, text, text) to anon, authenticated;
