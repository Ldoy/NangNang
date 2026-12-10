-- PIN 틀림 제한: 최근 10분 안에 5번 틀리면 이후 시도는 'too many attempts' (맞는 PIN도 10분 동안 막힘).
-- 틀리면 'invalid pin' 예외를 던져야 하는데(웹이 이 문구를 봄), 예외는 트랜잭션을 되돌려 테이블 기록도 사라진다.
-- 그래서 되돌려지지 않는 시퀀스(setval)에 최근 5번의 틀린 시각(epoch 초)을 링버퍼로 남긴다.
-- RPC 시그니처·반환은 그대로. 풀기(운영자): select setval(format('private.pin_fail_ts_%s', i)::regclass, 0) from generate_series(0,4) i;

create sequence private.pin_fail_idx;
create sequence private.pin_fail_ts_0 minvalue 0 start with 0;
create sequence private.pin_fail_ts_1 minvalue 0 start with 0;
create sequence private.pin_fail_ts_2 minvalue 0 start with 0;
create sequence private.pin_fail_ts_3 minvalue 0 start with 0;
create sequence private.pin_fail_ts_4 minvalue 0 start with 0;
revoke all on all sequences in schema private from public, anon, authenticated;

create or replace function private.check_pin(p_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_now bigint := extract(epoch from clock_timestamp())::bigint;
  v_oldest bigint;
begin
  select least(a.last_value, b.last_value, c.last_value, d.last_value, e.last_value)
    into v_oldest
    from private.pin_fail_ts_0 a, private.pin_fail_ts_1 b, private.pin_fail_ts_2 c,
         private.pin_fail_ts_3 d, private.pin_fail_ts_4 e;
  if v_oldest > v_now - 600 then
    raise exception 'too many attempts' using errcode = '28000';
  end if;

  select pin into v_hash from public.app_pin where id;
  if v_hash is null or p_pin is null
     or v_hash <> extensions.crypt(p_pin, v_hash) then
    perform setval(
      format('private.pin_fail_ts_%s', nextval('private.pin_fail_idx') % 5)::regclass,
      v_now);
    raise exception 'invalid pin' using errcode = '28000';
  end if;
end;
$$;
revoke all on function private.check_pin(text) from public, anon, authenticated;
