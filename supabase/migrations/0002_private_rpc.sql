-- advisor 0028/0029 대응: SECURITY DEFINER 본체는 API에 노출되지 않는 private 스키마로,
-- public RPC는 SECURITY INVOKER 래퍼로 (계약의 RPC 이름·인자·동작은 그대로)
-- advisor 0008 대응: 비공개 테이블에 명시적 거부 정책

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- PIN 확인 -------------------------------------------------------------
create or replace function private.check_pin(p_pin text)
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
revoke all on function private.check_pin(text) from public, anon, authenticated;

-- 결재 답하기 본체 -----------------------------------------------------
create or replace function private.answer_decision(p_id uuid, p_choice text, p_pin text)
returns public.decisions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.decisions;
begin
  perform private.check_pin(p_pin);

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

-- 푸시 구독 저장 본체 --------------------------------------------------
create or replace function private.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_pin text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.check_pin(p_pin);
  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'invalid subscription' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (endpoint, p256dh, auth)
  values (p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

revoke all on function private.answer_decision(uuid, text, text) from public;
revoke all on function private.save_push_subscription(text, text, text, text) from public;
grant execute on function private.answer_decision(uuid, text, text) to anon, authenticated;
grant execute on function private.save_push_subscription(text, text, text, text) to anon, authenticated;

-- public 래퍼 (SECURITY INVOKER) ----------------------------------------
create or replace function public.answer_decision(p_id uuid, p_choice text, p_pin text)
returns public.decisions
language sql
security invoker
set search_path = ''
as $$ select * from private.answer_decision(p_id, p_choice, p_pin) $$;

create or replace function public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_pin text
)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.save_push_subscription(p_endpoint, p_p256dh, p_auth, p_pin) $$;

revoke all on function public.answer_decision(uuid, text, text) from public;
revoke all on function public.save_push_subscription(text, text, text, text) from public;
grant execute on function public.answer_decision(uuid, text, text) to anon, authenticated;
grant execute on function public.save_push_subscription(text, text, text, text) to anon, authenticated;

drop function if exists public._check_pin(text);

-- 비공개 테이블: 명시적 거부 (service role은 RLS 우회) ---------------------
create policy "no direct access" on public.push_subscriptions
  for all to anon, authenticated using (false) with check (false);
create policy "no direct access" on public.app_pin
  for all to anon, authenticated using (false) with check (false);
