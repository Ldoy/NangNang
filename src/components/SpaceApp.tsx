"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useParams } from "next/navigation";
import styles from "@/app/page.module.css";
import { answerSpaceDecision, getSpaceFeed, readSpacePin, saveSpacePush, writeSpacePin, type SpaceFeed } from "@/lib/space";
import { isFakeMode } from "@/lib/supabase";
import type { Decision } from "@/lib/types";
import { errText, useLang, useT } from "@/lib/i18n";
import { DecisionCard, nowStore } from "./DecisionApp";
import { PinGate } from "./PinGate";
import { PushButton } from "./PushButton";
import { SessionFeed } from "./SessionFeed";

const POLL_MS = 20000; // 공간별 비공개 Realtime 전까지는 다시 불러오기로
const noopSubscribe = () => () => {};
const readDemo = () => new URLSearchParams(window.location.search).has("demo");

// 탭 안 PIN(sessionStorage). 서버 렌더에선 null
const pinListeners = new Set<() => void>();
const memoryPin = new Map<string, string>();
const pinSubscribe = (cb: () => void) => {
  pinListeners.add(cb);
  return () => pinListeners.delete(cb);
};
function setSpacePin(token: string, pin: string) {
  memoryPin.set(token, pin);
  writeSpacePin(token, pin);
  pinListeners.forEach((l) => l());
}

const isPinError = (msg: string) => /pin|attempts/i.test(msg);

export function SpaceApp() {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === "string" ? params.token : "";
  const storedPin = useSyncExternalStore(
    pinSubscribe,
    () => memoryPin.get(token) ?? readSpacePin(token),
    () => null,
  );
  const demo = useSyncExternalStore(noopSubscribe, readDemo, () => false);
  const pin = storedPin === null ? null : demo ? "demo" : storedPin; // ?demo는 PIN 없이(캡처용)
  const fake = demo || isFakeMode;
  const t = useT();
  const lang = useLang();
  const now = useSyncExternalStore(nowStore.subscribe, nowStore.get, nowStore.getServer);
  const [loaded, setFeed] = useState<SpaceFeed | null>(null);
  const [fakePatch, setFakePatch] = useState<Record<string, Partial<Decision>>>({});
  const [pinErr, setPinErr] = useState("");
  const [err, setErr] = useState<{ id: string; msg: string } | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);

  useEffect(() => {
    if (!pin || !token) return;
    let alive = true;
    const load = () =>
      getSpaceFeed(token, pin, { demo: fake, lang }).then(
        (f) => {
          if (!alive) return;
          setFeed(f);
          setErr(null);
        },
        (e: Error) => {
          if (!alive) return;
          if (isPinError(e.message)) {
            setPinErr(errText(t, e.message));
            setSpacePin(token, "");
          } else setErr({ id: "", msg: e.message });
        },
      );
    load();
    const id = fake ? undefined : setInterval(load, POLL_MS);
    // 알림을 눌러 이 창으로 돌아오면 바로 다시 불러옴(sw.js가 /s/ 창은 포커스만 함)
    const onFocus = () => {
      if (!fake) load();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [pin, token, fake, lang, t]);

  if (pin === null) return null;
  if (!token) return <p className={styles.error}>{t.spaceBadLink}</p>;
  if (!pin)
    return (
      <PinGate
        sub={t.spacePinSub}
        error={pinErr}
        onSave={(v) => {
          setPinErr("");
          setSpacePin(token, v);
        }}
      />
    );

  const choiceOf = (d: Decision) => {
    const rec = d.options?.find((o) => o.recommended) ?? d.options?.[0];
    return choices[d.id] ?? d.choice ?? rec?.key ?? null;
  };

  // 가짜는 확정한 상태를 따로 들고(언어를 바꿔 다시 불러도 유지), 진짜는 다음 불러오기 전까지만 바로 반영
  const patch = (id: string, p: Partial<Decision>) => {
    if (fake) setFakePatch((m) => ({ ...m, [id]: { ...m[id], ...p } }));
    else setFeed((f) => f && { ...f, decisions: f.decisions.map((d) => (d.id === id ? { ...d, ...p } : d)) });
  };
  const feed =
    loaded && fake
      ? { ...loaded, decisions: loaded.decisions.map((d) => ({ ...d, ...fakePatch[d.id] })) }
      : loaded;

  async function confirm(d: Decision) {
    const choice = choiceOf(d);
    if (!choice || !pin) return;
    setSendingId(d.id);
    setErr(null);
    try {
      await answerSpaceDecision(token, pin, d.id, choice, { demo: fake });
      patch(d.id, { status: "answered", choice, answered_at: new Date().toISOString() });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (isPinError(msg)) {
        setPinErr(errText(t, msg));
        setSpacePin(token, "");
      } else setErr({ id: d.id, msg });
    } finally {
      setSendingId(null);
    }
  }

  return (
    <>
      {fake && <p className={styles.fakeBadge}>{demo ? t.demoBadge : t.fakeBadge}</p>}
      {err?.id === "" && <p className={styles.error}>{errText(t, err.msg)}</p>}
      {!feed ? (
        <section className={styles.card}>
          <p className={styles.muted}>{t.loading}</p>
        </section>
      ) : feed.decisions.length === 0 ? (
        <section className={styles.card}>
          <p className={styles.cat} aria-hidden>
            😺
          </p>
          <h2 className={styles.title}>{t.emptyTitle}</h2>
          <p className={styles.muted}>{t.emptySub}</p>
        </section>
      ) : (
        <SessionFeed
          t={t}
          decisions={feed.decisions}
          sessions={feed.sessions}
          now={now}
          renderCard={(d) => (
            <DecisionCard
              key={d.id}
              t={t}
              d={d}
              choice={choiceOf(d)}
              setChoice={(k) => setChoices((c) => ({ ...c, [d.id]: k }))}
              sending={sendingId === d.id}
              error={err?.id === d.id ? errText(t, err.msg) : ""}
              onConfirm={() => confirm(d)}
            />
          )}
        />
      )}
      <PushButton
        pin={pin}
        save={async (keys) => {
          if ((await saveSpacePush(token, pin, keys, { demo: fake })) === "fake") throw new Error(t.fakeNoSave);
        }}
      />
    </>
  );
}
