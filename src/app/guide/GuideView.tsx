import type { Metadata } from "next";
import Link from "next/link";
import styles from "./guide.module.css";
import { CONTENT, type Lang } from "./content";

export function guideMetadata(lang: Lang): Metadata {
  return { title: CONTENT[lang].metaTitle, description: CONTENT[lang].sub };
}

/** 데모 영상 주소. YouTube 주소(embed)나 mp4 경로 하나만 넣으면 됨. 비어 있으면 자리 표시 */
const DEMO_VIDEO_URL = "";
const GITHUB_URL = "https://github.com/Ldoy/NangNang";

function DemoVideo({ soon }: { soon: string }) {
  if (!DEMO_VIDEO_URL) {
    return (
      <div className={styles.videoSlot} aria-label="데모 영상 자리">
        <span aria-hidden>🎬</span>
        <p>{soon}</p>
      </div>
    );
  }
  if (/youtube\.com|youtu\.be/.test(DEMO_VIDEO_URL)) {
    return (
      <iframe
        className={styles.video}
        src={DEMO_VIDEO_URL}
        title="NangNang demo"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    );
  }
  return <video className={styles.video} src={DEMO_VIDEO_URL} controls playsInline />;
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
        <DemoVideo soon={t.videoSoon} />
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
                {"code" in s ? <pre className={styles.code}>{s.code}</pre> : <p>{s.text}</p>}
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
