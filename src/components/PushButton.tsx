"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import styles from "@/app/page.module.css";
import { supabase, vapidPublicKey } from "@/lib/supabase";
import { errText, useT } from "@/lib/i18n";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type State = "idle" | "working" | "on" | "unsupported" | "denied" | "error";

const noopSubscribe = () => () => {};
function readSupport(): "ok" | "unsupported" | "denied" {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission === "denied" ? "denied" : "ok";
}

export type PushKeys = { endpoint: string; p256dh: string; auth: string };

/** save가 있으면 그걸로 구독을 저장(공간 링크), 없으면 옛 전역 RPC */
export function PushButton({ pin, save }: { pin: string; save?: (keys: PushKeys) => Promise<void> }) {
  const support = useSyncExternalStore(noopSubscribe, readSupport, () => "ok" as const);
  const [own, setState] = useState<State>("idle");
  const [msg, setMsg] = useState("");
  const t = useT();
  const state: State = support !== "ok" && own === "idle" ? support : own;

  const custom = !!save;
  useEffect(() => {
    if (readSupport() === "unsupported") return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    // 공간 링크는 기존 구독이 다른 공간(기본 공간)에 붙어 있을 수 있어 '켜짐'으로 보지 않음 → 눌러서 이 공간에 붙임
    if (custom) return;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (sub) setState("on");
      })
      .catch(() => {});
  }, [custom]);

  async function enable() {
    setState("working");
    setMsg("");
    try {
      if (!vapidPublicKey) throw new Error(t.noVapid);
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState("denied");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        }));
      const json = sub.toJSON();
      if (save) {
        await save({ endpoint: json.endpoint ?? "", p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" });
        setState("on");
        return;
      }
      if (!supabase) throw new Error(t.fakeNoSave);
      const { error } = await supabase.rpc("save_push_subscription", {
        p_endpoint: json.endpoint,
        p_p256dh: json.keys?.p256dh,
        p_auth: json.keys?.auth,
        p_pin: pin,
      });
      if (error) throw new Error(error.message);
      setState("on");
    } catch (e) {
      setState("error");
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }

  const label: Record<State, string> = t.push;

  return (
    <div className={styles.pushRow}>
      <button
        className={styles.ghost}
        onClick={enable}
        disabled={state === "working" || state === "on" || state === "unsupported" || state === "denied"}
      >
        {label[state]}
      </button>
      {msg && <p className={styles.error}>{errText(t, msg)}</p>}
    </div>
  );
}
