#!/usr/bin/env python3
"""냥냥 맥 CLI — 결재를 폰으로 보내고, 폰에서 고른 답을 헤드 창(cmux)에 넣는다.

python3 표준 라이브러리만 쓴다(의존성 없음).

사용법
  python3 mac/nangnang.py report <notes파일> <결재번호> [--head N] [--force]
      notes 파일에서 RULES 4절 결재 블록(`결재#<번호>: 제목`, `종류:`, `선택지:`, `근거:`,
      `되돌리기:`)을 읽어 — 영어 블록(`Decision#<번호>:`, Kind/Options/Reason/Undo, `(recommended)`)도 읽고
      이때 notify에 lang:"en"을 붙여 decisions에 넣고 Edge Function notify를 부른다.
      같은 head·번호가 이미 있으면 건너뛴다(--force면 새로 넣음).
      --head를 안 주면 블록의 `(N3)`·`(헤드 N)`에서 헤드 글자를, 그것도 없으면 NANGNANG_HEAD를 쓴다.

  python3 mac/nangnang.py watch [--once] [--head N] [--interval 초]
      answered 결재를 찾아 헤드 창에 `결재#<no> <choice>` + Enter를 넣고 delivered로 바꾼다.
      status=answered 조건부 update로 먼저 차지하므로 watch가 둘이어도 한 번만 들어간다.
      입력이 실패하면 answered로 되돌려 다음 차례에 다시 시도한다.
      맥이 꺼져 있던 동안 밀린 answered도 켜면 모두 전달한다. --once는 한 번만 보고 끝.
      헤드(--head 또는 NANGNANG_HEAD)를 알면 60초마다 sessions에 last_seen·state 신호를 보낸다.
      신호가 실패해도(테이블 없음 등) 경고는 처음 한 번만 내고 전달은 계속한다.

  python3 mac/nangnang.py register [--head N] --project <이름> --desc '<한 줄>'
      sessions에 이 헤드를 등록(upsert, 처음 한 번). state는 대기 중 결정이 있으면 waiting, 없으면 working.

  python3 mac/nangnang.py result <결재번호> '<한 줄>' [--head N]
      그 결재를 status=done으로 바꾸고 result를 기록한 뒤 notify로 '✅ <한 줄>' 푸시를 보낸다
      (제목에 한글이 없으면 lang:"en").

설정(환경 변수, 공용 계약 contract-v0)
  NANGNANG_SUPABASE_URL   Supabase 프로젝트 URL
  NANGNANG_SERVICE_KEY    service role 키(맥에만, 커밋 금지)
  NANGNANG_HEAD_SURFACE   헤드 창 cmux surface ref(예: surface:3) — watch에 필요
  NANGNANG_HEAD           (선택) 기본 헤드 글자
  NANGNANG_POLL           (선택) watch 간격 초, 기본 3
  환경 변수가 없으면 mac/.env, 현재 폴더 .env 순서로 읽는다(이미 있는 값은 덮지 않음, git 제외).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩"
# 영어 블록 칸 이름 → 한국어 칸 이름
EN_FIELDS = {"kind": "종류", "options": "선택지", "reason": "근거", "undo": "되돌리기"}


# ---------- .env ----------

def load_dotenv(paths=None, environ=None):
    environ = os.environ if environ is None else environ
    paths = paths or [os.path.join(HERE, ".env"), os.path.join(os.getcwd(), ".env")]
    for path in paths:
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8") as f:
            for raw in f:
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                if line.startswith("export "):
                    line = line[len("export "):]
                key, _, val = line.partition("=")
                key, val = key.strip(), val.strip()
                if len(val) >= 2 and val[0] == val[-1] and val[0] in "'\"":
                    val = val[1:-1]
                environ.setdefault(key, val)


# ---------- 결재 블록 파싱 ----------

class ParseError(Exception):
    pass


def parse_options(text):
    """'① 가 (추천) ② 나 ③ 보류' → [{key,label,recommended}]"""
    parts = re.split(f"([{CIRCLED}])", text)
    opts = []
    i = 1
    while i < len(parts):
        key, label = parts[i], parts[i + 1] if i + 1 < len(parts) else ""
        label = label.strip()
        rec = False
        if re.search(r"\((추천|recommended)\)", label, re.I):
            rec = True
            label = re.sub(r"\s*\((추천|recommended)\)\s*", " ", label, flags=re.I).strip()
        opts.append({"key": key, "label": label, "recommended": rec})
        i += 2
    return opts


def parse_block(text, no):
    """notes 텍스트에서 결재#<no> 블록을 찾아 dict로. 없으면 ParseError."""
    lines = text.splitlines()
    head_re = re.compile(rf"(결재|Decision)\s*#\s*{int(no)}\s*[:：]\s*(.*)$", re.I)
    start = None
    for idx, line in enumerate(lines):
        m = head_re.search(line)
        if m:
            start, title, first = idx, m.group(2).strip(), line
            en = m.group(1).lower() == "decision"
            break
    if start is None:
        raise ParseError(f"결재#{no} 블록을 찾지 못했습니다")

    def indent(s):
        return len(s) - len(s.lstrip())

    base = indent(first)
    fields = {}
    for line in lines[start + 1:]:
        s = line.strip()
        # 블록은 첫 줄보다 더 들여쓴 줄까지(빈 줄·새 항목에서 끝)
        if not s or indent(line) <= base:
            break
        m = re.match(r"^([^:：]{1,10})\s*[:：]\s*(.*)$", s)
        if m:
            key = m.group(1).strip()
            fields[EN_FIELDS.get(key.lower(), key)] = m.group(2).strip()

    head = None
    m = re.search(r"\((?:헤드|Head)\s*([A-Z])\)", first) or re.search(r"\(([A-Z])\d+\)", first)
    if m:
        head = m.group(1)

    options = parse_options(fields.get("선택지", ""))
    if not options:
        raise ParseError(f"결재#{no}: 선택지(①②…)가 없습니다")
    why = fields.get("되돌리기")
    return {
        "head": head,
        "no": int(no),
        "title": title,
        "kind": fields.get("종류") or ("General" if en else "일반"),
        "reason": fields.get("근거"),
        "tried": None,
        "why": f"{'Undo' if en else '되돌리기'}: {why}" if why else None,
        "options": options,
        # DB 칸 아님 — notify에만 씀. 머리가 Decision#이거나 제목에 한글이 없으면 영어
        "lang": "en" if en else guess_lang(title),
    }


