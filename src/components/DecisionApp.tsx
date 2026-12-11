"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import styles from "@/app/page.module.css";
import { isFakeMode, supabase } from "@/lib/supabase";
import { FAKE_RESULT, makeFakeDecisions, makeFakeSessions, type DemoScene } from "@/lib/fake";
import type { Decision, DecisionStatus, Session } from "@/lib/types";
import { PinGate, clearPin, pinStore } from "./PinGate";
import { PushButton } from "./PushButton";
import { SessionFeed, SessionLine } from "./SessionFeed";
import { errText, useLang, useT, type Dict } from "@/lib/i18n";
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

function upsert(list: Decision[], row: Decision): Decision[] {
  const i = list.findIndex((d) => d.id === row.id);
  if (i === -1) return [row, ...list];
  const next = list.slice();
  next[i] = { ...next[i], ...row };
  return next;
}

/** ?demo=1 | ?demo=3 → 연결이 있어도 가짜 장면(캡처용). 0 = 아님 */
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

export function DecisionApp() {
  const storedPin = useSyncExternalStore(pinStore.subscribe, pinStore.get, pinStore.getServer); // null = 서버 렌더
  const urlId = useSyncExternalStore(noopSubscribe, readUrlId, () => null);
  const demo = useSyncExternalStore(noopSubscribe, readDemo, () => 0);
  const fake = isFakeMode || demo > 0;
  const scene: DemoScene = demo === 3 ? 3 : 1;
  const client = demo > 0 ? null : supabase;
  const pin = storedPin === null ? null : demo > 0 ? "demo" : storedPin;
  const t = useT();
  const lang = useLang();
  const now = useSyncExternalStore(nowStore.subscribe, nowStore.get, nowStore.getServer);
  const mountedAt = startedAt || now;
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [fakePatch, setFakePatch] = useState<Record<string, Partial<Decision>>>({});
  const [loaded, setLoaded] = useState(false);
  const [picked, setPicked] = useState<string | null | undefined>(undefined); // undefined = ?id= 따름
  const selectedId = picked === undefined ? urlId : picked;
  const [skipped, setSkipped] = useState<string[]>([]);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [err, setErr] = useState<{ id: string; msg: string } | null>(null);

  // 처음 불러오기 + Realtime
  useEffect(() => {
    if (!pin || !client) return;
    let alive = true;
    client
      .from("decisions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setErr({ id: "", msg: error.message });
        else setDecisions((data ?? []) as Decision[]);
        setLoaded(true);
      });
    // sessions(계약 v1.1)는 원격에 없을 수 있음 → 실패하면 조용히 생략
    client
      .from("sessions")
      .select("*")
      .then(({ data, error }) => {
        if (alive && !error) setSessions((data ?? []) as Session[]);
      });
    const channel = client
      .channel("decisions-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "decisions" }, (payload) => {
        if (payload.eventType === "DELETE") return;
        setDecisions((list) => upsert(list, payload.new as Decision));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "sessions" }, (payload) => {
        if (payload.eventType === "DELETE") return;
        const row = payload.new as Session;
        setSessions((list) => [row, ...list.filter((x) => x.head !== row.head)]);
      })
      .subscribe();
    return () => {
      alive = false;
      client.removeChannel(channel);
    };
  }, [pin, client]);

  const shown = useMemo(() => {
    if (!fake) return decisions;
    return makeFakeDecisions(lang, scene, mountedAt).map((d) => {
      const p = fakePatch[d.id];
      if (!p) return d;
      return { ...d, ...p, result: p.result ? FAKE_RESULT[lang] : d.result };
    });
  }, [fake, decisions, lang, scene, mountedAt, fakePatch]);

  const shownSessions = useMemo(
    () => (fake ? makeFakeSessions(lang, scene, mountedAt) : sessions),
    [fake, sessions, lang, scene, mountedAt],
  );

  const pending = useMemo(
    () => shown.filter((d) => d.status === "pending" && !skipped.includes(d.id)),
    [shown, skipped],
  );

  const heads = useMemo(() => {
    const set = new Set<string>();
    shown.forEach((d) => set.add(d.head ?? ""));
    return [...set];
  }, [shown]);
  const multi = heads.length > 1;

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
  const errorOf = (d: Decision) => (err && (err.id === "" || err.id === d.id) ? errText(t, err.msg) : "");

  const fakeAdvance = useCallback((id: string) => {
    const set = (patch: Partial<Decision>) =>
      setFakePatch((m) => ({ ...m, [id]: { ...m[id], ...patch } }));
    setTimeout(() => set({ status: "delivered", delivered_at: new Date().toISOString() }), 2000);
    setTimeout(() => set({ status: "done", result: "done" }), 4500);
  }, []);

  async function confirm(d: Decision) {
    const choice = choiceOf(d);
    if (!choice || !pin) return;
    setSendingId(d.id);
    setErr(null);
    try {
      if (!client) {
        setFakePatch((m) => ({
          ...m,
          [d.id]: { status: "answered", choice, answered_at: new Date().toISOString() },
        }));
        fakeAdvance(d.id);
      } else {
        const { error } = await client.rpc("answer_decision", { p_id: d.id, p_choice: choice, p_pin: pin });
        if (error) {
          if (/pin/i.test(error.message)) clearPin();
          throw new Error(error.message);
        }
        setDecisions((list) =>
          list.map((x) => (x.id === d.id && x.status === "pending" ? { ...x, status: "answered", choice } : x)),
        );
      }
      if (!multi) setPicked(d.id);
    } catch (e) {
      setErr({ id: d.id, msg: e instanceof Error ? e.message : String(e) });
    } finally {
      setSendingId(null);
    }
  }

  if (pin === null) return null;
  if (!pin) return <PinGate />;

  const loading = !fake && !loaded;
  const cardProps = (d: Decision) => ({
    t,
    d,
    choice: choiceOf(d),
    setChoice: (k: string) => setChoices((c) => ({ ...c, [d.id]: k })),
    sending: sendingId === d.id,
    error: errorOf(d),
    onConfirm: () => confirm(d),
  });

  return (
    <>
      {fake && <p className={styles.fakeBadge}>{demo > 0 ? t.demoBadge : t.fakeBadge}</p>}

      {loading ? (
        <section className={styles.card}>
          <p className={styles.muted}>{t.loading}</p>
        </section>
      ) : multi ? (
        <SessionFeed
          t={t}
          decisions={shown}
          sessions={shownSessions}
          now={now}
          renderCard={(d) => <DecisionCard key={d.id} {...cardProps(d)} />}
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

      {demo === 0 && <PushButton pin={pin} />}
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
