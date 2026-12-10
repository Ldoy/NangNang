import styles from "./page.module.css";
import { AppHeader } from "@/components/AppHeader";
import { DecisionApp } from "@/components/DecisionApp";

export default function Home() {
  return (
    <main className={styles.page}>
      <AppHeader />
      <DecisionApp />
    </main>
  );
}