# ---------- Supabase REST ----------

class Api:
    def __init__(self, url, key, opener=None):
        if not url or not key:
            raise SystemExit("NANGNANG_SUPABASE_URL·NANGNANG_SERVICE_KEY가 필요합니다(.env 또는 환경 변수)")
        self.url = url.rstrip("/")
        self.key = key
        self.opener = opener or urllib.request.urlopen

    def request(self, method, path, body=None, prefer=None):
        headers = {
            "apikey": self.key,
            "Authorization": f"Bearer {self.key}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.url + path, data=data, method=method, headers=headers)
        try:
            with self.opener(req, timeout=15) as resp:
                raw = resp.read()
                self.last_status = getattr(resp, "status", None) or 200
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:300]
            raise RuntimeError(f"{method} {path.split('?')[0]} → HTTP {e.code}: {detail}") from None
        return json.loads(raw) if raw else None

    # sessions (v1.1)
    def upsert_session(self, row):
        """POST + merge-duplicates: 보낸 칸만 덮고 나머지(project 등)는 그대로."""
        return self.request("POST", "/rest/v1/sessions?on_conflict=head", row,
                            prefer="resolution=merge-duplicates,return=minimal")

    def has_pending(self, head):
        q = urllib.parse.urlencode({"head": f"eq.{head}", "status": "eq.pending", "select": "id", "limit": "1"})
        return bool(self.request("GET", f"/rest/v1/decisions?{q}"))

    # decisions
    def find(self, head, no):
        q = urllib.parse.urlencode({"head": f"eq.{head}", "no": f"eq.{no}", "select": "id,status"})
        return self.request("GET", f"/rest/v1/decisions?{q}") or []

    def insert(self, row):
        rows = self.request("POST", "/rest/v1/decisions", row, prefer="return=representation")
        return rows[0]

    def notify(self, decision_id, lang=None, body_text=None):
        body = {"decision_id": decision_id}
        if body_text:
            body["body"] = body_text
        if lang:
            body["lang"] = lang
        res = self.request("POST", "/functions/v1/notify", body)
        return dict(res if isinstance(res, dict) else {}, status=getattr(self, "last_status", 200))

    def answered(self, head=None):
        params = {"status": "eq.answered", "select": "id,head,no,choice", "order": "answered_at.asc"}
        if head:
            params["head"] = f"eq.{head}"
        return self.request("GET", "/rest/v1/decisions?" + urllib.parse.urlencode(params)) or []

    def transition(self, decision_id, from_status, patch):
        """status가 from_status일 때만 바꾼다. 바뀐 행 목록(빈 목록 = 다른 쪽이 먼저 바꿈)."""
        q = urllib.parse.urlencode({"id": f"eq.{decision_id}", "status": f"eq.{from_status}"})
        return self.request("PATCH", f"/rest/v1/decisions?{q}", patch, prefer="return=representation") or []

    def finish(self, head, no, result):
        q = urllib.parse.urlencode({"head": f"eq.{head}", "no": f"eq.{no}"})
        return self.request("PATCH", f"/rest/v1/decisions?{q}",
                            {"status": "done", "result": result}, prefer="return=representation") or []


