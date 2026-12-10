import type { Metadata } from "next";
import Link from "next/link";
import styles from "./guide.module.css";

export const metadata: Metadata = {
  title: "냥냥 소개",
  description: "헤드 세션 결재를 폰 카드로, 답하면 맥 작업이 이어집니다.",
};

/** 데모 영상 주소. YouTube 주소(embed)나 mp4 경로 하나만 넣으면 됨. 비어 있으면 자리 표시 */
const DEMO_VIDEO_URL = "";
const GITHUB_URL = "https://github.com/Ldoy/NangNang";

function DemoVideo() {
  if (!DEMO_VIDEO_URL) {
    return (
      <div className={styles.videoSlot} aria-label="데모 영상 자리">
        <span aria-hidden>🎬</span>
        <p>데모 영상이 곧 올라와요</p>
      </div>
    );
  }
  if (/youtube\.com|youtu\.be/.test(DEMO_VIDEO_URL)) {
    return (
      <iframe
        className={styles.video}
        src={DEMO_VIDEO_URL}
        title="냥냥 데모 영상"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    );
  }
  return <video className={styles.video} src={DEMO_VIDEO_URL} controls playsInline />;
}

const FLOW = [
  { emoji: "💻", title: "맥 헤드 세션", text: "사람이 정해야 할 결재가 생기면 report" },
  { emoji: "🗄️", title: "Supabase", text: "decisions에 저장 · Edge Function이 푸시" },
  { emoji: "📱", title: "폰 알림", text: "🐱 냥냥이 보고합니다." },
  { emoji: "👆", title: "카드에서 선택", text: "추천이 기본 · 확정 한 번" },
  { emoji: "🐾", title: "맥 작업 재개", text: "watch가 답을 헤드 창에 넣음" },
];

const STACK = [
  "Next.js (App Router)",
  "Vercel",
  "Supabase Postgres",
  "Realtime",
  "Edge Functions",
  "Web Push",
  "python3 표준 라이브러리",
];

export default function GuidePage() {
  return (
    <main className={styles.page}>
      <nav className={styles.nav}>
        <Link href="/" className={styles.navLink}>
          ← 결정 카드로
        </Link>
        <a href={GITHUB_URL} className={styles.navLink} target="_blank" rel="noreferrer">
          GitHub
        </a>
      </nav>

      <section className={styles.hero}>
        <p className={styles.heroCat} aria-hidden>
          🐱
        </p>
        <h1 className={styles.heroTitle}>냥냥</h1>
        <p className={styles.heroLead}>헤드 세션 결재를 폰 카드로, 답하면 맥 작업이 이어진다.</p>
        <p className={styles.badge}>Supabase 빌더데이 출품작</p>
        <DemoVideo />
      </section>

      <section className={styles.section}>
        <h2 className={styles.h2}>문제</h2>
        <p>
          AI 개발 세션을 여러 개 돌리면, 사람이 정해야 하는 순간마다 작업이 멈춥니다. 그 순간을 놓치면 맥 앞에
          돌아올 때까지 아무것도 진행되지 않아요.
        </p>
        <h2 className={styles.h2}>해결</h2>
        <p>
          사람이 판단해야 할 때만 고양이가 폰으로 보고합니다. 카드에서 하나 고르면 그 답이 맥의 원래 세션에 바로
          들어가 작업이 이어집니다.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.h2}>흐름</h2>
        <ol className={styles.flow}>
          {FLOW.map((f, i) => (
            <li key={f.title} className={styles.flowItem}>
              <div className={styles.flowBox}>
                <span className={styles.flowEmoji} aria-hidden>
                  {f.emoji}
                </span>
                <strong>{f.title}</strong>
                <span className={styles.flowText}>{f.text}</span>
              </div>
              {i < FLOW.length - 1 && (
                <span className={styles.arrow} aria-hidden>
                  ↓
                </span>
              )}
            </li>
          ))}
        </ol>
      </section>

      <section className={styles.section}>
        <h2 className={styles.h2}>사용법</h2>
        <ol className={styles.steps}>
          <li className={styles.step}>
            <span className={styles.stepNo}>1</span>
            <div>
              <strong>폰</strong>
              <p>이 사이트를 홈 화면에 추가하고, PIN을 한 번 입력한 뒤 ‘알림 켜기’를 누릅니다.</p>
            </div>
          </li>
          <li className={styles.step}>
            <span className={styles.stepNo}>2</span>
            <div>
              <strong>맥</strong>
              <pre className={styles.code}>
                {`python3 mac/nangnang.py report <notes파일> <결재번호>
python3 mac/nangnang.py watch`}
              </pre>
            </div>
          </li>
          <li className={styles.step}>
            <span className={styles.stepNo}>3</span>
            <div>
              <strong>답하면 이어짐</strong>
              <p>폰 카드에서 확정하면 watch가 헤드 창에 답을 넣고, 결과 한 줄이 폰에 돌아옵니다.</p>
            </div>
          </li>
        </ol>
      </section>

      <section className={styles.section}>
        <h2 className={styles.h2}>구성</h2>
        <ul className={styles.stack}>
          {STACK.map((s) => (
            <li key={s} className={styles.chip}>
              {s}
            </li>
          ))}
        </ul>
      </section>

      <footer className={styles.footer}>
        <a href={GITHUB_URL} target="_blank" rel="noreferrer" className={styles.ghButton}>
          GitHub에서 보기
        </a>
        <p className={styles.small}>Made with 🐾 for Supabase 빌더데이</p>
      </footer>
    </main>
  );
}
