import type { Decision, DecisionOption, Session } from "./types";
import type { Lang } from "./i18n";

export type DemoScene = 1 | 3;

type L = { ko: string; en: string };
type Seed = {
  id: string;
  head: string;
  no: number;
  title: L;
  kind: L;
  reason: L;
  tried: L;
  why: L;
  options: { key: string; label: L; recommended?: boolean }[];
  status?: Decision["status"];
  choice?: string;
  ago: number; // 분 전
};

const GENERAL: L = { ko: "일반", en: "General" };
const HOLD = (key: string) => ({ key, label: { ko: "보류", en: "Hold" } });

const N7: Seed = {
  id: "fake-1",
  head: "N",
  no: 7,
  title: { ko: "결정 카드 화면에 다크 모드도 넣을까요?", en: "Add dark mode to the decision card too?" },
  kind: GENERAL,
  reason: { ko: "시안에 다크 모드 이야기가 없어 멈췄어요.", en: "The mockup didn't mention dark mode, so I stopped." },
  tried: { ko: "라이트 테마로 화면을 먼저 만들었어요.", en: "Built the screen in the light theme first." },
  why: { ko: "시연이 60분 안이라 범위를 늘리지 않는 게 안전해요.", en: "The demo is within 60 minutes, so keeping scope small is safer." },
  options: [
    { key: "①", label: { ko: "라이트만 (시연 뒤 다크)", en: "Light only (dark after the demo)" }, recommended: true },
    { key: "②", label: { ko: "지금 다크 모드도", en: "Dark mode now too" } },
    HOLD("③"),
  ],
  ago: 3,
};

const MORE: Seed[] = [
  {
    id: "fake-2",
    head: "A",
    no: 12,
    title: { ko: "결제 실패 알림을 메일로도 보낼까요?", en: "Send payment-failure alerts by email too?" },
    kind: GENERAL,
    reason: { ko: "계획에는 앱 알림만 있어 멈췄어요.", en: "The plan only mentions in-app alerts, so I stopped." },
    tried: { ko: "앱 알림은 시험 모드로 만들었어요.", en: "Built in-app alerts in test mode." },
    why: { ko: "메일은 발송 설정이 필요해 다음 스토리가 안전해요.", en: "Email needs sender setup, so a later story is safer." },
    options: [
      { key: "①", label: { ko: "앱 알림만 (메일은 다음)", en: "In-app only (email later)" }, recommended: true },
      { key: "②", label: { ko: "메일도 지금", en: "Email now too" } },
      HOLD("③"),
    ],
    ago: 8,
  },
  {
    id: "fake-3",
    head: "A",
    no: 13,
    title: { ko: "환불 버튼을 관리자만 보이게 할까요?", en: "Show the refund button to admins only?" },
    kind: GENERAL,
    reason: { ko: "권한 기준이 정해지지 않았어요.", en: "The permission rule isn't decided yet." },
    tried: { ko: "버튼과 확인 창을 만들었어요.", en: "Built the button and confirm dialog." },
    why: { ko: "실수로 환불하는 일을 막을 수 있어요.", en: "Prevents accidental refunds." },
    options: [
      { key: "①", label: { ko: "관리자만", en: "Admins only" }, recommended: true },
      { key: "②", label: { ko: "모든 직원", en: "All staff" } },
    ],
    ago: 5,
  },
  {
    id: "fake-4",
    head: "B",
    no: 4,
    title: { ko: "온보딩 문구를 짧은 안으로 갈까요?", en: "Go with the shorter onboarding copy?" },
    kind: GENERAL,
    reason: { ko: "시안이 두 개라 골라야 해요.", en: "There are two drafts to choose from." },
    tried: { ko: "두 안을 모두 화면에 넣어 봤어요.", en: "Tried both drafts on screen." },
    why: { ko: "짧은 안이 첫 화면에 다 들어가요.", en: "The short one fits the first screen." },
    options: [
      { key: "①", label: { ko: "짧은 안", en: "Short copy" }, recommended: true },
      { key: "②", label: { ko: "긴 안", en: "Long copy" } },
    ],
    status: "done",
    choice: "①",
    ago: 40,
  },
];

const BASE = Date.parse("2026-12-10T11:00:00.000Z");
const iso = (agoMin: number, now: number) => new Date(now - agoMin * 60000).toISOString();

function build(s: Seed, lang: Lang, now: number): Decision {
  const done = s.status === "done";
  return {
    id: s.id,
    head: s.head,
    no: s.no,
    title: s.title[lang],
    kind: s.kind[lang],
    reason: s.reason[lang],
    tried: s.tried[lang],
    why: s.why[lang],
    options: s.options.map((o): DecisionOption => ({ key: o.key, label: o.label[lang], recommended: o.recommended })),
    status: s.status ?? "pending",
    choice: s.choice ?? null,
    answered_at: done ? iso(s.ago - 1, now) : null,
    delivered_at: done ? iso(s.ago - 1, now) : null,
    result: done ? FAKE_RESULT[lang] : null,
    created_at: iso(s.ago, now),
  };
}

/** Supabase 연결 전·?demo= 화면 확인용 가짜 결정 (계약 v0 모양). 글자는 lang으로 */
export function makeFakeDecisions(lang: Lang = "ko", scene: DemoScene = 1, now = BASE): Decision[] {
  const seeds = scene === 3 ? [N7, ...MORE] : [N7];
  return seeds.map((s) => build(s, lang, now));
}

const SESS: { head: string; project: L; state: Session["state"]; ago: number }[] = [
  { head: "N", project: { ko: "냥냥", en: "NangNang" }, state: "waiting", ago: 0 },
  { head: "A", project: { ko: "가게 결제", en: "Shop payments" }, state: "waiting", ago: 1 },
  { head: "B", project: { ko: "온보딩", en: "Onboarding" }, state: "idle", ago: 12 },
];

export function makeFakeSessions(lang: Lang, scene: DemoScene, now: number): Session[] {
  return SESS.slice(0, scene === 3 ? 3 : 1).map((s) => ({
    head: s.head,
    project: s.project[lang],
    description: null,
    state: s.state,
    last_seen: iso(s.ago, now),
  }));
}

export const FAKE_RESULT: Record<Lang, string> = {
  ko: "가짜 모드: 헤드가 이어서 진행했어요.",
  en: "Fake mode: the head session carried on.",
};
