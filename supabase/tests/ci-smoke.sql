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

-- 3) 비공개 채널(0013): 멤버가 아니면 그 공간 topic의 realtime.messages를 0행, join_space_channel 뒤에는 받음. anon은 join 못 함
do $$
declare
  v jsonb;
  v_channel text;
  v_topic text;
  v_uid uuid := gen_random_uuid();
  v_n int;
begin
  v := public.create_space_public('1234');
  v_channel := (select channel from public.spaces where id = (v->>'id')::uuid);
  v_topic := 'space:' || v_channel;
  insert into auth.users (id) values (v_uid);
  insert into realtime.messages (topic, extension, event, private) values (v_topic, 'broadcast', 'changed', true);
  perform set_config('realtime.topic', v_topic, true);
  perform set_config('request.jwt.claim.sub', v_uid::text, true);

  set local role authenticated;
  select count(*) into v_n from realtime.messages;
  if v_n <> 0 then raise exception '멤버가 아닌데 realtime.messages %행 보임', v_n; end if;

  if public.join_space_channel(v->>'token', '1234') <> v_channel then
    raise exception 'join_space_channel 채널이 다름';
  end if;
  select count(*) into v_n from realtime.messages;
  if v_n <> 1 then raise exception '멤버인데 realtime.messages %행', v_n; end if;

  reset role;
  set local role anon;
  begin
    perform public.join_space_channel(v->>'token', '1234');
    raise exception 'anon이 join_space_channel을 부름';
  exception when insufficient_privilege then
    null;
  end;
  raise notice 'ok: 비공개 채널 멤버만 받음 + anon join 거부';
end;
$$;
