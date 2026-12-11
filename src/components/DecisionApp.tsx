"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import styles from "@/app/page.module.css";
import { FAKE_RESULT, makeFakeDecisions, makeFakeSessions, type DemoScene } from "@/lib/fake";
import type { Decision, DecisionStatus } from "@/lib/types";
import { LinkEntry } from "./LinkEntry";
import { SessionFeed, SessionLine } from "./SessionFeed";
import { useLang, useT, type Dict } from "@/lib/i18n";
const STATUS: Record<DecisionStatus, { emoji: string; step: number }> = {
  pending: { emoji: "⏳", step: 0 },
  answered: { emoji: "📨", step: 1 },
  delivered: { emoji: "🐾", step: 2 },
  done: { emoji: "✅", step: 3 },
  expired: { emoji: "💤", step: -1 },
};
const STEPS: DecisionStatus[] = ["pending", "answered", "delivered", "done"];

const noopSubscribe = () => () => {};
function readUrlId(): string | null {
  return new URLSearchParams(window.location.search).get("id");
}

/** ?demo=1 | ?demo=3 → 가짜 장면(캡처용). 0 = 아님(링크 안내) */
function readDemo(): number {
  const v = new URLSearchParams(window.location.search).get("demo");
  return v === "3" ? 3 : v === "1" ? 1 : 0;
}

// 지금 시각(30초마다). 서버 렌더에선 0 → 사전 렌더에 시각이 박히지 않게
let nowCache = 0;
let startedAt = 0;
export const nowStore = {
  subscribe(cb: () => void) {
    const id = setInterval(() => {
      nowCache = Date.now();
      cb();
    }, 30000);
    return () => clearInterval(id);
  },
  get() {
    if (!nowCache) nowCache = startedAt = Date.now();
    return nowCache;
  },
  getServer: () => 0,
};

/**
 * 루트 /: 내 링크(/s/…)로 가라는 안내. ?demo=1·?demo=3이면 가짜 피드(캡처용).
 * 진짜 데이터는 /s/<토큰>에서만 읽는다(공간 RPC) — 여기서는 서버를 부르지 않는다.
 */
export function DecisionApp() {
  const demo = useSyncExternalStore(noopSubscribe, readDemo, () => -1); // -1 = 서버 렌더
  if (demo === -1) return null;
  if (demo === 0) return <LinkEntry />;
  return <DemoFeed scene={demo === 3 ? 3 : 1} />;
}

function DemoFeed({ scene }: { scene: DemoScene }) {
  const urlId = useSyncExternalStore(noopSubscribe, readUrlId, () => null);
  const t = useT();
  const lang = useLang();
  const now = useSyncExternalStore(nowStore.subscribe, nowStore.get, nowStore.getServer);
  const mountedAt = startedAt || now;
  const [fakePatch, setFakePatch] = useState<Record<string, Partial<Decision>>>({});
  const [picked, setPicked] = useState<string | null | undefined>(undefined); // undefined = ?id= 따름
  const selectedId = picked === undefined ? urlId : picked;
  const [skipped, setSkipped] = useState<string[]>([]);
  const [choices, setChoices] = useState<Record<string, string>>({});

  const shown = useMemo(
    () =>
      makeFakeDecisions(lang, scene, mountedAt).map((d) => {
        const p = fakePatch[d.id];
        if (!p) return d;
        return { ...d, ...p, result: p.result ? FAKE_RESULT[lang] : d.result };
      }),
    [lang, scene, mountedAt, fakePatch],
  );

  const shownSessions = useMemo(() => makeFakeSessions(lang, scene, mountedAt), [lang, scene, mountedAt]);

  const pending = useMemo(
    () => shown.filter((d) => d.status === "pending" && !skipped.includes(d.id)),
    [shown, skipped],
  );

  const multi = useMemo(() => new Set(shown.map((d) => d.head ?? "")).size > 1, [shown]);

  const current = useMemo(() => {
    if (selectedId) {
      const d = shown.find((x) => x.id === selectedId);
      if (d) return d;
    }
    return pending[pending.length - 1] ?? shown[0] ?? null; // 오래된 대기부터
  }, [shown, pending, selectedId]);

  const choiceOf = (d: Decision) => {
    const rec = d.options?.find((o) => o.recommended) ?? d.options?.[0];
    return choices[d.id] ?? d.choice ?? rec?.key ?? null;
  };

  const fakeAdvance = useCallback((id: string) => {
    const set = (patch: Partial<Decision>) =>
      setFakePatch((m) => ({ ...m, [id]: { ...m[id], ...patch } }));
    setTimeout(() => set({ status: "delivered", delivered_at: new Date().toISOString() }), 2000);
    setTimeout(() => set({ status: "done", result: "done" }), 4500);
  }, []);

  function confirm(d: Decision) {
    const choice = choiceOf(d);
    if (!choice) return;
    setFakePatch((m) => ({
      ...m,
      [d.id]: { status: "answered", choice, answered_at: new Date().toISOString() },
    }));
    fakeAdvance(d.id);
    if (!multi) setPicked(d.id);
  }

  const cardProps = (d: Decision) => ({
    t,
    d,
    choice: choiceOf(d),
    setChoice: (k: string) => setChoices((c) => ({ ...c, [d.id]: k })),
    sending: false,
    error: "",
    onConfirm: () => confirm(d),
  });

  return (
    <>
      <p className={styles.fakeBadge}>{t.demoBadge}</p>

      {multi ? (
        <SessionFeed
          t={t}
          decisions={shown}
          sessions={shownSessions}
          now={now}
          renderCard={(d, onLater) => <DecisionCard key={d.id} {...cardProps(d)} onLater={onLater} />}
        />
      ) : !current ? (
        <section className={styles.card}>
          <p className={styles.cat} aria-hidden>
            😺
          </p>
          <h2 className={styles.title}>{t.emptyTitle}</h2>
          <p className={styles.muted}>{t.emptySub}</p>
        </section>
      ) : (
        <>
          <SessionLine t={t} head={current.head} sessions={shownSessions} now={now} />
          <DecisionCard
            {...cardProps(current)}
            onLater={() => {
              setSkipped((s) => [...s, current.id]);
              setPicked(null);
            }}
          />
        </>
      )}

      {!multi && pending.filter((d) => d.id !== current?.id).length > 0 && (
        <section className={styles.queue}>
          <h3 className={styles.queueTitle}>{t.queue(pending.length)}</h3>
          {pending
            .filter((d) => d.id !== current?.id)
            .map((d) => (
              <button key={d.id} className={styles.queueItem} onClick={() => setPicked(d.id)}>
                {d.head ? `${t.head(d.head)} · ` : ""}{t.decisionNo}{d.no ?? "?"} {d.title}
              </button>
            ))}
        </section>
      )}
    </>
  );
}

