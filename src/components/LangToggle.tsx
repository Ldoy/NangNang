"use client";

import { useEffect } from "react";
import styles from "@/app/page.module.css";
import { setLang, useLang } from "@/lib/i18n";

export function LangToggle() {
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    <div className={styles.langSwitch} role="group" aria-label="Language">
      <button type="button" className={lang === "ko" ? styles.langOn : styles.langOff} aria-pressed={lang === "ko"} onClick={() => setLang("ko")}>
        KOR
      </button>
      <button type="button" className={lang === "en" ? styles.langOn : styles.langOff} aria-pressed={lang === "en"} onClick={() => setLang("en")}>
        ENG
      </button>
    </div>
  );
}
