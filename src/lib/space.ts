import { supabase } from "./supabase";
import { makeFakeDecisions, makeFakeSessions } from "./fake";
import type { Lang } from "./i18n";
import type { Decision, Session } from "./types";

/**
 * v1.2 개인 공간(space) RPC 인터페이스 — 서버 호출은 이 파일에만 둔다.
 * 인자 이름은 가정(N2 마이그레이션 0005 PR이 나오면 여기만 맞춤).
 *   get_space_feed(p_token, p_pin) → { sessions, decisions }
 *   answer_decision(p_token, p_pin, p_id, p_choice)  (token 받는 새 판)
 */
export type SpaceFeed = { sessions: Session[]; decisions: Decision[] };

export async function getSpaceFeed(token: string, pin: string, opts: { demo: boolean; lang: Lang }): Promise<SpaceFeed> {
  if (opts.demo || !supabase) {
    const now = Date.now();
    return { sessions: makeFakeSessions(opts.lang, 3, now), decisions: makeFakeDecisions(opts.lang, 3, now) };
  }
  const { data, error } = await supabase.rpc("get_space_feed", { p_token: token, p_pin: pin });
  if (error) throw new Error(error.message);
  const feed = (data ?? {}) as Partial<SpaceFeed>;
  return { sessions: feed.sessions ?? [], decisions: feed.decisions ?? [] };
}

export async function answerSpaceDecision(
  token: string,
  pin: string,
  id: string,
  choice: string,
  opts: { demo: boolean },
): Promise<void> {
  if (opts.demo || !supabase) return;
  const { error } = await supabase.rpc("answer_decision", { p_token: token, p_pin: pin, p_id: id, p_choice: choice });
  if (error) throw new Error(error.message);
}

/** PIN은 이 탭에만(sessionStorage) — 공간 링크는 남의 기기에서 열 수도 있어서 */
const pinKey = (token: string) => `nangnang.space-pin.${token}`;

export function readSpacePin(token: string): string {
  try {
    return sessionStorage.getItem(pinKey(token)) ?? "";
  } catch {
    return "";
  }
}

export function writeSpacePin(token: string, pin: string) {
  try {
    if (pin) sessionStorage.setItem(pinKey(token), pin);
    else sessionStorage.removeItem(pinKey(token));
  } catch {
    /* noop: 저장이 막혀도 메모리 상태로 이번 방문은 씀 */
  }
}