export function DecisionCard({
  t,
  d,
  choice,
  setChoice,
  sending,
  error,
  onConfirm,
  onLater,
}: {
  t: Dict;
  d: Decision;
  choice: string | null;
  setChoice: (k: string) => void;
  sending: boolean;
  error: string;
  onConfirm: () => void;
  onLater?: () => void;
}) {
  const st = STATUS[d.status] ?? STATUS.pending;
  const open = d.status === "pending";
  const chosen = d.options?.find((o) => o.key === d.choice);

  return (
    <section className={styles.card} aria-live="polite">
      <p className={styles.meta}>
        {d.head ? t.head(d.head) : "NangNang"} · {t.decisionNo}{d.no ?? "?"}
        {d.kind ? ` · ${d.kind}` : ""}
      </p>
      <h2 className={styles.title}>{d.title}</h2>

      <dl className={styles.facts}>
        {d.reason && (
          <>
            <dt>{t.reason}</dt>
            <dd>{d.reason}</dd>
          </>
        )}
        {d.tried && (
          <>
            <dt>{t.tried}</dt>
            <dd>{d.tried}</dd>
          </>
        )}
        {d.why && (
          <>
            <dt>{t.why}</dt>
            <dd>{d.why}</dd>
          </>
        )}
      </dl>

      {open ? (
        <>
          <fieldset className={styles.options}>
            <legend className={styles.srOnly}>{t.options}</legend>
            {(d.options ?? []).map((o) => (
              <label key={o.key} className={`${styles.option} ${choice === o.key ? styles.optionOn : ""}`}>
                <input
                  type="radio"
                  name={`choice-${d.id}`}
                  value={o.key}
                  checked={choice === o.key}
                  onChange={() => setChoice(o.key)}
                />
                <span className={styles.optKey}>{o.key}</span>
                <span className={styles.optLabel}>{o.label}</span>
                {o.recommended && <span className={styles.rec}>{t.recommended}</span>}
              </label>
            ))}
          </fieldset>
          {error && <p className={styles.error}>{error}</p>}
          <div className={styles.actions}>
            <button className={styles.primary} onClick={onConfirm} disabled={!choice || sending}>
              {sending ? t.sending : t.confirm(choice ?? "")}
            </button>
            {onLater && (
              <button className={styles.ghost} onClick={onLater} disabled={sending}>
                {t.later}
              </button>
            )}
          </div>
        </>
      ) : (
        <p className={styles.answer}>
          {t.chosen} <strong>{d.choice}</strong> {chosen?.label}
        </p>
      )}

      <ol className={styles.steps} aria-label={t.progress}>
        {STEPS.map((s) => {
          const n = STATUS[s].step;
          const cls = st.step >= n ? styles.stepOn : "";
          return (
            <li key={s} className={`${styles.step} ${cls} ${d.status === s ? styles.stepNow : ""}`}>
              <span aria-hidden>{STATUS[s].emoji}</span> {t.status[s]}
            </li>
          );
        })}
      </ol>
      {d.status === "expired" && <p className={styles.muted}>{t.expired}</p>}
      {d.result && <p className={styles.result}>🐾 {d.result}</p>}
    </section>
  );
}
