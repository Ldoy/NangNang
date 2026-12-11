"use client";

import { useState } from "react";
import styles from "@/app/page.module.css";
import { useT } from "@/lib/i18n";

/** PIN 입력 카드. 저장은 onSave(공간 링크는 탭 안 sessionStorage) */
export function PinGate({ onSave, sub, error }: { onSave: (pin: string) => void; sub: string; error?: string }) {
  const [pin, setPin] = useState("");
  const t = useT();

  return (
    <form
      className={styles.card}
      onSubmit={(e) => {
        e.preventDefault();
        const v = pin.trim();
        if (!v) return;
        onSave(v);
      }}
    >
      <p className={styles.cat} aria-hidden>
        🐱
      </p>
      <h2 className={styles.title}>{t.pinTitle}</h2>
      <p className={styles.muted}>{sub}</p>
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
