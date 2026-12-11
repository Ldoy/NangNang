-- 냥냥 v1.1 (contract-v0 'v1.1 세션'): 헤드 세션 목록. 하위 호환 추가만.
-- 맥 CLI register/watch가 service role로 upsert(POST /rest/v1/sessions + Prefer: resolution=merge-duplicates).
-- anon은 읽기만(decisions와 같음, v1.2에서 공간별로 바꿈).

create table public.sessions (
  head text primary key,             -- 헤드 ID, 예 'N'
  project text,
  description text,
  state text not null default 'idle'
    check (state in ('working', 'waiting', 'idle')),
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.sessions enable row level security;
-- anon: 읽기만. 쓰기는 service role(RLS 우회)만
create policy "sessions readable" on public.sessions
  for select to anon, authenticated using (true);

revoke insert, update, delete, truncate on public.sessions from anon, authenticated;

-- Realtime ---------------------------------------------------------------
alter publication supabase_realtime add table public.sessions;
