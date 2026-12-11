import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { makeFakeDecisions, makeFakeSessions } from "./fake";
import type { Lang } from "./i18n";
import type { Decision, Session } from "./types";

/**
 * v1.2 개인 공간(space) RPC — 서버 호출은 이 파일에만 둔다. 모양은 마이그레이션 0005(PR #28)로 확정.
 *   get_space_feed(p_token, p_pin) → jsonb { space_id, sessions(head 순), decisions(최근 200개, 최신 먼저) }
 *   answer_decision(p_token, p_id, p_choice, p_pin) → decisions 행 (이름 인자라 옛 3인자 판과 안 겹침)
 *   save_push_subscription(p_token, p_endpoint, p_p256dh, p_auth, p_pin) → void (같은 endpoint면 이 공간으로 옮김)
 *   (0009) get_space_feed에 channel(문자열)이 오면 Realtime broadcast 'space:<channel>'의 'changed' 신호로 다시 읽음
 *   (0013) join_space_channel(p_token, p_pin) → text 채널 이름 (authenticated만, 익명 로그인 필요) — 비공개 채널용
 * 오류: 틀린 PIN·모르는 토큰 → 'invalid pin', 제한 → 'too many attempts', 다른 공간 결재 → 'decision not found'
 */
export type SpaceFeed = { space_id?: string; channel?: string; sessions: Session[]; decisions: Decision[] };

/** ?demo·가짜 모드의 채널. 신호는 window 이벤트로 흉내 낸다(확인용) */
export const DEMO_CHANNEL = "demo";
export const DEMO_SIGNAL_EVENT = "nangnang:demo-signal";

export async function getSpaceFeed(token: string, pin: string, opts: { demo: boolean; lang: Lang }): Promise<SpaceFeed> {
  if (opts.demo || !supabase) {
    const now = Date.now();
    return {
      channel: DEMO_CHANNEL,
      sessions: makeFakeSessions(opts.lang, 3, now),
      decisions: makeFakeDecisions(opts.lang, 3, now),
    };
  }
  const { data, error } = await supabase.rpc("get_space_feed", { p_token: token, p_pin: pin });
  if (error) throw new Error(error.message);
  const feed = (data ?? {}) as Partial<SpaceFeed>;
  return {
    space_id: feed.space_id,
    channel: typeof feed.channel === "string" && feed.channel ? feed.channel : undefined,
    sessions: feed.sessions ?? [],
    decisions: feed.decisions ?? [],
  };
}

/**
 * 공간 신호 구독: 'space:<channel>'의 broadcast 'changed'마다 onChanged.
 * onLive(true) = 구독됨, onLive(false) = 실패·끊김(부른 쪽이 빠른 폴링으로 돌아감). 돌려준 함수로 해제.
 *
 * 비공개 채널(0013, docs/security/realtime-channel.md 안 B)을 먼저 시도한다:
 *   1. 세션이 없으면 익명 로그인(signInAnonymously)
 *   2. join_space_channel(p_token, p_pin) → 채널 이름(이 사용자를 공간 멤버로 등록)
 *   3. 'space:<이름>'을 private 채널로 구독
 * 1·2가 실패하면(익명 로그인 꺼짐, 0013 미적용, 틀린 PIN 등) get_space_feed가 준 channel을 공개 채널로 구독(옛 방식).
 * 3이 CHANNEL_ERROR·TIMED_OUT이면 그 채널을 빼고 공개 채널로 한 번만 다시 붙는다(spaceChannelAction).
 */
export function subscribeSpace(
  token: string,
  pin: string,
  feedChannel: string,
  onChanged: () => void,
  onLive: (live: boolean) => void,
  opts: { demo: boolean },
): () => void {
  if (opts.demo || !supabase) {
    window.addEventListener(DEMO_SIGNAL_EVENT, onChanged);
    onLive(true);
    return () => window.removeEventListener(DEMO_SIGNAL_EVENT, onChanged);
  }
  const client = supabase;
  let stopped = false;
  let ch: RealtimeChannel | null = null;
  let retried = false; // 비공개 → 공개 다시 붙기는 한 번만

  const listen = (name: string, isPrivate: boolean) => {
    const mine = client
      .channel(`space:${name}`, isPrivate ? { config: { private: true } } : undefined)
      .on("broadcast", { event: "changed" }, () => onChanged());
    ch = mine; // subscribe 상태 콜백보다 먼저(현재 채널 비교용)
    mine.subscribe((status) => {
      if (stopped || ch !== mine) return; // 해제됐거나 이미 갈아탄 채널의 늦은 상태(CLOSED 등)는 무시
      const action = spaceChannelAction(status, { isPrivate, retried });
      if (action === "live") onLive(true);
      else if (action === "down") onLive(false);
      else if (action === "fallback") {
        retried = true;
        ch = null;
        onLive(false); // 갈아타는 동안은 빠른 폴링
        client.removeChannel(mine);
        listen(feedChannel, false);
      }
    });
  };

  joinPrivateChannel(client, token, pin).then((name) => {
    if (stopped) return;
    if (name) listen(name, true);
    else listen(feedChannel, false);
  });

  return () => {
    stopped = true;
    if (ch) client.removeChannel(ch);
  };
}

/**
 * 채널 상태 → 할 일 (순수 함수).
 *   SUBSCRIBED → live
 *   비공개 채널의 CHANNEL_ERROR·TIMED_OUT, 아직 안 갈아탔으면 → fallback(공개 채널로 한 번 다시 붙기)
 *   그 밖의 CHANNEL_ERROR·TIMED_OUT·CLOSED → down(부른 쪽이 빠른 폴링)
 *   나머지(JOINING 등) → none
 */
export type SpaceChannelAction = "live" | "fallback" | "down" | "none";
export function spaceChannelAction(
  status: string,
  ctx: { isPrivate: boolean; retried: boolean },
): SpaceChannelAction {
  if (status === "SUBSCRIBED") return "live";
  if ((status === "CHANNEL_ERROR" || status === "TIMED_OUT") && ctx.isPrivate && !ctx.retried) return "fallback";
  if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") return "down";
  return "none";
}

/** 익명 로그인 + join_space_channel. 어느 단계든 실패하면 null(부른 쪽이 공개 채널로) */
async function joinPrivateChannel(client: SupabaseClient, token: string, pin: string): Promise<string | null> {
  try {
    const { data: got } = await client.auth.getSession();
    if (!got.session) {
      const { error } = await client.auth.signInAnonymously();
      if (error) return null;
    }
    const { data, error } = await client.rpc("join_space_channel", { p_token: token, p_pin: pin });
    if (error || typeof data !== "string" || !data) return null;
    await client.realtime.setAuth(); // private 채널은 사용자 JWT로 붙어야 정책(멤버 확인)을 통과
    return data;
  } catch {
    return null;
  }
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
