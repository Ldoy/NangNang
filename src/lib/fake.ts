import type { Decision } from "./types";
import type { Lang } from "./i18n";

/** Supabase 연결 전 화면 확인용 가짜 결정 (계약 v0 모양) */
export function makeFakeDecisions(lang: Lang = "ko"): Decision[] {
  const en = lang === "en";
  const now = "2026-12-10T11:00:00.000Z";
  return [
    {
      id: "fake-1",
      head: "N",
      no: 7,
      title: en ? "Add dark mode to the decision card too?" : "결정 카드 화면에 다크 모드도 넣을까요?",
      kind: en ? "General" : "일반",
      reason: en ? "The mockup didn't mention dark mode, so I stopped." : "시안에 다크 모드 이야기가 없어 멈췄어요.",
      tried: en ? "Built the screen in the light theme first." : "라이트 테마로 화면을 먼저 만들었어요.",
      why: en ? "The demo is within 60 minutes, so keeping scope small is safer." : "시연이 60분 안이라 범위를 늘리지 않는 게 안전해요.",
      options: [
        { key: "①", label: en ? "Light only (dark after the demo)" : "라이트만 (시연 뒤 다크)", recommended: true },
        { key: "②", label: en ? "Dark mode now too" : "지금 다크 모드도" },
        { key: "③", label: en ? "Hold" : "보류" },
      ],
      status: "pending",
      choice: null,
      answered_at: null,
      delivered_at: null,
      result: null,
      created_at: now,
    },
  ];
}
