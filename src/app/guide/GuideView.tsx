import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import styles from "./guide.module.css";
import { CONTENT, type Lang } from "./content";

export function guideMetadata(lang: Lang): Metadata {
  return { title: CONTENT[lang].metaTitle, description: CONTENT[lang].sub };
}

const GITHUB_URL = "https://github.com/Ldoy/NangNang";

/** 데모 캡처 4컷(public/demo). 순서는 CONTENT[lang].shots와 같음 */
const DEMO_SHOTS = [
  { src: "/demo/1-card.png", w: 566, h: 1258 },
  { src: "/demo/2-chosen.png", w: 572, h: 1134 },
  { src: "/demo/3-mac-resume.png", w: 944, h: 332 },
  { src: "/demo/4-done.png", w: 598, h: 1298 },
];

function DemoShots({ title, captions }: { title: string; captions: readonly string[] }) {
  return (
    <ol className={styles.shots} aria-label={title}>
      {DEMO_SHOTS.map((s, i) => (
        <li key={s.src} className={styles.shot}>
          <div className={styles.shotFrame}>
            <Image src={s.src} alt={captions[i]} width={s.w} height={s.h} className={styles.shotImg} />
          </div>
          <p className={styles.shotCaption}>{captions[i]}</p>
        </li>
      ))}
    </ol>
  );
}

export function GuideView({ lang }: { lang: Lang }) {
  const t = CONTENT[lang];
  return (
    <main className={styles.page} lang={lang}>
      <nav className={styles.nav}>
        <Link href="/" className={styles.navLink}>
          {t.back}
        </Link>
        <div className={styles.navRight}>
          <a href={GITHUB_URL} className={styles.navLink} target="_blank" rel="noreferrer">
            GitHub
          </a>
          <div className={styles.langSwitch} role="group" aria-label="Language">
            <Link href="/guide" className={lang === "ko" ? styles.langOn : styles.langOff} aria-current={lang === "ko"}>
              KOR
            </Link>
            <Link
              href="/guide/en"
              className={lang === "en" ? styles.langOn : styles.langOff}
              aria-current={lang === "en"}
            >
              ENG
            </Link>
          </div>
        </div>
      </nav>

      <section className={styles.hero}>
        <p className={styles.heroCat} aria-hidden>
          🐱
        </p>
        <h1 className={styles.heroTitle}>{lang === "ko" ? "냥냥" : "NangNang"}</h1>
        <p className={styles.heroLead}>{t.lead}</p>
        <p className={styles.heroSub}>{t.sub}</p>
        <p className={styles.badge}>{t.badge}</p>
        <DemoShots title={t.shotsTitle} captions={t.shots} />
      </section>

      <section className={styles.section}>
        <h2 className={styles.h2}>{t.problemTitle}</h2>
        <p>{t.problem}</p>
        <h2 className={styles.h2}>{t.solutionTitle}</h2>
        <p>{t.solution}</p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.h2}>{t.flowTitle}</h2>
        <ol className={styles.flow}>
          {t.flow.map((f, i) => (
            <li key={f.title} className={styles.flowItem}>
              <div className={styles.flowBox}>
                <span className={styles.flowEmoji} aria-hidden>
                  {f.emoji}
                </span>
                <strong>{f.title}</strong>
                <span className={styles.flowText}>{f.text}</span>
              </div>
              {i < t.flow.length - 1 && (
                <span className={styles.arrow} aria-hidden>
                  ↓
                </span>
              )}
            </li>
          ))}
        </ol>
      </section>

      <section className={styles.section}>
        <h2 className={styles.h2}>{t.howTitle}</h2>
        <ol className={styles.steps}>
          {t.steps.map((s, i) => (
            <li key={s.title} className={styles.step}>
              <span className={styles.stepNo}>{i + 1}</span>
              <div>
                <strong>{s.title}</strong>
                <p>{s.text}</p>
                {"code" in s && <pre className={styles.code}>{s.code}</pre>}
              </div>
            </li>
          ))}
        </ol>
        <p className={styles.small}>
          <a href={`${GITHUB_URL}#readme`} target="_blank" rel="noreferrer">
            {t.installNote}
          </a>
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.h2}>{t.stackTitle}</h2>
        <ul className={styles.stack}>
          {t.stack.map((s) => (
            <li key={s} className={styles.chip}>
              {s}
            </li>
          ))}
        </ul>
      </section>

      <footer className={styles.footer}>
        <a href={GITHUB_URL} target="_blank" rel="noreferrer" className={styles.ghButton}>
          {t.github}
        </a>
        <p className={styles.small}>{t.footer}</p>
      </footer>
    </main>
  );
}
