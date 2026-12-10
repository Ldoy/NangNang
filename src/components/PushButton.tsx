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

export function PushButton({ pin }: { pin: string }) {
  const support = useSyncExternalStore(noopSubscribe, readSupport, () => "ok" as const);
  const [own, setState] = useState<State>("idle");
  const [msg, setMsg] = useState("");
  const t = useT();
  const state: State = support !== "ok" && own === "idle" ? support : own;

  useEffect(() => {
    if (readSupport() === "unsupported") return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (sub) setState("on");
      })
      .catch(() => {});
  }, []);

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
