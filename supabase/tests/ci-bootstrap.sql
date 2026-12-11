-- CI 전용: 빈 Postgres를 마이그레이션이 기대하는 Supabase 모양으로 맞춘다(운영 DB에 쓰지 않음).
-- 역할 anon·authenticated·service_role, extensions 스키마의 pgcrypto, auth.users·auth.uid 가짜,
-- realtime.send·realtime.messages·realtime.topic 가짜, supabase_realtime 발행,
-- public 스키마 새 테이블·함수에 세 역할 기본 권한(Supabase 기본값과 같음 — 마이그레이션이 직접 회수하는지 검사됨).

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema extensions;
create extension pgcrypto with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

-- auth.role(): 지금 마이그레이션은 쓰지 않지만 Supabase에 있는 최소 모양
create schema auth;
create function auth.role() returns text language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
grant usage on schema auth to anon, authenticated, service_role;
-- auth.users·auth.uid(): 0013 공간 멤버가 쓰는 최소 모양(uid는 Supabase처럼 JWT sub 클레임)
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(coalesce(current_setting('request.jwt.claim.sub', true),
                              current_setting('request.jwt.claims', true)::jsonb ->> 'sub'), '')::uuid $$;

-- Realtime: 0009 트리거가 부르는 realtime.send(아무것도 안 함)와 0004·0008이 쓰는 발행
create schema realtime;
create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void language sql as $$ select $$;
grant usage on schema realtime to anon, authenticated, service_role;
create publication supabase_realtime;
-- realtime.messages·realtime.topic(): 0013 비공개 채널 정책이 붙는 최소 모양(topic은 설정값 realtime.topic)
create table realtime.messages (
  id bigint generated always as identity primary key,
  topic text not null,
  extension text not null,
  payload jsonb,
  event text,
  private boolean default false
);
alter table realtime.messages enable row level security;
grant select, insert on realtime.messages to anon, authenticated;
create function realtime.topic() returns text language sql stable
  as $$ select nullif(current_setting('realtime.topic', true), '') $$;
