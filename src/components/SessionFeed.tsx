"use client";

import { useState, type ReactNode } from "react";
import styles from "@/app/page.module.css";
import type { Dict } from "@/lib/i18n";
import type { Decision, Session } from "@/lib/types";

const QUIET_MS = 5 * 60000; // 계약 v1.1: last_seen이 5분 넘으면 state와 상관없이 조용함

function sessionStatus(t: Dict, s: Session | undefined, now: number): { text: string; state: string } | null {
  if (!s) return null;
  const gap = now - Date.parse(s.last_seen);
  if (gap > QUIET_MS) return { text: t.quiet(Math.floor(gap / 60000)), state: "idle" };
  return { text: t.sess[s.state] ?? s.state, state: s.state };
}

/** 헤드 이름 · 프로젝트 · 상태 한 줄 (sessions가 없으면 이름만) */
export function SessionLine({
  t,
  head,
  sessions,
  now,
  pending,
}: {
  t: Dict;
  head: string | null;
  sessions: Session[];
  now: number;
  pending?: number;
}) {
  const s = head ? sessions.find((x) => x.head === head) : undefined;
  const st = sessionStatus(t, s, now);
  return (
    <p className={styles.sessLine}>
      <strong>{head ? t.head(head) : "NangNang"}</strong>
      {s?.project ? <span className={styles.muted}> · {s.project}</span> : null}
      {st && (
        <span className={`${styles.sessState} ${styles[`st_${st.state}`] ?? ""}`}>{st.text}</span>
      )}
      {pending ? <span className={styles.badge}>{pending}</span> : null}
    </p>
  );
}

type Group = { head: string; open: Decision[]; past: Decision[]; waiting: number };
const isPast = (d: Decision) => d.status === "done" || d.status === "expired";

export function SessionFeed({
  t,
  decisions,
  sessions,
  now,
  renderCard,
}: {
  t: Dict;
  decisions: Decision[];
  sessions: Session[];
  now: number;
  renderCard: (d: Decision, onLater: () => void) => ReactNode;
}) {
  const [filter, setFilter] = useState<string | null>(null);
  // '나중에' 누른 카드 id(누른 순서). 그 헤드 묶음의 맨 뒤로만 옮기고 서버는 바꾸지 않음
  const [later, setLater] = useState<string[]>([]);
  const putLater = (id: string) => setLater((l) => [...l.filter((x) => x !== id), id]);

  const map = new Map<string, Group>();
  for (const d of decisions) {
    const h = d.head ?? "";
    const g = map.get(h) ?? { head: h, open: [], past: [], waiting: 0 };
    (isPast(d) ? g.past : g.open).push(d); // 답했지만 아직 안 끝난 건 진행이 보이게 위에 둠
    if (d.status === "pending") g.waiting++;
    map.set(h, g);
  }
  const byOld = (a: Decision, b: Decision) => a.created_at.localeCompare(b.created_at);
  const byNew = (a: Decision, b: Decision) => b.created_at.localeCompare(a.created_at);
  const laterRank = (d: Decision) => later.indexOf(d.id); // -1 = 안 미룸
  const byOldLater = (a: Decision, b: Decision) => laterRank(a) - laterRank(b) || byOld(a, b);
  // 대기 있는 헤드가 위, 그다음 이름순
  const groups = [...map.values()]
    .map((g) => ({ ...g, open: g.open.sort(byOldLater), past: g.past.sort(byNew) }))
    .sort((a, b) => b.waiting - a.waiting || a.head.localeCompare(b.head));
  const total = groups.reduce((n, g) => n + g.waiting, 0);
  const visible = filter === null ? groups : groups.filter((g) => g.head === filter);

  return (
    <>
      <nav className={styles.chips} aria-label="heads">
        <button
          className={`${styles.chip} ${filter === null ? styles.chipOn : ""}`}
          onClick={() => setFilter(null)}
        >
          {t.all}
          {total > 0 && <span className={styles.badge}>{total}</span>}
        </button>
        {groups.map((g) => (
          <button
            key={g.head}
            className={`${styles.chip} ${filter === g.head ? styles.chipOn : ""}`}
            onClick={() => setFilter(g.head)}
          >
            {g.head || "—"}
            {g.waiting > 0 && <span className={styles.badge}>{g.waiting}</span>}
          </button>
        ))}
      </nav>

      {visible.map((g) => (
        <section key={g.head} className={styles.headSection}>
          <SessionLine t={t} head={g.head || null} sessions={sessions} now={now} pending={g.waiting} />
          {g.open.map((d) => renderCard(d, () => putLater(d.id)))}
          {g.past.length > 0 && (
            <details className={styles.recent}>
              <summary>{t.recent(g.past.length)}</summary>
              {g.past.map((d) => renderCard(d, () => putLater(d.id)))}
            </details>
          )}
        </section>
      ))}
    </>
  );
}
