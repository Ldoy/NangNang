-- 냥냥 v1.3: 공간 전용 맥 키. 맥 CLI가 service role 키 없이 anon 키 + 맥 키(p_key)로 자기 공간만 쓰고 읽는다.
-- 키: 무작위 32바이트 base64url(43자, '=' 없음). 저장은 sha256 해시(hex)와 앞 8자(찾기·시도 제한용)만,
--     평문은 create_space(또는 운영자의 issue_mac_key) 반환에서 한 번만 보인다.
-- 틀린 키 제한: 앞 8자가 맞는 공간이 있으면 그 공간의 시도 기록에 센다(10분 안에 5번 틀리면 10분 막힘,
--     맞는 키도). 앞 8자가 맞는 공간이 없으면 셀 곳이 없어 그냥 거부(256비트라 대입은 불가능).
--     시도 기록은 공간별 시퀀스 private.mac_fail_<id>(0005 PIN 기록과 따로라 앱 PIN을 막지 않음).
-- 풀기(운영자): select setval(format('private.%I', 'mac_fail_' || replace('<id>', '-', ''))::regclass, 0);
-- 기존 공간에 키 주기(운영자, service role): select public.issue_mac_key('<id>');  -- 옛 키는 무효

alter table public.spaces
  add column mac_key_hash text unique,     -- sha256(키) hex. null이면 맥 키 없음
  add column mac_key_prefix text unique;   -- 키 앞 8자

-- create_space·issue_mac_key(service role)가 private.set_mac_key를 부르려면 스키마 사용 권한이 필요
grant usage on schema private to service_role;

