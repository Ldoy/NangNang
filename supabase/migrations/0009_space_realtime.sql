-- 냥냥 v1.2: 공간별 Realtime 'changed' 신호.
-- decisions·sessions에 행이 생기거나 바뀌면 그 공간 채널 'space:<channel>'에 이벤트 'changed'를 보낸다(데이터 없음).
-- 앱은 이 신호를 받으면 get_space_feed로 다시 읽는다. channel은 공간마다 추측 불가한 값(token·id와 별개),
-- get_space_feed(토큰+PIN)로만 알려 준다. 공개(broadcast, private=false) 채널이라 채널 이름이 곧 열쇠.

alter table public.spaces
  add column channel text not null unique
    default encode(extensions.gen_random_bytes(16), 'hex');
-- 기본값이 volatile이라 add column 때 기존 행마다 따로 계산돼 채워진다(테이블 다시 씀)

-- 신호 보내기: 실패해도 쓰기(맥 CLI·RPC)는 막지 않는다
create or replace function private.notify_space_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel text;
begin
  select channel into v_channel from public.spaces where id = new.space_id;
  if v_channel is not null then
    begin
      perform realtime.send('{}'::jsonb, 'changed', 'space:' || v_channel, false);
    exception when others then
      raise warning 'realtime.send failed: %', sqlerrm;
    end;
  end if;

  if tg_op = 'UPDATE' and old.space_id is distinct from new.space_id then
    select channel into v_channel from public.spaces where id = old.space_id;
    if v_channel is not null then
      begin
        perform realtime.send('{}'::jsonb, 'changed', 'space:' || v_channel, false);
      exception when others then
        raise warning 'realtime.send failed: %', sqlerrm;
      end;
    end if;
  end if;
  return null;
end;
$$;
revoke all on function private.notify_space_changed() from public, anon, authenticated;

create trigger decisions_space_changed after insert or update on public.decisions
  for each row execute function private.notify_space_changed();
create trigger sessions_space_changed after insert or update on public.sessions
  for each row execute function private.notify_space_changed();

-- get_space_feed: 반환에 channel 추가(기존 칸 그대로) ----------------------------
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
    'channel', (select channel from public.spaces where id = v_space),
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
