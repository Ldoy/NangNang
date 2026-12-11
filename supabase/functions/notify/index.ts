// 냥냥 notify: POST {decision_id, body?, lang?: "en"|"ko"}
//   인증: Authorization: Bearer <service role key> 또는 x-nangnang-key: <공간 맥 키>(0011, 그 공간 결재만)
// → 그 결재와 같은 공간(space_id)의 구독에만 웹 푸시. 만료된 구독(404/410)은 지운다.
//   space_id가 null인 결재·구독은 기본 공간(가장 먼저 만든 공간) 것으로 본다.
// secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

let vapidReady = false;
function ensureVapid(): boolean {
  if (vapidReady) return true;
  const pub = Deno.env.get("VAPID_PUBLIC_KEY");
  const priv = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!pub || !priv) return false;
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@example.com", pub, priv);
  vapidReady = true;
  return true;
}

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

// 받은 토큰이 service_role인지: 함수 env 키와 같으면 통과. 아니면 PostgREST에 그 토큰으로 요청해
// 서명이 유효한지(200) 확인한 뒤 JWT의 role 클레임을 본다(레거시 service_role JWT 문자열이 env와 달라도 통과).
async function serviceToken(req: Request): Promise<string | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  if (SERVICE_KEY && token === SERVICE_KEY) return token;
  let role = "";
  try {
    const b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    role = JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4))).role ?? "";
  } catch {
    return null;
  }
  if (role !== "service_role") return null;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/decisions?select=id&limit=1`, {
    headers: { apikey: token, Authorization: `Bearer ${token}` },
  });
  await res.body?.cancel();
  return res.ok ? token : null;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

// x-nangnang-key(공간 맥 키, 0011) → 그 공간 id. 없거나 틀리면 null
async function macKeySpace(req: Request): Promise<string | null> {
  const macKey = (req.headers.get("x-nangnang-key") ?? "").trim();
  if (macKey.length < 32 || !SERVICE_KEY) return null;
  const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data } = await db
    .from("spaces")
    .select("id")
    .eq("mac_key_hash", await sha256Hex(macKey))
    .maybeSingle();
  return data?.id ?? null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  // 인증: service role 토큰(전 공간) 또는 x-nangnang-key 맥 키(그 공간 결재만, 조회·발송은 service role로)
  let key = await serviceToken(req);
  let onlySpace: string | null = null;
  if (!key) {
    onlySpace = await macKeySpace(req);
    if (!onlySpace) return json(401, { error: "unauthorized" });
    key = SERVICE_KEY;
  }
  if (!ensureVapid()) return json(500, { error: "VAPID secrets not set" });

  let input: { decision_id?: string; body?: string; lang?: string };
  try {
    input = await req.json();
  } catch {
    return json(400, { error: "invalid json" });
  }
  if (!input.decision_id) return json(400, { error: "decision_id required" });

  const db = createClient(SUPABASE_URL, key, { auth: { persistSession: false } });

  const { data: decision, error: dErr } = await db
    .from("decisions")
    .select("id, title, space_id")
    .eq("id", input.decision_id)
    .maybeSingle();
  if (dErr) return json(500, { error: dErr.message });
  // 맥 키면 남의 공간 결재는 없는 것처럼
  if (!decision || (onlySpace && decision.space_id !== onlySpace)) {
    return json(404, { error: "decision not found" });
  }

  const { data: defSpace, error: spErr } = await db
    .from("spaces")
    .select("id")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (spErr) return json(500, { error: spErr.message });
  const spaceId: string | null = decision.space_id ?? defSpace?.id ?? null;
  const isDefault = !spaceId || spaceId === defSpace?.id;

  let subsQuery = db.from("push_subscriptions").select("id, endpoint, p256dh, auth");
  if (spaceId) {
    subsQuery = isDefault
      ? subsQuery.or(`space_id.eq.${spaceId},space_id.is.null`)
      : subsQuery.eq("space_id", spaceId);
  } else {
    subsQuery = subsQuery.is("space_id", null);
  }
  const { data: subs, error: sErr } = await subsQuery;
  if (sErr) return json(500, { error: sErr.message });

  // 알림을 누르면 그 공간 링크로: /s/<token>?id=<결재 id>. 공간을 못 찾으면 옛 링크
  let url = `/?id=${decision.id}`;
  if (spaceId) {
    const { data: space } = await db.from("spaces").select("token").eq("id", spaceId).maybeSingle();
    if (space?.token) url = `/s/${encodeURIComponent(space.token)}?id=${decision.id}`;
  }

  const payload = JSON.stringify({
    title: input.lang === "en" ? "🐱 NangNang has a decision for you" : "🐱 냥냥이 보고합니다.",
    body: input.body ?? decision.title ?? "",
    url,
  });

  let sent = 0;
  const expired: string[] = [];
  const failed: number[] = [];
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          { TTL: 3600 },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode ?? 0;
        if (code === 404 || code === 410) expired.push(s.id);
        else failed.push(code);
      }
    }),
  );
  if (expired.length) await db.from("push_subscriptions").delete().in("id", expired);

  return json(200, { sent, expired: expired.length, failed: failed.length });
});
