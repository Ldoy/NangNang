-- 냥냥 v1.2: sessions 주키를 (space_id, head)로 — 공간이 다르면 같은 헤드 이름을 써도 겹치지 않게.
-- space_id 기본값(기본 공간, 0005)은 그대로라 space_id 없이 쓰는 맥 CLI도 기본 공간 행으로 병합된다.
-- 주의: upsert는 on_conflict 없이(PostgREST가 주키로 병합) 보내야 한다. `?on_conflict=head`는 이 뒤로 맞는 제약이 없어 실패.

-- 0005 뒤 space_id를 명시적 null로 넣은 행이 있으면 기본 공간(가장 먼저 만든 공간)으로
update public.sessions
   set space_id = (select id from public.spaces order by created_at limit 1)
 where space_id is null;

alter table public.sessions drop constraint sessions_pkey;
alter table public.sessions add constraint sessions_pkey primary key (space_id, head);

-- 주키 앞 열과 겹치는 0005 인덱스
drop index if exists public.sessions_space_idx;
