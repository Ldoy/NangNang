import { supabase } from "./supabase";
import { makeFakeDecisions, makeFakeSessions } from "./fake";
import type { Lang } from "./i18n";
import type { Decision, Session } from "./types";

/**
 * v1.2 개인 공간(space) RPC — 서버 호출은 이 파일에만 둔다. 모양은 마이그레이션 0005(PR #28)로 확정.
 *   get_space_feed(p_token, p_pin) → jsonb { space_id, sessions(head 순), decisions(최근 200개, 최신 먼저) }
 *   answer_decision(p_token, p_id, p_choice, p_pin) → decisions 행 (이름 인자라 옛 3인자 판과 안 겹침)
 *   save_push_subscription(p_token, p_endpoint, p_p256dh, p_auth, p_pin) → void (같은 endpoint면 이 공간으로 옮김)
 * 오류: 틀린 PIN·모르는 토큰 → 'invalid pin', 제한 → 'too many attempts', 다른 공간 결재 → 'decision not found'
 */
export type SpaceFeed = { space_id?: string; sessions: Session[]; decisions: Decision[] };

export async function getSpaceFeed(token: string, pin: string, opts: { demo: boolean; lang: Lang }): Promise<SpaceFeed> {
  if (opts.demo || !supabase) {
    const now = Date.now();
    return { sessions: makeFakeSessions(opts.lang, 3, now), decisions: makeFakeDecisions(opts.lang, 3, now) };
  }
  const { data, error } = await supabase.rpc("get_space_feed", { p_token: token, p_pin: pin });
  if (error) throw new Error(error.message);
  const feed = (data ?? {}) as Partial<SpaceFeed>;
  return { space_id: feed.space_id, sessions: feed.sessions ?? [], decisions: feed.decisions ?? [] };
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

/** 폰 알림 구독을 이 공간에 붙임. 가짜면 저장하지 않음(호출한 쪽이 문구를 보여 줌) */
export async function saveSpacePush(
  token: string,
  pin: string,
  keys: { endpoint: string; p256dh: string; auth: string },
  opts: { demo: boolean },
): Promise<"saved" | "fake"> {
  if (opts.demo || !supabase) return "fake";
  const { error } = await supabase.rpc("save_push_subscription", {
    p_token: token,
    p_endpoint: keys.endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
    p_pin: pin,
  });
  if (error) throw new Error(error.message);
  return "saved";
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