def notify_lines(res):
    """notify 응답 → 출력 줄. 예: 'notify 200 · sent 1', sent 0이면 경고 한 줄 더."""
    if not isinstance(res, dict):
        return []
    sent = res.get("sent")
    lines = [f"notify {res.get('status', '?')} · sent {sent if sent is not None else '?'}"]
    if sent == 0:
        lines.append("⚠ 폰 알림 등록 없음(push_subscriptions 0)")
    return lines


def now_iso():
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


# ---------- cmux ----------

def cmux_send(surface, text, run=subprocess.run):
    if not surface:
        raise RuntimeError("NANGNANG_HEAD_SURFACE가 없습니다")
    run(["cmux", "send", "--surface", surface, "--", text], check=True, capture_output=True)
    run(["cmux", "send-key", "--surface", surface, "Enter"], check=True, capture_output=True)


# ---------- 명령 ----------

def resolve_head(arg, parsed=None):
    head = arg or (parsed or {}).get("head") or os.environ.get("NANGNANG_HEAD")
    if not head:
        raise SystemExit("헤드를 알 수 없습니다: --head N 또는 NANGNANG_HEAD")
    return head


def cmd_report(api, notes, no, head=None, force=False, out=print):
    with open(notes, encoding="utf-8") as f:
        block = parse_block(f.read(), no)
    lang = block.pop("lang", None)
    block["head"] = resolve_head(head, block)
    if not force:
        existing = api.find(block["head"], block["no"])
        if existing:
            out(f"이미 있음: 헤드 {block['head']} 결재#{no} ({existing[0]['status']}) — 건너뜀")
            return existing[0]
    row = api.insert(block)
    try:
        res = api.notify(row["id"], lang)
        out(f"보냄: 헤드 {block['head']} 결재#{no} {block['title']}")
        for line in notify_lines(res):
            out(line)
    except Exception as e:  # 넣기는 됐으니 알림 실패만 알린다
        out(f"넣음(알림 실패: {e}): 헤드 {block['head']} 결재#{no}")
    return row


def deliver_once(api, surface, head=None, send=cmux_send, out=print):
    """answered를 모두 전달. 전달한 개수."""
    count = 0
    for d in api.answered(head):
        claimed = api.transition(d["id"], "answered", {"status": "delivered", "delivered_at": now_iso()})
        if not claimed:
            continue  # 다른 watch가 먼저 가져감
        try:
            send(surface, f"결재#{d['no']} {d['choice']}")
        except Exception as e:
            api.transition(d["id"], "delivered", {"status": "answered", "delivered_at": None})
            out(f"입력 실패, 다음에 다시: 결재#{d['no']} ({e})")
            continue
        out(f"전달: 헤드 {d['head']} 결재#{d['no']} {d['choice']}")
        count += 1
    return count


