"use client";

import Link from "next/link";
import styles from "@/app/page.module.css";
import { useLang, useT } from "@/lib/i18n";
import { LangToggle } from "./LangToggle";

export function AppHeader() {
  const t = useT();
  const lang = useLang();
  return (
    <header className={styles.header}>
      <span className={styles.logo} aria-hidden>
        🐱
      </span>
      <h1 className={styles.brand}>{t.brand}</h1>
      <Link href={lang === "en" ? "/guide/en" : "/guide"} className={styles.guideLink}>
        {t.guide}
      </Link>
      <LangToggle />
    </header>
  );
}
