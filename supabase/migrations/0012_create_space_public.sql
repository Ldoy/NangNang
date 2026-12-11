-- 냥냥 v1.4: 호스팅판 init용 anon 공간 만들기. 맥 CLI가 service role 키 없이(anon 키만으로)
-- POST /rest/v1/rpc/create_space_public {"p_pin": "…"} → {"id", "token", "mac_key"} (create_space와 같은 모양).
-- 남용 막기: 이 RPC로 만든 공간이 전체에서 최근 10분 10개 또는 최근 1시간 30개에 이르면 'too many spaces'.
--   셀 대상은 성공한 만들기뿐이라 커밋되므로(0003처럼 예외로 되돌려지는 기록이 아님) 링버퍼 시퀀스 대신
--   비공개 기록 테이블에 남기고, 동시에 들어와도 한도를 넘지 않게 advisory lock으로 한 줄씩 처리한다.
-- service role 전용 create_space는 한도 없이 그대로(이제 같은 내부 함수 private.new_space를 씀).
-- 한도 풀기(운영자): delete from private.public_space_log;

-- 만들기 기록 (private, API에 노출 안 됨) ------------------------------------
create table private.public_space_log (
  created_at timestamptz not null default now()
);
create index public_space_log_created_idx on private.public_space_log (created_at);
revoke all on private.public_space_log from public, anon, authenticated;

-- 공간 만들기 본체: PIN 검사 → spaces 넣기(토큰·PIN 시도 시퀀스는 0005 기본값·트리거) → 맥 키(0011) --------
create or replace function private.new_space(p_pin text)
returns jsonb
language plpgsql
security definer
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
revoke all on function private.new_space(text) from public, anon, authenticated;
grant execute on function private.new_space(text) to service_role;

-- 한도 확인 + 만들기 (anon이 부름) -------------------------------------------
create or replace function private.create_space_public(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
begin
  -- 이 트랜잭션 동안 다른 create_space_public을 기다리게 함(세기와 넣기 사이에 끼어들지 못하게)
  perform pg_advisory_xact_lock(hashtext('nangnang.create_space_public'));

  if (select count(*) from private.public_space_log
       where created_at > now() - interval '10 minutes') >= 10
     or (select count(*) from private.public_space_log
          where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too many spaces' using errcode = '53400';
  end if;

  v_res := private.new_space(p_pin);  -- PIN 형식이 틀리면 여기서 예외 → 기록도 안 남음

  delete from private.public_space_log where created_at <= now() - interval '1 hour';
  insert into private.public_space_log default values;
  return v_res;
end;
$$;
revoke all on function private.create_space_public(text) from public;
grant execute on function private.create_space_public(text) to anon, authenticated;

-- public 래퍼 (SECURITY INVOKER, 0002와 같은 방식) ---------------------------
create or replace function public.create_space_public(p_pin text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.create_space_public(p_pin) $$;
revoke all on function public.create_space_public(text) from public;
grant execute on function public.create_space_public(text) to anon, authenticated;

-- create_space(service role 전용): 동작·반환 그대로, 본체를 private.new_space로 묶음 ----------
create or replace function public.create_space(p_pin text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.new_space(p_pin) $$;
revoke all on function public.create_space(text) from public, anon, authenticated;
grant execute on function public.create_space(text) to service_role;