def session_row(api, head, **extra):
    state = "waiting" if api.has_pending(head) else "working"
    return dict(extra, head=head, state=state, last_seen=now_iso())


class Heartbeat:
    """watch의 주기 신호. 실패는 처음 한 번만 경고하고 삼킨다."""

    def __init__(self, api, head, every=60.0, out=print, clock=time.monotonic):
        self.api, self.head, self.every, self.out, self.clock = api, head, every, out, clock
        self.last = None
        self.warned = False

    def tick(self):
        if not self.head:
            return False
        now = self.clock()
        if self.last is not None and now - self.last < self.every:
            return False
        self.last = now
        try:
            self.api.upsert_session(session_row(self.api, self.head))
            return True
        except Exception as e:
            if not self.warned:
                self.warned = True
                self.out(f"⚠ 세션 신호 실패(계속 전달함, 이 경고는 한 번만): {e}")
            return False


def cmd_watch(api, surface, head=None, once=False, interval=3.0, out=print, beat=None):
    if not surface:
        raise SystemExit("NANGNANG_HEAD_SURFACE가 필요합니다(cmux surface ref)")
    beat = beat or Heartbeat(api, head or os.environ.get("NANGNANG_HEAD"), out=out)
    while True:
        beat.tick()
        try:
            deliver_once(api, surface, head, out=out)
        except Exception as e:
            if once:
                raise
            out(f"조회 실패, 다시 시도: {e}")
        if once:
            return
        time.sleep(interval)


def cmd_register(api, project, desc, head=None, out=print):
    head = resolve_head(head)
    row = session_row(api, head, project=project, description=desc)
    api.upsert_session(row)
    out(f"등록: 헤드 {head} · {project} · {row['state']}")
    return row


def cmd_result(api, no, text, head=None, out=print):
    head = resolve_head(head)
    rows = api.finish(head, int(no), text)
    if not rows:
        raise SystemExit(f"헤드 {head} 결재#{no}가 없습니다")
    out(f"끝: 헤드 {head} 결재#{no} — {text}")
    row = rows[0]
    try:
        res = api.notify(row["id"], guess_lang(row.get("title")), "✅ " + text)
        for line in notify_lines(res):
            out(line)
    except Exception as e:  # 기록은 됐으니 알림 실패만 알린다
        out(f"(결과 알림 실패: {e})")
    return rows


def guess_lang(title):
    """블록 언어: 제목에 한글이 없으면 영어 블록으로 본다."""
    return None if title and re.search(r"[가-힣]", title) else ("en" if title else None)


def main(argv=None):
    load_dotenv()
    p = argparse.ArgumentParser(prog="nangnang", description="냥냥 맥 CLI (자세한 건 파일 맨 위)")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("report")
    r.add_argument("notes")
    r.add_argument("no", type=int)
    r.add_argument("--head")
    r.add_argument("--force", action="store_true")
    w = sub.add_parser("watch")
    w.add_argument("--once", action="store_true")
    w.add_argument("--head")
    w.add_argument("--interval", type=float, default=float(os.environ.get("NANGNANG_POLL", "3")))
    g = sub.add_parser("register")
    g.add_argument("--head")
    g.add_argument("--project", required=True)
    g.add_argument("--desc", required=True)
    s = sub.add_parser("result")
    s.add_argument("no", type=int)
    s.add_argument("text")
    s.add_argument("--head")
    a = p.parse_args(argv)

    api = Api(os.environ.get("NANGNANG_SUPABASE_URL"), os.environ.get("NANGNANG_SERVICE_KEY"))
    try:
        if a.cmd == "report":
            cmd_report(api, a.notes, a.no, a.head, a.force)
        elif a.cmd == "watch":
            cmd_watch(api, os.environ.get("NANGNANG_HEAD_SURFACE"), a.head, a.once, a.interval)
        elif a.cmd == "register":
            cmd_register(api, a.project, a.desc, a.head)
        else:
            cmd_result(api, a.no, a.text, a.head)
    except (ParseError, RuntimeError) as e:
        print(f"❌ {e}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
