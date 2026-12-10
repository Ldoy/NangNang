"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import styles from "@/app/page.module.css";
import { isFakeMode, supabase } from "@/lib/supabase";
import { localizeFake, makeFakeDecisions } from "@/lib/fake";
import type { Decision, DecisionStatus } from "@/lib/types";
import { PinGate, clearPin, pinStore } from "./PinGate";
import { PushButton } from "./PushButton";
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

export function DecisionApp() {
  const pin = useSyncExternalStore(pinStore.subscribe, pinStore.get, pinStore.getServer); // null = 서버 렌더
  const urlId = useSyncExternalStore(noopSubscribe, readUrlId, () => null);
  const t = useT();
  const lang = useLang();
  const [decisions, setDecisions] = useState<Decision[]>(() => (isFakeMode ? makeFakeDecisions(lang) : []));
  const [loading, setLoading] = useState(!isFakeMode);
  const [picked, setPicked] = useState<string | null | undefined>(undefined); // undefined = ?id= 따름
  const selectedId = picked === undefined ? urlId : picked;
  const [skipped, setSkipped] = useState<string[]>([]);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<{ id: string; msg: string } | null>(null);

  // 처음 불러오기 + Realtime
  useEffect(() => {
    if (!pin || !supabase) return;
    const client = supabase;
    let alive = true;
    client
      .from("decisions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setErr({ id: "", msg: error.message });
        else setDecisions((data ?? []) as Decision[]);
        setLoading(false);
      });
    const channel = client
      .channel("decisions-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "decisions" }, (payload) => {
        if (payload.eventType === "DELETE") return;
        setDecisions((list) => upsert(list, payload.new as Decision));
      })
      .subscribe();
    return () => {
      alive = false;
      client.removeChannel(channel);
    };
  }, [pin]);

  const shown = useMemo(
    () => (isFakeMode ? decisions.map((d) => localizeFake(d, lang)) : decisions),
    [decisions, lang],
  );

  const pending = useMemo(
    () => shown.filter((d) => d.status === "pending" && !skipped.includes(d.id)),
    [shown, skipped],
  );

  const current = useMemo(() => {
    if (selectedId) {
      const d = shown.find((x) => x.id === selectedId);
      if (d) return d;
    }
    return pending[pending.length - 1] ?? shown[0] ?? null; // 오래된 대기부터
  }, [shown, pending, selectedId]);

  // 고른 게 없으면 추천 선택지가 기본
  const rec = current?.options?.find((o) => o.recommended) ?? current?.options?.[0];
  const choice = current ? (choices[current.id] ?? current.choice ?? rec?.key ?? null) : null;
  const error = err && (err.id === "" || err.id === current?.id) ? err.msg : "";

  const fakeResult = t.fakeResult;
  const fakeAdvance = useCallback((id: string) => {
    const set = (patch: Partial<Decision>) =>
      setDecisions((list) => list.map((d) => (d.id === id ? { ...d, ...patch } : d)));
    setTimeout(() => set({ status: "delivered", delivered_at: new Date().toISOString() }), 2000);
    setTimeout(() => set({ status: "done", result: fakeResult }), 4500);
  }, [fakeResult]);

  async function confirm() {
    if (!current || !choice || !pin) return;
    setSending(true);
    setErr(null);
    try {
      if (!supabase) {
        setDecisions((list) =>
          list.map((d) =>
            d.id === current.id
              ? { ...d, status: "answered", choice, answered_at: new Date().toISOString() }
              : d,
          ),
        );
        fakeAdvance(current.id);
      } else {
        const { error } = await supabase.rpc("answer_decision", {
          p_id: current.id,
          p_choice: choice,
          p_pin: pin,
        });
        if (error) {
          if (/pin/i.test(error.message)) clearPin();
          throw new Error(error.message);
        }
        setDecisions((list) =>
          list.map((d) => (d.id === current.id && d.status === "pending" ? { ...d, status: "answered", choice } : d)),
        );
      }
      setPicked(current.id);
    } catch (e) {
      setErr({ id: current.id, msg: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending(false);
    }
  }

  if (pin === null) return null;
  if (!pin) return <PinGate />;

  return (
    <>
      {isFakeMode && <p className={styles.fakeBadge}>{t.fakeBadge}</p>}

      {loading ? (
        <section className={styles.card}>
          <p className={styles.muted}>{t.loading}</p>
        </section>
      ) : !current ? (
        <section className={styles.card}>
          <p className={styles.cat} aria-hidden>
            😺
          </p>
          <h2 className={styles.title}>{t.emptyTitle}</h2>
          <p className={styles.muted}>{t.emptySub}</p>
        </section>
      ) : (
        <DecisionCard
          t={t}
          d={current}
          choice={choice}
          setChoice={(k) => setChoices((c) => ({ ...c, [current.id]: k }))}
          sending={sending}
          error={error ? errText(t, error) : ""}
          onConfirm={confirm}
          onLater={() => {
            setSkipped((s) => [...s, current.id]);
            setPicked(null);
          }}
        />
      )}

      {pending.filter((d) => d.id !== current?.id).length > 0 && (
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

      <PushButton pin={pin} />
    </>
  );
}

function DecisionCard({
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
  onLater: () => void;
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
                  name="choice"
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
            <button className={styles.ghost} onClick={onLater} disabled={sending}>
              {t.later}
            </button>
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
