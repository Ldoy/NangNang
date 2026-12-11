"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useParams } from "next/navigation";
import styles from "@/app/page.module.css";
import {
  answerSpaceDecision,
  getSpaceFeed,
  readSpacePin,
  saveSpacePush,
  subscribeSpace,
  writeSpacePin,
  type SpaceFeed,
} from "@/lib/space";
import { isFakeMode } from "@/lib/supabase";
import type { Decision } from "@/lib/types";
import { errText, useLang, useT } from "@/lib/i18n";
import { DecisionCard, nowStore } from "./DecisionApp";
import { PinGate } from "./PinGate";
import { PushButton } from "./PushButton";
import { SessionFeed } from "./SessionFeed";

const POLL_MS = 20000; // 신호 구독이 없거나 실패했을 때
const POLL_LIVE_MS = 60000; // 신호를 받는 동안(놓친 신호 대비)
const SIGNAL_BATCH_MS = 1000; // 연속 신호는 1초 묶어 한 번만 다시 읽음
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
  const [live, setLive] = useState(false);
  const loadRef = useRef<() => void>(() => {});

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
    loadRef.current = load;
    load();
    // 알림을 눌러 이 창으로 돌아오면 바로 다시 불러옴(sw.js가 /s/ 창은 포커스만 함)
    const onFocus = () => {
      if (!fake) load();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      loadRef.current = () => {}; // PIN이 바뀌면 옛 PIN으로 다시 부르지 않게
      window.removeEventListener("focus", onFocus);
    };
  }, [pin, token, fake, lang, t]);

  // 폴링: 신호를 받는 동안 60초, 아니면 20초. 가짜는 폴링 없음
  useEffect(() => {
    if (!pin || !token || fake) return;
    const id = setInterval(() => loadRef.current(), live ? POLL_LIVE_MS : POLL_MS);
    return () => clearInterval(id);
  }, [pin, token, fake, live]);

  // 공간 신호 구독(피드에 channel이 있을 때만). 페이지를 떠나거나 PIN·채널이 바뀌면 해제
  const channel = loaded?.channel;
  useEffect(() => {
    if (!pin || !token || !channel) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onChanged = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        loadRef.current();
      }, SIGNAL_BATCH_MS);
    };
    const stop = subscribeSpace(token, pin, channel, onChanged, setLive, { demo: fake });
    return () => {
      stop();
      clearTimeout(timer);
      setLive(false);
    };
  }, [pin, token, channel, fake]);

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
          renderCard={(d, onLater) => (
            <DecisionCard
              key={d.id}
              t={t}
              d={d}
              choice={choiceOf(d)}
              setChoice={(k) => setChoices((c) => ({ ...c, [d.id]: k }))}
              sending={sendingId === d.id}
              error={err?.id === d.id ? errText(t, err.msg) : ""}
              onConfirm={() => confirm(d)}
              onLater={onLater}
            />
          )}
        />
      )}
      <PushButton
        save={async (keys) => {
          let saved;
          try {
            saved = await saveSpacePush(token, pin, keys, { demo: fake });
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            // PIN이 틀렸거나 잠김: 탭의 PIN을 지우고 PIN 입력 화면으로(피드·확정과 같은 방식)
            if (isPinError(msg)) {
              setPinErr(errText(t, msg));
              setSpacePin(token, "");
            }
            throw e;
          }
          if (saved === "fake") throw new Error(t.fakeNoSave);
        }}
      />
    </>
  );
}
