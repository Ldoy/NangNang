export type Lang = "ko" | "en";

export const CONTENT = {
  ko: {
    metaTitle: "냥냥 소개",
    back: "← 결정 카드로",
    lead: "Seamless work flow를 만들어보세요.",
    sub: "헤드 세션 결재를 폰 카드로, 답하면 맥 작업이 이어집니다.",
    badge: "Supabase 빌더데이 출품작",
    shotsTitle: "데모",
    shots: [
      "① 폰에 결정 카드 도착",
      "② 추천안으로 확정",
      "③ 맥 헤드 세션이 그 답으로 바로 재개",
      "④ 머지·배포 끝, 결과 한 줄이 폰에",
    ],
    problemTitle: "문제",
    problem:
      "AI 개발 세션을 여러 개 돌리면, 사람이 정해야 하는 순간마다 작업이 멈춥니다. 그 순간을 놓치면 맥 앞에 돌아올 때까지 아무것도 진행되지 않아요.",
    solutionTitle: "해결",
    solution:
      "사람이 판단해야 할 때만 고양이가 폰으로 보고합니다. 카드에서 하나 고르면 그 답이 맥의 원래 세션에 바로 들어가 작업이 이어집니다.",
    flowTitle: "흐름",
    flow: [
      { emoji: "💻", title: "맥 헤드 세션", text: "사람이 정해야 할 결재가 생기면 report" },
      { emoji: "🗄️", title: "Supabase", text: "decisions에 저장 · Edge Function이 푸시" },
      { emoji: "📱", title: "폰 알림", text: "🐱 냥냥이 보고합니다." },
      { emoji: "👆", title: "카드에서 선택", text: "추천이 기본 · 확정 한 번" },
      { emoji: "🐾", title: "맥 작업 재개", text: "watch가 답을 헤드 창에 넣음" },
    ],
    howTitle: "사용법",
    steps: [
      { title: "폰", text: "이 사이트를 홈 화면에 추가하고, PIN을 한 번 입력한 뒤 ‘알림 켜기’를 누릅니다." },
      { title: "맥", code: "python3 mac/nangnang.py report <notes파일> <결재번호>\npython3 mac/nangnang.py watch" },
      { title: "답하면 이어짐", text: "폰 카드에서 확정하면 watch가 헤드 창에 답을 넣고, 결과 한 줄이 폰에 돌아옵니다." },
    ],
    installNote: "설치 방법은 GitHub README에 있어요.",
    stackTitle: "구성",
    stack: ["Next.js (App Router)", "Vercel", "Supabase Postgres", "Realtime", "Edge Functions", "Web Push", "python3 표준 라이브러리"],
    github: "GitHub에서 보기",
    footer: "Made with 🐾 for Supabase 빌더데이",
  },
  en: {
    metaTitle: "About NangNang",
    back: "← Decision card",
    lead: "Build a seamless workflow.",
    sub: "Your head session's decisions arrive as phone cards — answer, and work resumes on your Mac.",
    badge: "Built for Supabase Builder Day",
    shotsTitle: "Demo",
    shots: [
      "① Decision card lands on the phone",
      "② Confirm the recommended option",
      "③ The Mac head session resumes with that answer",
      "④ Merged & deployed — result line back on the phone",
    ],
    problemTitle: "Problem",
    problem:
      "When you run several AI coding sessions at once, each one stalls whenever a human has to decide. Miss that moment and nothing moves until you are back at your Mac.",
    solutionTitle: "Solution",
    solution:
      "A cat reports to your phone only when a human call is needed. Pick an option on the card and the answer goes straight into the original Mac session, so the work keeps going.",
    flowTitle: "How it flows",
    flow: [
      { emoji: "💻", title: "Mac head session", text: "Hits a decision → report" },
      { emoji: "🗄️", title: "Supabase", text: "Saved to decisions · Edge Function pushes" },
      { emoji: "📱", title: "Phone alert", text: "🐱 NangNang reporting." },
      { emoji: "👆", title: "Pick on the card", text: "Recommended by default · one tap" },
      { emoji: "🐾", title: "Mac resumes", text: "watch types the answer into the head" },
    ],
    howTitle: "How to use",
    steps: [
      { title: "Phone", text: "Add this site to your home screen, enter the PIN once, then tap “Enable notifications”." },
      { title: "Mac", code: "python3 mac/nangnang.py report <notes-file> <decision-no>\npython3 mac/nangnang.py watch" },
      { title: "Answer, and it resumes", text: "Confirm on the card, watch types it into the head window, and a one-line result comes back to your phone." },
    ],
    installNote: "Setup instructions are in the GitHub README.",
    stackTitle: "Stack",
    stack: ["Next.js (App Router)", "Vercel", "Supabase Postgres", "Realtime", "Edge Functions", "Web Push", "python3 stdlib"],
    github: "View on GitHub",
    footer: "Made with 🐾 for Supabase Builder Day",
  },
} as const;
