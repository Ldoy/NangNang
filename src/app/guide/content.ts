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
      {
        title: "맥에 설치",
        text: "python3 3.9 이상이면 됩니다(의존성 없음). pipx와 npx 중 하나만 고르세요. npx는 Node 18 이상이고, 아직 npm에 올리지 않아 저장소를 받은 폴더에서 패키지를 만들어 씁니다.",
        code: "pipx install 'git+https://github.com/Ldoy/NangNang#subdirectory=mac'\n# 또는 npx (저장소 폴더에서)\ncd npm && npm pack && npx ./nangnang-*.tgz --help",
      },
      {
        title: "내 공간 만들기",
        text: ".env에 NANGNANG_SUPABASE_URL·NANGNANG_SERVICE_KEY·NANGNANG_HEAD_SURFACE를 적고 init. 개인 링크와 PIN은 이때 한 번만 보이니 적어 두세요.",
        code: "nangnang init --auto   # 또는 --pin 1234",
      },
      {
        title: "폰에서 링크 열기",
        text: "받은 링크(/s/…)를 폰에서 열고 PIN을 넣은 뒤 ‘🔔 알림 켜기’. iPhone은 홈 화면에 추가한 뒤 켭니다.",
      },
      {
        title: "맥에서 켜 두기",
        text: "헤드 결재 기록에서 사람에게 넘긴 결재를 폰으로 보내고, 폰에서 고른 답을 헤드 창에 넣습니다.",
        code: "nangnang start --notes <헤드 결재 기록 파일> --head N\nnangnang status\nnangnang stop --head N",
      },
      {
        title: "직접 띄우기",
        text: "내 Supabase에 supabase/migrations를 0001부터 순서대로 적용하고, notify 함수에 VAPID secret을 넣어 배포합니다. Vercel에는 NEXT_PUBLIC_SUPABASE_URL·NEXT_PUBLIC_SUPABASE_ANON_KEY·NEXT_PUBLIC_VAPID_PUBLIC_KEY 3개를 넣습니다.",
        code: "supabase db push\nsupabase secrets set VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=mailto:…\nsupabase functions deploy notify",
      },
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
      {
        title: "Install on your Mac",
        text: "Needs python3 3.9+ (no dependencies). Pick either pipx or npx. npx needs Node 18+; it is not on npm yet, so build the package inside a clone of the repo.",
        code: "pipx install 'git+https://github.com/Ldoy/NangNang#subdirectory=mac'\n# or npx (inside the repo folder)\ncd npm && npm pack && npx ./nangnang-*.tgz --help",
      },
      {
        title: "Create your space",
        text: "Put NANGNANG_SUPABASE_URL, NANGNANG_SERVICE_KEY and NANGNANG_HEAD_SURFACE in .env, then run init. Your personal link and PIN are shown only once, so write them down.",
        code: "nangnang init --auto   # or --pin 1234",
      },
      {
        title: "Open the link on your phone",
        text: "Open the link you got (/s/…) on your phone, enter the PIN and tap ‘🔔 Turn on notifications’. On iPhone, add it to the Home Screen first.",
      },
      {
        title: "Keep it running on your Mac",
        text: "Decisions handed to a human in the head's notes go to your phone, and the answer you pick is typed into the head window.",
        code: "nangnang start --notes <head decision notes file> --head N\nnangnang status\nnangnang stop --head N",
      },
      {
        title: "Host it yourself",
        text: "Apply supabase/migrations to your Supabase in order from 0001, set the VAPID secrets on the notify function and deploy it. In Vercel, set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and NEXT_PUBLIC_VAPID_PUBLIC_KEY.",
        code: "supabase db push\nsupabase secrets set VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=mailto:…\nsupabase functions deploy notify",
      },
    ],
    installNote: "Setup instructions are in the GitHub README.",
    stackTitle: "Stack",
    stack: ["Next.js (App Router)", "Vercel", "Supabase Postgres", "Realtime", "Edge Functions", "Web Push", "python3 stdlib"],
    github: "View on GitHub",
    footer: "Made with 🐾 for Supabase Builder Day",
  },
} as const;
