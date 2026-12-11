-- CI 전용: 마이그레이션을 모두 적용한 뒤 확인 두 가지. 하나라도 틀리면 예외로 실패.
\set ON_ERROR_STOP 1

-- 1) anon은 decisions를 직접 읽지 못한다(0008)
do $$
begin
  set local role anon;
  perform count(*) from public.decisions;
  raise exception 'anon이 decisions를 읽음';
exception when insufficient_privilege then
  raise notice 'ok: anon decisions select 거부';
end;
$$;

-- 2) anon이 create_space_public으로 공간을 만들고(0012), 받은 맥 키로 mac_* RPC가 된다(0011)
do $$
declare
  v jsonb;
begin
  set local role anon;
  v := public.create_space_public('0000');
  if v->>'id' is null or v->>'token' is null or length(v->>'mac_key') <> 43 then
    raise exception 'create_space_public 반환이 이상함: %', v;
  end if;
  if public.mac_list_decisions(v->>'mac_key') <> '[]'::jsonb then
    raise exception 'mac_list_decisions 실패';
  end if;
  raise notice 'ok: create_space_public + mac_list_decisions';
end;
$$;
