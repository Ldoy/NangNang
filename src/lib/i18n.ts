"use client";

import { useSyncExternalStore } from "react";

export type Lang = "ko" | "en";
const LANG_KEY = "nangnang.lang";
const listeners = new Set<() => void>();
let memoryLang: Lang | null = null;

function readLang(): Lang {
  if (memoryLang) return memoryLang;
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === "ko" || v === "en") return v;
  } catch {
    /* noop */
  }
  return (navigator.language || "ko").toLowerCase().startsWith("ko") ? "ko" : "en";
}

export function setLang(lang: Lang) {
  memoryLang = lang;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* noop */
  }
  document.documentElement.lang = lang;
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

/** 서버 렌더는 ko, 브라우저에선 저장값 → navigator.language */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, readLang, () => "ko" as const);
}

export const DICT = {
  ko: {
    brand: "냥냥이 보고합니다.",
    guide: "소개",
    pinTitle: "처음 한 번만 PIN을 알려 주세요",
    pinSub: "이 기기에 저장돼서 다음부터는 묻지 않아요.",
    pinEnter: "들어가기",
    fakeBadge: "가짜 데이터 모드 · Supabase 연결 전",
    loading: "냥냥이가 결정을 찾는 중…",
    emptyTitle: "지금은 결정할 게 없어요",
    emptySub: "새 결정이 오면 알림으로 불러 드릴게요.",
    queue: (n: number) => `대기 중인 결정 ${n}개`,
    head: (h: string) => `헤드 ${h}`,
    all: "전체",
    recent: (n: number) => `최근 ${n}개`,
    demoBadge: "데모 화면 · 가짜 데이터",
    spacePinSub: "이 탭을 닫으면 다시 물어요.",
    spaceBadLink: "링크가 맞지 않아요. 받은 링크를 다시 열어 주세요.",
    linkTitle: "내 링크로 열어 주세요",
    linkSub: "결정은 받은 개인 링크(/s/…)에서 볼 수 있어요. 링크를 여기에 붙여 넣어도 돼요.",
    linkPlaceholder: "링크 또는 토큰",
    linkOpen: "열기",
    linkBad: "링크를 알아볼 수 없어요. 받은 링크를 그대로 붙여 넣어 주세요.",
    sess: { working: "작업 중", waiting: "결정 기다리는 중", idle: "조용함" } as Record<string, string>,
    quiet: (m: number) => `조용함 ${m}분`,
    decisionNo: "결재#",
    reason: "멈춘 이유",
    tried: "시도한 것",
    why: "추천 이유",
    options: "선택지",
    recommended: "추천",
    sending: "보내는 중…",
    confirm: (k: string) => `${k}로 확정`,
    later: "나중에",
    chosen: "고른 답:",
    progress: "진행 상태",
    expired: "💤 이 결정은 만료됐어요.",
    status: {
      pending: "결정 대기",
      answered: "응답 저장 · 맥 연결 대기",
      delivered: "작업 재개",
      done: "완료",
      expired: "만료",
    },
    fakeResult: "가짜 모드: 헤드가 이어서 진행했어요.",
    push: {
      idle: "🔔 알림 켜기",
      working: "켜는 중…",
      on: "🔔 알림 켜짐",
      unsupported: "이 브라우저는 알림을 못 받아요 (iPhone은 홈 화면에 추가 후)",
      denied: "알림이 막혀 있어요 · 브라우저 설정에서 허용해 주세요",
      error: "🔔 알림 다시 켜기",
    },
    noVapid: "알림 키(VAPID)가 아직 설정되지 않았어요.",
    fakeNoSave: "가짜 데이터 모드라 구독을 저장하지 않았어요.",
    errors: {
      "invalid pin": "PIN이 틀렸어요. 다시 넣어 주세요.",
      "too many attempts": "PIN을 여러 번 틀려서 10분 동안 잠겼어요.",
      "already answered": "이미 다른 답으로 정해졌어요.",
      "invalid token": "링크가 맞지 않아요. 받은 링크를 다시 열어 주세요.",
      "decision not found": "이 공간의 결정이 아니에요.",
      "invalid choice": "없는 선택지예요.",
    } as Record<string, string>,
  },
  en: {
    brand: "NangNang has a decision for you",
    guide: "About",
    pinTitle: "Enter your PIN once",
    pinSub: "It is saved on this device, so we won't ask again.",
    pinEnter: "Enter",
    fakeBadge: "Fake data mode · Supabase not connected",
    loading: "NangNang is looking for decisions…",
    emptyTitle: "Nothing to decide right now",
    emptySub: "We'll notify you when a new decision arrives.",
    queue: (n: number) => `${n} decision${n === 1 ? "" : "s"} waiting`,
    head: (h: string) => `Head ${h}`,
    all: "All",
    recent: (n: number) => `Recent ${n}`,
    demoBadge: "Demo · fake data",
    spacePinSub: "We'll ask again when you close this tab.",
    spaceBadLink: "This link doesn't work. Please open the link you received again.",
    linkTitle: "Open your own link",
    linkSub: "Decisions live at the personal link you received (/s/…). You can also paste it here.",
    linkPlaceholder: "Link or token",
    linkOpen: "Open",
    linkBad: "We can't read that link. Paste the link you received as is.",
    sess: { working: "Working", waiting: "Waiting for you", idle: "Quiet" } as Record<string, string>,
    quiet: (m: number) => `Quiet ${m} min`,
    decisionNo: "Decision #",
    reason: "Why it stopped",
    tried: "What was tried",
    why: "Why recommended",
    options: "Options",
    recommended: "Recommended",
    sending: "Sending…",
    confirm: (k: string) => `Confirm ${k}`,
    later: "Later",
    chosen: "Your answer:",
    progress: "Progress",
    expired: "💤 This decision has expired.",
    status: {
      pending: "Waiting for you",
      answered: "Answer saved · waiting for Mac",
      delivered: "Work resumed",
      done: "Done",
      expired: "Expired",
    },
    fakeResult: "Fake mode: the head carried on.",
    push: {
      idle: "🔔 Turn on notifications",
      working: "Turning on…",
      on: "🔔 Notifications on",
      unsupported: "This browser can't receive notifications (on iPhone, add to Home Screen first)",
      denied: "Notifications are blocked · allow them in browser settings",
      error: "🔔 Try notifications again",
    },
    noVapid: "The notification key (VAPID) isn't set yet.",
    fakeNoSave: "Fake data mode: the subscription wasn't saved.",
    errors: {
      "invalid pin": "Wrong PIN. Please try again.",
      "too many attempts": "Too many wrong PINs. Locked for 10 minutes.",
      "already answered": "This was already answered with a different choice.",
      "invalid token": "This link doesn't work. Please open the link you received again.",
      "decision not found": "This decision isn't in this space.",
      "invalid choice": "That option doesn't exist.",
    } as Record<string, string>,
  },
};

export type Dict = (typeof DICT)["ko"];

export function useT(): Dict {
  return DICT[useLang()];
}

/** 서버 오류 문구를 화면 언어로 (모르는 문구는 그대로) */
export function errText(t: Dict, msg: string): string {
  return t.errors[msg] ?? msg;
}
