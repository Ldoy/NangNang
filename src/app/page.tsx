import Link from "next/link";
import styles from "./page.module.css";
import { DecisionApp } from "@/components/DecisionApp";

export default function Home() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <span className={styles.logo} aria-hidden>
          🐱
        </span>
        <h1 className={styles.brand}>냥냥이 보고합니다.</h1>
        <Link href="/guide" className={styles.guideLink}>
          소개
        </Link>
      </header>
      <DecisionApp />
    </main>
  );
}
