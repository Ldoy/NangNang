/* eslint-disable */
// @ts-nocheck — Deno 런타임 파일. Next.js 타입 검사(tsconfig)에서 제외 (defer: tsconfig exclude에 supabase 추가)
// 냥냥 notify: POST {decision_id, body?} (Authorization: Bearer <service role key>)
// → push_subscriptions 전체에 웹 푸시. 만료된 구독(404/410)은 지운다.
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

function isServiceRole(req: Request): boolean {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token || !SERVICE_KEY) return false;
  return token === SERVICE_KEY;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  if (!isServiceRole(req)) return json(401, { error: "unauthorized" });
  if (!ensureVapid()) return json(500, { error: "VAPID secrets not set" });

  let input: { decision_id?: string; body?: string };
  try {
    input = await req.json();
  } catch {
    return json(400, { error: "invalid json" });
  }
  if (!input.decision_id) return json(400, { error: "decision_id required" });

  const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  const { data: decision, error: dErr } = await db
    .from("decisions")
    .select("id, title")
    .eq("id", input.decision_id)
    .maybeSingle();
  if (dErr) return json(500, { error: dErr.message });
  if (!decision) return json(404, { error: "decision not found" });

  const { data: subs, error: sErr } = await db
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth");
  if (sErr) return json(500, { error: sErr.message });

  const payload = JSON.stringify({
    title: "🐱 냥냥이 보고합니다.",
    body: input.body ?? decision.title ?? "",
    url: `/?id=${decision.id}`,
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
