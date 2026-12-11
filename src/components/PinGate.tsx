"use client";

import { useState } from "react";
import styles from "@/app/page.module.css";
import { useT } from "@/lib/i18n";

const PIN_KEY = "nangnang.pin";

export function readPin(): string {
  try {
    return localStorage.getItem(PIN_KEY) ?? "";
  } catch {
    return "";
  }
}

// 저장이 막힌 브라우저에서도 이번 방문 동안은 쓰도록 메모리에도 둠
let memoryPin: string | null = null;
const listeners = new Set<() => void>();

export function savePin(pin: string) {
  memoryPin = pin;
  try {
    localStorage.setItem(PIN_KEY, pin);
  } catch {
    /* noop */
  }
  listeners.forEach((l) => l());
}

export function clearPin() {
  memoryPin = "";
  try {
    localStorage.removeItem(PIN_KEY);
  } catch {
    /* noop */
  }
  listeners.forEach((l) => l());
}

/** useSyncExternalStore용: 서버에선 null, 브라우저에선 저장된 PIN("" = 없음) */
export const pinStore = {
  subscribe(cb: () => void) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  get: (): string => memoryPin ?? readPin(),
  getServer: (): string | null => null,
};

/** onSave가 없으면 이 기기(localStorage)에 저장. sub·error로 문구를 바꿀 수 있음 */
export function PinGate({ onSave, sub, error }: { onSave?: (pin: string) => void; sub?: string; error?: string } = {}) {
  const [pin, setPin] = useState("");
  const t = useT();

  return (
    <form
      className={styles.card}
      onSubmit={(e) => {
        e.preventDefault();
        const v = pin.trim();
        if (!v) return;
        (onSave ?? savePin)(v);
      }}
    >
      <p className={styles.cat} aria-hidden>
        🐱
      </p>
      <h2 className={styles.title}>{t.pinTitle}</h2>
      <p className={styles.muted}>{sub ?? t.pinSub}</p>
      {error && <p className={styles.error}>{error}</p>}
      <input
        className={styles.pinInput}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        placeholder="PIN"
        value={pin}
        onChange={(e) => setPin(e.target.value)}
        aria-label="PIN"
      />
      <button className={styles.primary} type="submit" disabled={!pin.trim()}>
        {t.pinEnter}
      </button>
    </form>
  );
}
