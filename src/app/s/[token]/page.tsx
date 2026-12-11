import { Suspense } from "react";
import styles from "../../page.module.css";
import { AppHeader } from "@/components/AppHeader";
import { SpaceApp } from "@/components/SpaceApp";

/** v1.2 개인 링크: /s/<토큰> → PIN → 그 공간의 세션·결정만 */
export default function SpacePage() {
  return (
    <main className={styles.page}>
      <AppHeader />
      <Suspense fallback={null}>
        <SpaceApp />
      </Suspense>
    </main>
  );
}
