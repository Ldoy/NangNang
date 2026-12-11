-- 냥냥 v1.2 보안: anon·authenticated 직접 읽기와 옛 전역 PIN RPC 회수.
-- 앱은 토큰+PIN RPC(get_space_feed, 토큰판 answer_decision·save_push_subscription)만 쓴다.
-- 쓰기는 service role(맥 CLI·notify, RLS 우회)과 SECURITY DEFINER RPC 본체만.

-- 직접 읽기 회수 -----------------------------------------------------------
drop policy if exists "decisions readable" on public.decisions;
drop policy if exists "sessions readable" on public.sessions;
create policy "no direct access" on public.decisions
  for all to anon, authenticated using (false) with check (false);
create policy "no direct access" on public.sessions
  for all to anon, authenticated using (false) with check (false);
-- push_subscriptions는 0002의 "no direct access" 정책 그대로

revoke all on public.decisions, public.sessions, public.push_subscriptions
  from anon, authenticated;

-- Realtime: 공간 구분 없는 전체 변경 방송을 멈춘다(공간별 비공개 채널은 나중에)
alter publication supabase_realtime drop table public.decisions, public.sessions;

-- 옛 전역 PIN RPC 회수 후 삭제 (토큰판은 인자가 달라 그대로 남음) -------------
revoke all on function public.answer_decision(uuid, text, text) from public, anon, authenticated;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon, authenticated;
revoke all on function private.answer_decision(uuid, text, text) from public, anon, authenticated;
revoke all on function private.save_push_subscription(text, text, text, text) from public, anon, authenticated;
drop function public.answer_decision(uuid, text, text);
drop function public.save_push_subscription(text, text, text, text);
drop function private.answer_decision(uuid, text, text);
drop function private.save_push_subscription(text, text, text, text);
