"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/app/page.module.css";
import { useT } from "@/lib/i18n";

const TOKEN = /^[A-Za-z0-9_-]+$/;

/** 붙여넣은 링크(…/s/<토큰>…)나 토큰만 → 토큰. 알아볼 수 없으면 null */
export function tokenFromInput(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  const m = v.match(/\/s\/([^/?#\s]+)/);
  const token = m ? decodeSafe(m[1]) : v;
  return token && TOKEN.test(token) ? token : null;
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return "";
  }
}

/** 루트 /: 내 링크로 가라는 안내 + 링크 붙여넣기 칸 → /s/<토큰> */
export function LinkEntry() {
  const t = useT();
  const router = useRouter();
  const [value, setValue] = useState("");
  const [bad, setBad] = useState(false);

  return (
    <form
      className={styles.card}
      onSubmit={(e) => {
        e.preventDefault();
        const token = tokenFromInput(value);
        if (!token) {
          setBad(true);
          return;
        }
        router.push(`/s/${encodeURIComponent(token)}`);
      }}
    >
      <p className={styles.cat} aria-hidden>
        🐱
      </p>
      <h2 className={styles.title}>{t.linkTitle}</h2>
      <p className={styles.muted}>{t.linkSub}</p>
      {bad && <p className={styles.error}>{t.linkBad}</p>}
      <input
        className={styles.pinInput}
        style={{ letterSpacing: "normal", fontSize: 16 }} // PIN 칸 모양을 빌리되 링크는 긴 글이라 간격·크기만 보통으로
        type="text"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder={t.linkPlaceholder}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setBad(false);
        }}
        aria-label={t.linkPlaceholder}
      />
      <button className={styles.primary} type="submit" disabled={!value.trim()}>
        {t.linkOpen}
      </button>
    </form>
  );
}
