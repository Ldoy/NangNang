-- 냥냥 v1.3: 공간 만들기 RPC (service role 전용). 맥 CLI가 POST /rest/v1/rpc/create_space {"p_pin": "…"}로 부름.
-- 반환 jsonb {"id": uuid, "token": text}. token은 spaces.token 기본값(0005: 무작위 24바이트 base64url 32자),
-- 공간별 PIN 시도 제한 시퀀스는 0005의 spaces insert 트리거가 만든다.
-- SECURITY INVOKER: service role이 spaces에 직접 넣는다(RLS 우회). anon·authenticated는 실행 권한 없음.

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

  return jsonb_build_object('id', v_row.id, 'token', v_row.token);
end;
$$;

-- Supabase 기본 권한이 public 스키마 새 함수에 anon·authenticated 실행을 주므로 명시적으로 회수
revoke all on function public.create_space(text) from public, anon, authenticated;
grant execute on function public.create_space(text) to service_role;