-- 키 만들기·바꾸기 (private, service role만) --------------------------------
create or replace function private.set_mac_key(p_space_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
  v_seq text := 'mac_fail_' || replace(p_space_id::text, '-', '');
begin
  update public.spaces
     set mac_key_hash = encode(extensions.digest(v_key, 'sha256'), 'hex'),
         mac_key_prefix = left(v_key, 8)
   where id = p_space_id;
  if not found then
    raise exception 'space not found' using errcode = 'P0002';
  end if;

  execute format('create sequence if not exists private.%I minvalue 0 start with 0', v_seq);
  execute format('revoke all on sequence private.%I from public, anon, authenticated', v_seq);
  perform setval(format('private.%I', v_seq)::regclass, 0);
  return v_key;
end;
$$;
revoke all on function private.set_mac_key(uuid) from public, anon, authenticated;
grant execute on function private.set_mac_key(uuid) to service_role;

-- 키 확인 → 공간 id. 틀리면 'invalid key'(공간이 있는지 알리지 않음) -------------
create or replace function private.check_mac_key(p_key text)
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
  if p_key is null or length(p_key) < 32 then
    raise exception 'invalid key' using errcode = '28000';
  end if;

  select * into v_space from public.spaces where mac_key_prefix = left(p_key, 8);
  if not found then
    raise exception 'invalid key' using errcode = '28000';
  end if;

  -- 값 = 창 시작 epoch초 * 8 + 틀린 횟수 (0005 PIN 기록과 같은 모양)
  v_seq := format('private.%I', 'mac_fail_' || replace(v_space.id::text, '-', ''))::regclass;
  execute format('select last_value from %s', v_seq) into v_val;
  v_start := v_val / 8;
  v_cnt := v_val % 8;
  if v_cnt >= 5 and v_start > v_now - 600 then
    raise exception 'too many attempts' using errcode = '28000';
  end if;

  if v_space.mac_key_hash <> encode(extensions.digest(p_key, 'sha256'), 'hex') then
    if v_start <= v_now - 600 then
      perform setval(v_seq, v_now * 8 + 1);
    else
      perform setval(v_seq, v_start * 8 + v_cnt + 1);
    end if;
    raise exception 'invalid key' using errcode = '28000';
  end if;

  return v_space.id;
end;
$$;
revoke all on function private.check_mac_key(text) from public, anon, authenticated;

-- RPC 본체 (private, SECURITY DEFINER) ------------------------------------

-- 세션 신호: (공간, 헤드) 행을 만들거나 고친다. null 인자는 '그대로'(새 행이면 state 'idle'), last_seen은 항상 지금
create or replace function private.mac_upsert_session(
  p_key text, p_head text, p_project text, p_desc text, p_state text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space uuid;
begin
  v_space := private.check_mac_key(p_key);
  if coalesce(p_head, '') = '' then
    raise exception 'head required' using errcode = '22023';
  end if;
  if p_state is not null and p_state not in ('working', 'waiting', 'idle') then
    raise exception 'invalid state' using errcode = '22023';
  end if;

  insert into public.sessions as s (space_id, head, project, description, state, last_seen)
  values (v_space, p_head, p_project, p_desc, coalesce(p_state, 'idle'), now())
  on conflict (space_id, head) do update
    set project = coalesce(p_project, s.project),
        description = coalesce(p_desc, s.description),
        state = coalesce(p_state, s.state),
        last_seen = now();
end;
$$;

-- 결재 올리기: 허용 칸 head·no·title·kind·reason·tried·why·options만(그 밖 칸이 있으면 거부). 새 행 id
create or replace function private.mac_report_decision(p_key text, p_decision jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space uuid;
  v_bad text;
  v_id uuid;
begin
  v_space := private.check_mac_key(p_key);
  if p_decision is null or jsonb_typeof(p_decision) <> 'object' then
    raise exception 'decision must be an object' using errcode = '22023';
  end if;
  select k into v_bad from jsonb_object_keys(p_decision) k
   where k not in ('head', 'no', 'title', 'kind', 'reason', 'tried', 'why', 'options')
   limit 1;
  if v_bad is not null then
    raise exception 'unknown field: %', v_bad using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_decision->'options', '[]'::jsonb)) <> 'array' then
    raise exception 'options must be an array' using errcode = '22023';
  end if;

  insert into public.decisions (space_id, head, no, title, kind, reason, tried, why, options)
  values (v_space,
          p_decision->>'head',
          (p_decision->>'no')::int,
          p_decision->>'title',
          p_decision->>'kind',
          p_decision->>'reason',
          p_decision->>'tried',
          p_decision->>'why',
          coalesce(p_decision->'options', '[]'::jsonb))
  returning id into v_id;
  return v_id;
end;
$$;

-- 결재 목록: 그 공간 행만, null 인자는 거르지 않음. [{…행, space_id 뺌}], 오래된 것 먼저(answered는 답한 순),
-- 최근 500개까지
create or replace function private.mac_list_decisions(p_key text, p_head text, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space uuid;
begin
  v_space := private.check_mac_key(p_key);
  return coalesce((
    select jsonb_agg(to_jsonb(d) - 'space_id'
                     order by d.answered_at asc nulls last, d.created_at asc)
      from (select * from public.decisions
             where space_id = v_space
               and (p_head is null or head = p_head)
               and (p_status is null or status = p_status)
             order by created_at desc
             limit 500) d), '[]'::jsonb);
end;
$$;

-- 결재 상태·결과 바꾸기: 허용 칸 status·delivered_at·result, 조건 expect_status(현재 status가 다르면 빈 결과).
-- status 바꾸기: answered→delivered, delivered→answered(전달 실패 되돌리기), 아무 상태→done.
-- 반환: 바뀐 행 [행] 또는 [](expect_status가 안 맞음). 남의 공간·없는 id는 'decision not found'
create or replace function private.mac_set_result(p_key text, p_id uuid, p_patch jsonb)
returns setof public.decisions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space uuid;
  v_bad text;
  v_row public.decisions;
  v_status text;
begin
  v_space := private.check_mac_key(p_key);
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'patch must be an object' using errcode = '22023';
  end if;
  select k into v_bad from jsonb_object_keys(p_patch) k
   where k not in ('status', 'delivered_at', 'result', 'expect_status')
   limit 1;
  if v_bad is not null then
    raise exception 'unknown field: %', v_bad using errcode = '22023';
  end if;

  select * into v_row from public.decisions
   where id = p_id and space_id = v_space
     for update;
  if not found then
    raise exception 'decision not found' using errcode = 'P0002';
  end if;

  if p_patch ? 'expect_status' and v_row.status is distinct from p_patch->>'expect_status' then
    return;
  end if;

  v_status := coalesce(p_patch->>'status', v_row.status);
  if v_status is distinct from v_row.status and not (
       (v_row.status = 'answered' and v_status = 'delivered')
    or (v_row.status = 'delivered' and v_status = 'answered')
    or v_status = 'done') then
    raise exception 'invalid transition: % -> %', v_row.status, v_status using errcode = '55000';
  end if;

  return query
  update public.decisions
     set status = v_status,
         delivered_at = case when p_patch ? 'delivered_at'
                             then (p_patch->>'delivered_at')::timestamptz else delivered_at end,
         result = case when p_patch ? 'result' then p_patch->>'result' else result end
   where id = p_id
  returning *;
end;
$$;

revoke all on function private.mac_upsert_session(text, text, text, text, text) from public;
revoke all on function private.mac_report_decision(text, jsonb) from public;
revoke all on function private.mac_list_decisions(text, text, text) from public;
revoke all on function private.mac_set_result(text, uuid, jsonb) from public;
grant execute on function private.mac_upsert_session(text, text, text, text, text) to anon, authenticated;
grant execute on function private.mac_report_decision(text, jsonb) to anon, authenticated;
grant execute on function private.mac_list_decisions(text, text, text) to anon, authenticated;
grant execute on function private.mac_set_result(text, uuid, jsonb) to anon, authenticated;

-- public 래퍼 (SECURITY INVOKER, 0002와 같은 방식) ---------------------------
create or replace function public.mac_upsert_session(
  p_key text, p_head text, p_project text default null, p_desc text default null, p_state text default null
)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.mac_upsert_session(p_key, p_head, p_project, p_desc, p_state) $$;

create or replace function public.mac_report_decision(p_key text, p_decision jsonb)
returns uuid
language sql
security invoker
set search_path = ''
as $$ select private.mac_report_decision(p_key, p_decision) $$;

create or replace function public.mac_list_decisions(
  p_key text, p_head text default null, p_status text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.mac_list_decisions(p_key, p_head, p_status) $$;

create or replace function public.mac_set_result(p_key text, p_id uuid, p_patch jsonb)
returns setof public.decisions
language sql
security invoker
set search_path = ''
as $$ select * from private.mac_set_result(p_key, p_id, p_patch) $$;

revoke all on function public.mac_upsert_session(text, text, text, text, text) from public;
revoke all on function public.mac_report_decision(text, jsonb) from public;
revoke all on function public.mac_list_decisions(text, text, text) from public;
revoke all on function public.mac_set_result(text, uuid, jsonb) from public;
grant execute on function public.mac_upsert_session(text, text, text, text, text) to anon, authenticated;
grant execute on function public.mac_report_decision(text, jsonb) to anon, authenticated;
grant execute on function public.mac_list_decisions(text, text, text) to anon, authenticated;
grant execute on function public.mac_set_result(text, uuid, jsonb) to anon, authenticated;

-- create_space: 반환에 mac_key 추가(기존 칸 id·token 그대로, service role 전용 그대로) ----------
create or replace function public.create_space(p_pin text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.spaces;
begin
  if p_pin is null or p_pin !~ '^[0-9]{4,12}$' then
    raise exception 'invalid pin format' using errcode = '22023';
  end if;

  insert into public.spaces (pin_hash)
  values (extensions.crypt(p_pin, extensions.gen_salt('bf')))
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'token', v_row.token,
                            'mac_key', private.set_mac_key(v_row.id));
end;
$$;
revoke all on function public.create_space(text) from public, anon, authenticated;
grant execute on function public.create_space(text) to service_role;

-- 기존 공간에 키 새로 주기(운영자, service role 전용). 새 키를 한 번 반환, 옛 키는 무효
create or replace function public.issue_mac_key(p_space_id uuid)
returns text
language sql
security invoker
set search_path = ''
as $$ select private.set_mac_key(p_space_id) $$;
revoke all on function public.issue_mac_key(uuid) from public, anon, authenticated;
grant execute on function public.issue_mac_key(uuid) to service_role;
