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

  python3 mac/nangnang.py follow --notes <head-X-notes.md> [--head X] [--all-open] [--include-existing] [--once]
      30초마다 notes의 '## 결재 대기' 칸을 읽어 폰에 보낼 블록만 report한다.
      기본: '→ 보류:' 줄이 생긴 블록(자동사냥이 멈춘 것). --all-open: '→ 결정'·'→ 처리'가 없는 블록 전부.
      보낸 번호는 상태 파일에 적어 두 번 보내지 않는다: 옛 mac/.nangnang-state.json이 있으면 그것,
      없으면 ~/.config/nangnang/state-<head>.json.
      첫 실행(상태 파일에 이 notes·head가 없음)이면 지금 있는 블록을 모두 '본 것'으로 적고 보내지 않는다
      → 그 뒤 새로 생긴 블록부터 보낸다. --include-existing이면 옛 동작(결정된 것만 건너뛰고 나머지는 보냄).
      watch --follow·start에도 같은 옵션.
      `watch --follow <notes>`로 watch와 같이 돌릴 수도 있다.

  python3 mac/nangnang.py init [--pin 1234 | --auto] [--force]
      개인 공간을 만든다: service role로 RPC create_space(p_pin) → {id, token}.
      service 키가 없고 NANGNANG_ANON_KEY만 있으면(호스팅판) anon으로 create_space_public(p_pin)
      → {id, token, mac_key}. 'too many spaces'면 한 줄 안내.
      링크 <NANGNANG_SITE_URL>/s/<token>과 PIN을 한 번만 보여 주고, mac/.env에
      NANGNANG_SPACE_ID·NANGNANG_SPACE_TOKEN(+ 응답에 mac_key가 있으면 NANGNANG_SPACE_KEY)을 적는다
      (다른 줄은 그대로). PIN은 저장하지 않고, 공간 키는 .env에만 적고 화면에 내지 않는다.
      --auto면 6자리 PIN을 만든다. 이미 공간이 있으면 --force 없이는 새로 만들지 않는다.

  python3 mac/nangnang.py start --notes <head-X-notes.md> [--head X] [--all-open]
      `watch --follow <notes>`를 백그라운드로 띄운다. pid·로그는 ~/.config/nangnang/<head>.pid·<head>.log.
      이미 돌고 있으면 알리고 끝. URL·키·HEAD_SURFACE가 없으면 띄우지 않는다.
  python3 mac/nangnang.py stop [--head X]      start로 띄운 watch를 끈다(pid 파일 기준, 없으면 한 줄)
  python3 mac/nangnang.py status               start로 띄운 watch들의 head·pid·로그 마지막 줄

  python3 mac/nangnang.py hook print --notes <notes> [--head X]
      Claude Code hooks 설정 조각(SessionStart에 `nangnang start --notes … --head X`)을 출력한다.
  python3 mac/nangnang.py hook install --project <폴더> --notes <notes> [--head X]
      그 폴더의 .claude/settings.local.json에만 위 hook을 병합한다(기존 파일은 .bak-<시각>으로 복사,
      같은 헤드 항목이 있으면 건너뜀). hook uninstall --project <폴더> [--head X]는 우리 항목만 뺀다.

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
  NANGNANG_SPACE_KEY      (선택, init이 씀) 있으면 공간 키 방식: anon 키로 mac_* RPC만 부름(service 키 불필요)
  NANGNANG_ANON_KEY       공간 키 방식에서 쓰는 anon 키
  NANGNANG_SPACE_ID       (선택, init이 씀) 있으면 decisions·sessions에 space_id를 넣고 조회도 그 공간만
  NANGNANG_SPACE_TOKEN    (init이 씀) 개인 링크 토큰
  NANGNANG_SITE_URL       (선택) 링크 주소, 기본 https://nangnang.vercel.app
  환경 변수가 없으면 .env를 이 순서로 읽는다(앞이 이김, 이미 있는 환경 변수는 덮지 않음):
    --env <파일> → 현재 폴더 .env → mac/.env → ~/.config/nangnang/.env
  init은 같은 순서에서 처음 있는 파일에 쓰고, 하나도 없으면 ~/.config/nangnang/.env를 만든다.

설치(pipx): pipx install 'git+https://github.com/Ldoy/NangNang#subdirectory=mac' → `nangnang <명령>`
"""

from __future__ import annotations

import argparse
import json
import os
import re
import secrets
import shlex
import shutil
import signal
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

def config_env_path(environ=None):
    environ = os.environ if environ is None else environ
    base = environ.get("XDG_CONFIG_HOME") or os.path.join(os.path.expanduser("~"), ".config")
    return os.path.join(base, "nangnang", ".env")


def env_candidates(explicit=None, environ=None):
    """.env 찾는 순서: --env → 현재 폴더 .env → mac/.env(이 파일 옆) → ~/.config/nangnang/.env"""
    paths = [explicit] if explicit else []
    paths += [os.path.join(os.getcwd(), ".env"), os.path.join(HERE, ".env"), config_env_path(environ)]
    seen, out = set(), []
    for path in paths:
        real = os.path.abspath(os.path.expanduser(path))
        if real not in seen:
            seen.add(real)
            out.append(real)
    return out


def env_write_path(explicit=None, environ=None):
    """init이 쓸 곳: --env, 아니면 찾는 순서에서 처음 있는 파일, 없으면 ~/.config/nangnang/.env"""
    if explicit:
        return os.path.abspath(os.path.expanduser(explicit))
    for path in env_candidates(None, environ):
        if os.path.isfile(path):
            return path
    return config_env_path(environ)


def load_dotenv(paths=None, environ=None):
    """찾는 순서대로 읽는다. 앞 파일·이미 있는 환경 변수가 이긴다(덮지 않음)."""
    environ = os.environ if environ is None else environ
    paths = paths or env_candidates(None, environ)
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

class HttpError(RuntimeError):
    def __init__(self, msg, code):
        super().__init__(msg)
        self.code = code


class Api:
    def __init__(self, url, key, opener=None):
        if not url or not key:
            raise SystemExit("NANGNANG_SUPABASE_URL·NANGNANG_SERVICE_KEY가 필요합니다(.env 또는 환경 변수)")
        self.url = url.rstrip("/")
        self.key = key
        self.opener = opener or urllib.request.urlopen
        self.space_id = None  # 있으면 행에 넣고 조회도 그 공간만

    def scoped(self, params):
        if self.space_id:
            params = dict(params, space_id=f"eq.{self.space_id}")
        return urllib.parse.urlencode(params)

    # init이 부를 RPC: service role이면 create_space, 호스팅판(anon)이면 create_space_public
    init_rpc = "create_space"

    def create_space(self, pin):
        """RPC <init_rpc>(p_pin) → {id, token[, mac_key]}."""
        name = self.init_rpc
        res = self.request("POST", f"/rest/v1/rpc/{name}", {"p_pin": pin})
        if isinstance(res, list):
            res = res[0] if res else None
        if not isinstance(res, dict) or not res.get("id") or not res.get("token"):
            raise RuntimeError(f"{name} 응답이 이상합니다: {res!r}"[:200])
        if name == "create_space_public" and not res.get("mac_key"):
            raise RuntimeError(f"{name} 응답에 mac_key가 없습니다(anon으로는 공간 키 없이 쓸 수 없음)")
        return res

    def request(self, method, path, body=None, prefer=None, extra_headers=None):
        headers = {
            "apikey": self.key,
            "Authorization": f"Bearer {self.key}",
            "Content-Type": "application/json",
        }
        headers.update(extra_headers or {})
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
            raise HttpError(f"{method} {path.split('?')[0]} → HTTP {e.code}: {detail}", e.code) from None
        return json.loads(raw) if raw else None

    # sessions (v1.1)
    def upsert_session(self, row):
        """POST + merge-duplicates: 보낸 칸만 덮고 나머지(project 등)는 그대로.
        on_conflict를 주지 않아 PK로 병합 — PK가 head든 (space_id, head)든(0006) 같이 동작."""
        return self.request("POST", "/rest/v1/sessions", row,
                            prefer="resolution=merge-duplicates,return=minimal")

    def has_pending(self, head):
        q = self.scoped({"head": f"eq.{head}", "status": "eq.pending", "select": "id", "limit": "1"})
        return bool(self.request("GET", f"/rest/v1/decisions?{q}"))

    # decisions
    def find(self, head, no):
        q = self.scoped({"head": f"eq.{head}", "no": f"eq.{no}", "select": "id,status"})
        return self.request("GET", f"/rest/v1/decisions?{q}") or []

    def insert(self, row):
        rows = self.request("POST", "/rest/v1/decisions", row, prefer="return=representation")
        return rows[0]

    notify_headers = None

    def notify(self, decision_id, lang=None, body_text=None):
        body = {"decision_id": decision_id}
        if body_text:
            body["body"] = body_text
        if lang:
            body["lang"] = lang
        res = self.request("POST", "/functions/v1/notify", body, extra_headers=self.notify_headers)
        return dict(res if isinstance(res, dict) else {}, status=getattr(self, "last_status", 200))

    def answered(self, head=None):
        params = {"status": "eq.answered", "select": "id,head,no,choice", "order": "answered_at.asc"}
        if head:
            params["head"] = f"eq.{head}"
        return self.request("GET", "/rest/v1/decisions?" + self.scoped(params)) or []

    def transition(self, decision_id, from_status, patch):
        """status가 from_status일 때만 바꾼다. 바뀐 행 목록(빈 목록 = 다른 쪽이 먼저 바꿈)."""
        q = urllib.parse.urlencode({"id": f"eq.{decision_id}", "status": f"eq.{from_status}"})
        return self.request("PATCH", f"/rest/v1/decisions?{q}", patch, prefer="return=representation") or []

    def finish(self, head, no, result):
        q = self.scoped({"head": f"eq.{head}", "no": f"eq.{no}"})
        return self.request("PATCH", f"/rest/v1/decisions?{q}",
                            {"status": "done", "result": result}, prefer="return=representation") or []


class KeyApi(Api):
    """공간 키 방식(v1.3, 결재#83): anon 키 + NANGNANG_SPACE_KEY로 mac_* RPC만 부른다.
    service role 키가 맥에 없어도 되고, 공간은 키가 정한다(space_id를 따로 보내지 않음)."""

    def __init__(self, url, anon_key, space_key, opener=None):
        if not url or not anon_key or not space_key:
            raise SystemExit("NANGNANG_SUPABASE_URL·NANGNANG_ANON_KEY·NANGNANG_SPACE_KEY가 필요합니다")
        super().__init__(url, anon_key, opener)
        self.space_key = space_key
        self.notify_headers = {"x-nangnang-key": space_key}

    def rpc(self, name, **params):
        return self.request("POST", f"/rest/v1/rpc/{name}", dict(params, p_key=self.space_key))

    def list_decisions(self, head=None, status=None):
        rows = self.rpc("mac_list_decisions", p_head=head, p_status=status)
        return rows if isinstance(rows, list) else []

    # sessions
    def upsert_session(self, row):
        return self.rpc("mac_upsert_session", p_head=row["head"], p_project=row.get("project"),
                        p_desc=row.get("description"), p_state=row.get("state"))

    def has_pending(self, head):
        return bool(self.list_decisions(head, "pending"))

    # decisions
    def find(self, head, no):
        return [r for r in self.list_decisions(head) if r.get("no") == no]

    def insert(self, row):
        res = self.rpc("mac_report_decision", p_decision=row)
        if isinstance(res, list):
            res = res[0] if res else None
        if isinstance(res, dict):
            res = res.get("id") or res.get("mac_report_decision")
        if not res:
            raise RuntimeError("mac_report_decision이 id를 돌려주지 않았습니다")
        return dict(row, id=res)

    def answered(self, head=None):
        rows = self.list_decisions(head, "answered")
        return sorted(rows, key=lambda r: r.get("answered_at") or "")

    def set_result(self, decision_id, patch):
        res = self.rpc("mac_set_result", p_id=decision_id, p_patch=patch)
        if isinstance(res, list):
            return [r for r in res if r]
        return [res] if res else []

    def transition(self, decision_id, from_status, patch):
        """조건부 전환: p_patch.expect_status를 서버가 확인해 맞을 때만 바꾸고 행을 돌려줌(아니면 null)."""
        return self.set_result(decision_id, dict(patch, expect_status=from_status))

    def finish(self, head, no, result):
        rows = self.find(head, no)
        if not rows:
            return []
        return self.set_result(rows[0]["id"], {"status": "done", "result": result})


def init_api(environ=None, opener=None):
    """init용: service 키가 있으면 create_space, 없고 anon 키만 있으면 호스팅판 create_space_public."""
    environ = os.environ if environ is None else environ
    url = environ.get("NANGNANG_SUPABASE_URL")
    if not environ.get("NANGNANG_SERVICE_KEY") and environ.get("NANGNANG_ANON_KEY"):
        api = Api(url, environ["NANGNANG_ANON_KEY"], opener)
        api.init_rpc = "create_space_public"
        return api
    return Api(url, environ.get("NANGNANG_SERVICE_KEY"), opener)


def make_api(environ=None, opener=None):
    """NANGNANG_SPACE_KEY가 있으면 공간 키 방식, 없으면 service role REST."""
    environ = os.environ if environ is None else environ
    if environ.get("NANGNANG_SPACE_KEY"):
        return KeyApi(environ.get("NANGNANG_SUPABASE_URL"), environ.get("NANGNANG_ANON_KEY"),
                      environ["NANGNANG_SPACE_KEY"], opener)
    api = Api(environ.get("NANGNANG_SUPABASE_URL"), environ.get("NANGNANG_SERVICE_KEY"), opener)
    api.space_id = environ.get("NANGNANG_SPACE_ID") or None
    return api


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
        return report_text(api, f.read(), no, head, force, out)


def report_text(api, text, no, head=None, force=False, out=print):
    block = parse_block(text, no)
    lang = block.pop("lang", None)
    block["head"] = resolve_head(head, block)
    if getattr(api, "space_id", None):
        block["space_id"] = api.space_id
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
    row = dict(extra, head=head, state=state, last_seen=now_iso())
    if getattr(api, "space_id", None):
        row["space_id"] = api.space_id
    return row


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


def cmd_watch(api, surface, head=None, once=False, interval=3.0, out=print, beat=None,
              follow=None, all_open=False, state_path=None, include_existing=False):
    if not surface:
        raise SystemExit("NANGNANG_HEAD_SURFACE가 필요합니다(cmux surface ref)")
    beat = beat or Heartbeat(api, head or os.environ.get("NANGNANG_HEAD"), out=out)
    follower = Follower(api, follow, resolve_head(head), all_open, out=out, include_existing=include_existing,
                        state_path=state_path) if follow else None
    while True:
        beat.tick()
        if follower:
            follower.tick()
        try:
            deliver_once(api, surface, head, out=out)
        except Exception as e:
            if once:
                raise
            out(f"조회 실패, 다시 시도: {e}")
        if once:
            return
        time.sleep(interval)


# ---------- follow: notes '## 결재 대기'를 보고 자동 report (v1.3) ----------

PENDING_SECTION = re.compile(r"^##\s*(결재\s*대기|Pending decisions?)\s*$", re.I)
BLOCK_HEAD = re.compile(r"(?:결재|Decision)\s*#\s*(\d+)\s*[:：]", re.I)
DECIDED = re.compile(r"^\s*→\s*(결정|처리)\s*[:：]")
HELD = re.compile(r"^\s*→\s*보류\s*[:：]")
DEFAULT_STATE = os.path.join(HERE, ".nangnang-state.json")  # 옛 위치(있으면 계속 씀)


def config_dir(environ=None):
    return os.path.dirname(config_env_path(environ))


def default_state_path(head, environ=None):
    """follow 상태 파일: 옛 mac/.nangnang-state.json이 있으면 그것, 없으면 ~/.config/nangnang/state-<head>.json"""
    if os.path.isfile(DEFAULT_STATE):
        return DEFAULT_STATE
    return os.path.join(config_dir(environ), f"state-{head}.json")


def pending_section(text):
    """'## 결재 대기' 칸만(다음 '## '까지). 없으면 빈 문자열."""
    out, inside = [], False
    for line in text.splitlines():
        if line.startswith("## "):
            inside = bool(PENDING_SECTION.match(line))
            continue
        if inside:
            out.append(line)
    return "\n".join(out)


def scan_blocks(section):
    """결재 대기 칸의 블록 → [{no, held, decided}] (적힌 순서)."""
    blocks, cur, base = [], None, 0
    for line in section.splitlines():
        ind = len(line) - len(line.lstrip())
        m = BLOCK_HEAD.search(line)
        if m and (cur is None or ind <= base):
            cur = {"no": int(m.group(1)), "held": False, "decided": False}
            base = ind
            blocks.append(cur)
            continue
        if cur is None or not line.strip():
            continue
        if ind <= base:  # 블록 밖의 새 항목
            cur = None
            continue
        if DECIDED.match(line):
            cur["decided"] = True
        elif HELD.match(line):
            cur["held"] = True
    return blocks


def load_state(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def save_state(path, state):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


class Follower:
    """notes를 every초마다 읽어 폰에 보낼 블록만 report. 보낸 번호는 상태 파일에."""

    def __init__(self, api, notes, head, all_open=False, every=30.0, state_path=None,
                 out=print, clock=time.monotonic, include_existing=False):
        state_path = state_path or default_state_path(head)
        self.include_existing = include_existing
        self.api, self.notes, self.head, self.all_open = api, notes, head, all_open
        self.every, self.state_path, self.out, self.clock = every, state_path, out, clock
        self.key = f"{os.path.abspath(notes)}|{head}"
        self.last = None
        self.warned = set()

    def wants(self, b):
        if b["decided"]:
            return False
        return b["held"] or self.all_open

    def warn_once(self, tag, msg):
        if tag not in self.warned:
            self.warned.add(tag)
            self.out(msg)

    def tick(self):
        now = self.clock()
        if self.last is not None and now - self.last < self.every:
            return []
        self.last = now
        try:
            with open(self.notes, encoding="utf-8") as f:
                section = pending_section(f.read())
        except OSError as e:
            self.warn_once("read", f"⚠ notes를 못 읽음(계속 봄): {e}")
            return []
        blocks = scan_blocks(section)
        state = load_state(self.state_path) or {}
        sent = set(state.get(self.key, []))
        if self.key not in state:  # 첫 실행
            if not self.include_existing:
                # 지금 있는 블록은 모두 '본 것'으로 적고 보내지 않음 → 그 뒤 새로 생긴 블록부터
                state[self.key] = sorted({b["no"] for b in blocks})
                save_state(self.state_path, state)
                self.out(f"follow 시작: 지금 있는 결재 {len(blocks)}개는 건너뜀(새 블록부터 보냄)")
                return []
            sent |= {b["no"] for b in blocks if b["decided"]}  # --include-existing: 결정된 것만 건너뜀
        done = []
        for b in blocks:
            if b["no"] in sent or not self.wants(b):
                continue
            try:
                report_text(self.api, section, b["no"], self.head, out=self.out)
            except ParseError as e:
                self.warn_once(("parse", b["no"]), f"⚠ 결재#{b['no']} 블록을 못 읽어 건너뜀: {e}")
                continue
            except Exception as e:  # 네트워크 등 — 다음 차례에 다시
                self.warn_once(("send", b["no"]), f"⚠ 결재#{b['no']} 보내기 실패(다시 시도): {e}")
                continue
            sent.add(b["no"])
            done.append(b["no"])
        state[self.key] = sorted(sent)
        save_state(self.state_path, state)
        return done


def cmd_follow(api, notes, head=None, all_open=False, once=False, interval=30.0, out=print,
               include_existing=False):
    f = Follower(api, notes, resolve_head(head), all_open, every=interval, out=out,
                 include_existing=include_existing)
    while True:
        f.tick()
        if once:
            return
        time.sleep(interval)


# ---------- init: 개인 공간 (v1.3) ----------

DEFAULT_SITE = "https://nangnang.vercel.app"


def make_pin():
    return f"{secrets.randbelow(10 ** 6):06d}"


def update_env_file(path, updates):
    """KEY=값 줄을 바꾸거나 끝에 더한다. 다른 줄·주석은 그대로."""
    lines = []
    if os.path.isfile(path):
        with open(path, encoding="utf-8") as f:
            lines = f.read().splitlines()
    left = dict(updates)
    for i, line in enumerate(lines):
        bare = line.strip()
        if bare.startswith("export "):
            bare = bare[len("export "):]
        key = bare.split("=", 1)[0].strip() if "=" in bare and not bare.startswith("#") else None
        if key in left:
            lines[i] = f"{key}={left.pop(key)}"
    lines += [f"{k}={v}" for k, v in left.items()]
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)


def cmd_init(api, pin=None, auto=False, force=False, env_path=None, environ=None, out=print):
    environ = os.environ if environ is None else environ
    env_path = env_path or env_write_path(None, environ)
    if environ.get("NANGNANG_SPACE_ID") and not force:
        raise SystemExit("이미 공간이 있습니다(NANGNANG_SPACE_ID). 새로 만들려면 --force")
    if auto:
        pin = make_pin()
    if not pin or not re.fullmatch(r"\d{4,12}", pin):
        raise SystemExit("PIN은 숫자 4~12자리: --pin 1234 또는 --auto")
    rpc = getattr(api, "init_rpc", "create_space")
    try:
        space = api.create_space(pin)
    except HttpError as e:
        if e.code == 404:
            out(f"❌ 서버에 {rpc} 없음(RPC 아직 없음 — 배포되지 않았습니다)")
            return None
        if "too many spaces" in str(e).lower():
            out("❌ 공간을 너무 많이 만들었습니다(too many spaces) — 잠시 뒤 다시 하거나 있는 공간을 쓰세요")
            return None
        raise
    os.makedirs(os.path.dirname(env_path), exist_ok=True)
    updates = {"NANGNANG_SPACE_ID": space["id"], "NANGNANG_SPACE_TOKEN": space["token"]}
    if space.get("mac_key"):  # 공간 키(출력하지 않음)
        updates["NANGNANG_SPACE_KEY"] = space["mac_key"]
    update_env_file(env_path, updates)
    environ.update(updates)
    site = (environ.get("NANGNANG_SITE_URL") or DEFAULT_SITE).rstrip("/")
    out("공간을 만들었습니다. 아래 두 줄은 지금 한 번만 보여 줍니다(PIN은 저장하지 않음).")
    out(f"  링크: {site}/s/{space['token']}")
    out(f"  PIN : {pin}")
    out(f"{env_path}에 NANGNANG_SPACE_ID·NANGNANG_SPACE_TOKEN을 적었습니다.")
    return space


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


# ---------- start / stop / status: watch --follow를 백그라운드로 (v1.3) ----------

def run_paths(head, environ=None):
    d = config_dir(environ)
    return os.path.join(d, f"{head}.pid"), os.path.join(d, f"{head}.log")


def read_pid(path):
    try:
        with open(path) as f:
            return int(f.read().strip())
    except (OSError, ValueError):
        return None


OUR_WATCH = re.compile(r"nangnang(\.py)?\s+watch\b")


def ps_command(pid):
    return subprocess.run(["ps", "-p", str(pid), "-o", "command="], capture_output=True, text=True).stdout


def pid_is_ours(pid, ps=ps_command):
    """살아 있고 명령줄이 `nangnang.py watch …`인 프로세스만(pid 재사용으로 남의 프로세스를 끄지 않게)."""
    try:
        os.kill(pid, 0)
    except (ProcessLookupError, PermissionError):
        return False
    try:
        return bool(OUR_WATCH.search(ps(pid)))
    except OSError:
        return False


def last_line(path):
    try:
        with open(path, "rb") as f:
            f.seek(0, os.SEEK_END)
            f.seek(max(0, f.tell() - 4096))
            lines = f.read().decode(errors="replace").strip().splitlines()
        return lines[-1] if lines else ""
    except OSError:
        return ""


def cmd_start(notes, head, all_open=False, env_file=None, environ=None, spawn=subprocess.Popen,
              alive=pid_is_ours, out=print, include_existing=False):
    environ = os.environ if environ is None else environ
    head = resolve_head(head)
    keys = (("NANGNANG_ANON_KEY", "NANGNANG_SPACE_KEY") if environ.get("NANGNANG_SPACE_KEY")
            else ("NANGNANG_SERVICE_KEY",))
    missing = [k for k in ("NANGNANG_SUPABASE_URL", *keys, "NANGNANG_HEAD_SURFACE") if not environ.get(k)]
    if missing:
        raise SystemExit(f"설정이 없습니다: {', '.join(missing)}(.env 또는 환경 변수)")
    if not os.path.isfile(notes):
        raise SystemExit(f"notes 파일이 없습니다: {notes}")
    pid_path, log_path = run_paths(head, environ)
    pid = read_pid(pid_path)
    if pid and alive(pid):
        out(f"이미 돌고 있음: 헤드 {head} pid {pid} (로그 {log_path})")
        return pid
    os.makedirs(os.path.dirname(pid_path), exist_ok=True)
    cmd = [sys.executable, "-u", os.path.abspath(__file__), "watch", "--head", head,
           "--follow", os.path.abspath(notes)]
    if all_open:
        cmd.append("--all-open")
    if include_existing:
        cmd.append("--include-existing")
    if env_file:
        cmd += ["--env", os.path.abspath(env_file)]
    with open(log_path, "ab") as log:
        proc = spawn(cmd, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                     start_new_session=True, env=dict(environ))
    with open(pid_path, "w") as f:
        f.write(str(proc.pid))
    out(f"시작: 헤드 {head} pid {proc.pid} · 로그 {log_path}")
    return proc.pid


def cmd_stop(head, environ=None, alive=pid_is_ours, kill=os.kill, out=print):
    head = resolve_head(head)
    pid_path, _ = run_paths(head, environ)
    pid = read_pid(pid_path)
    if not pid:
        out(f"헤드 {head}: 돌고 있는 watch 없음")
        return False
    if not alive(pid):
        os.remove(pid_path)
        out(f"헤드 {head}: 이미 멈춤(pid {pid}) — pid 파일 지움")
        return False
    kill(pid, signal.SIGTERM)
    os.remove(pid_path)
    out(f"멈춤: 헤드 {head} pid {pid}")
    return True


def cmd_status(environ=None, alive=pid_is_ours, out=print):
    d = config_dir(environ)
    try:
        names = sorted(f for f in os.listdir(d) if f.endswith(".pid"))
    except OSError:
        names = []
    if not names:
        out("돌고 있는 watch 없음(start로 띄운 것만 보임)")
        return []
    rows = []
    for name in names:
        head = name[:-4]
        pid_path, log_path = run_paths(head, environ)
        pid = read_pid(pid_path)
        state = "돌고 있음" if pid and alive(pid) else "멈춤"
        rows.append((head, pid, state))
        tail = last_line(log_path)
        out(f"헤드 {head} · pid {pid} · {state}" + (f" · {tail}" if tail else ""))
    return rows


# ---------- hook: Claude Code 세션 시작 때 start (v1.3) ----------
# 형식(Claude Code 공식 hooks): {"hooks": {"SessionStart": [{"hooks": [{"type": "command", "command": "…"}]}]}}

HOOK_EVENT = "SessionStart"


def hook_marker(head):
    return f"# nangnang-hook:{head}"


def cli_prefix(which=shutil.which):
    """설치된 nangnang이 있으면 그것, 없으면 지금 파이썬으로 이 파일."""
    if which("nangnang"):
        return "nangnang"
    return f"{shlex.quote(sys.executable)} {shlex.quote(os.path.abspath(__file__))}"


def hook_command(notes, head, which=shutil.which):
    # start는 이미 돌고 있으면 알리고 끝 → 세션마다 불러도 됨. 출력은 버리고 실패해도 세션을 막지 않음
    return (f"{cli_prefix(which)} start --notes {shlex.quote(os.path.abspath(os.path.expanduser(notes)))} "
            f"--head {shlex.quote(head)} >/dev/null 2>&1 || true {hook_marker(head)}")


def hook_settings(notes, head, which=shutil.which):
    return {"hooks": {HOOK_EVENT: [{"hooks": [{"type": "command", "command": hook_command(notes, head, which)}]}]}}


def is_our_hook(h, head):
    return isinstance(h, dict) and hook_marker(head) in str(h.get("command", ""))


def settings_path(project):
    return os.path.join(os.path.abspath(os.path.expanduser(project)), ".claude", "settings.local.json")


def read_settings(path):
    if not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8") as f:
        text = f.read()
    try:
        data = json.loads(text) if text.strip() else {}
    except ValueError as e:
        raise SystemExit(f"{path}가 JSON이 아닙니다 — 손대지 않음 ({e})")
    if not isinstance(data, dict):
        raise SystemExit(f"{path} 맨 위가 객체가 아닙니다 — 손대지 않음")
    return data


def write_settings(path, data, existed, now=None):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    backup = None
    if existed:
        backup = f"{path}.bak-{now or time.strftime('%Y%m%d-%H%M%S')}"
        shutil.copy2(path, backup)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.replace(tmp, path)
    return backup


def cmd_hook_print(notes, head, which=shutil.which, out=print):
    head = resolve_head(head)
    out(json.dumps(hook_settings(notes, head, which), ensure_ascii=False, indent=2))


def cmd_hook_install(project, notes, head, which=shutil.which, out=print, now=None):
    head = resolve_head(head)
    if not os.path.isfile(os.path.expanduser(notes)):
        raise SystemExit(f"notes 파일이 없습니다: {notes}")
    path = settings_path(project)
    data = read_settings(path)
    existed = data is not None
    data = data or {}
    hooks = data.setdefault("hooks", {})
    if not isinstance(hooks, dict):
        raise SystemExit(f"{path}의 hooks가 객체가 아닙니다 — 손대지 않음")
    groups = hooks.setdefault(HOOK_EVENT, [])
    if any(is_our_hook(h, head) for g in groups if isinstance(g, dict) for h in g.get("hooks", [])):
        out(f"이미 있음: 헤드 {head} hook ({path}) — 건너뜀(바꾸려면 uninstall 뒤 install)")
        return False
    groups.append(hook_settings(notes, head, which)["hooks"][HOOK_EVENT][0])
    backup = write_settings(path, data, existed, now)
    out(f"설치: 헤드 {head} SessionStart hook → {path}" + (f" (백업 {backup})" if backup else ""))
    return True


def cmd_hook_uninstall(project, head, out=print, now=None):
    head = resolve_head(head)
    path = settings_path(project)
    data = read_settings(path)
    groups = ((data or {}).get("hooks") or {}).get(HOOK_EVENT)
    if not isinstance(groups, list):
        out(f"헤드 {head} hook 없음 ({path})")
        return False
    removed = 0
    kept_groups = []
    for g in groups:
        if not isinstance(g, dict) or not isinstance(g.get("hooks"), list):
            kept_groups.append(g)
            continue
        kept = [h for h in g["hooks"] if not is_our_hook(h, head)]
        removed += len(g["hooks"]) - len(kept)
        if kept:
            kept_groups.append(dict(g, hooks=kept))
    if not removed:
        out(f"헤드 {head} hook 없음 ({path})")
        return False
    if kept_groups:
        data["hooks"][HOOK_EVENT] = kept_groups
    else:
        del data["hooks"][HOOK_EVENT]
        if not data["hooks"]:
            del data["hooks"]
    backup = write_settings(path, data, True, now)
    out(f"제거: 헤드 {head} hook {removed}개 ({path}, 백업 {backup})")
    return True


def guess_lang(title):
    """블록 언어: 제목에 한글이 없으면 영어 블록으로 본다."""
    return None if title and re.search(r"[가-힣]", title) else ("en" if title else None)


def main(argv=None):
    pre = argparse.ArgumentParser(add_help=False)
    pre.add_argument("--env")
    known, _ = pre.parse_known_args(argv)
    load_dotenv(env_candidates(known.env))
    p = argparse.ArgumentParser(prog="nangnang", description="냥냥 맥 CLI (자세한 건 nangnang.py 맨 위)")
    p.add_argument("--env", metavar="FILE", help=".env 파일(먼저 읽고, init이 여기에 씀)")
    common = argparse.ArgumentParser(add_help=False)  # 명령 뒤에 --env를 써도 되게
    common.add_argument("--env", metavar="FILE", default=argparse.SUPPRESS)
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("report", parents=[common])
    r.add_argument("notes")
    r.add_argument("no", type=int)
    r.add_argument("--head")
    r.add_argument("--force", action="store_true")
    w = sub.add_parser("watch", parents=[common])
    w.add_argument("--once", action="store_true")
    w.add_argument("--head")
    w.add_argument("--interval", type=float, default=float(os.environ.get("NANGNANG_POLL", "3")))
    w.add_argument("--follow", metavar="NOTES", help="이 notes도 30초마다 보고 자동 report")
    w.add_argument("--all-open", action="store_true")
    w.add_argument("--include-existing", action="store_true", help="첫 실행 때 지금 있는 블록도 보냄")
    fo = sub.add_parser("follow", parents=[common])
    fo.add_argument("--notes", required=True)
    fo.add_argument("--head")
    fo.add_argument("--all-open", action="store_true")
    fo.add_argument("--include-existing", action="store_true", help="첫 실행 때 지금 있는 블록도 보냄")
    fo.add_argument("--once", action="store_true")
    fo.add_argument("--interval", type=float, default=30.0)
    g = sub.add_parser("register", parents=[common])
    g.add_argument("--head")
    g.add_argument("--project", required=True)
    g.add_argument("--desc", required=True)
    i = sub.add_parser("init", parents=[common])
    pin_group = i.add_mutually_exclusive_group(required=True)
    pin_group.add_argument("--pin")
    pin_group.add_argument("--auto", action="store_true")
    i.add_argument("--force", action="store_true")
    st = sub.add_parser("start", parents=[common])
    st.add_argument("--notes", required=True)
    st.add_argument("--head")
    st.add_argument("--all-open", action="store_true")
    st.add_argument("--include-existing", action="store_true", help="첫 실행 때 지금 있는 블록도 보냄")
    sp = sub.add_parser("stop", parents=[common])
    sp.add_argument("--head")
    sub.add_parser("status", parents=[common])
    hk = sub.add_parser("hook", parents=[common])
    hsub = hk.add_subparsers(dest="hook_cmd", required=True)
    hp = hsub.add_parser("print", parents=[common])
    hp.add_argument("--notes", required=True)
    hp.add_argument("--head")
    hi = hsub.add_parser("install", parents=[common])
    hi.add_argument("--project", required=True)
    hi.add_argument("--notes", required=True)
    hi.add_argument("--head")
    hu = hsub.add_parser("uninstall", parents=[common])
    hu.add_argument("--project", required=True)
    hu.add_argument("--head")
    s = sub.add_parser("result", parents=[common])
    s.add_argument("no", type=int)
    s.add_argument("text")
    s.add_argument("--head")
    a = p.parse_args(argv)

    # 키 없이도 되는 명령
    if a.cmd == "start":
        cmd_start(a.notes, a.head, a.all_open, getattr(a, "env", None), include_existing=a.include_existing)
        return 0
    if a.cmd == "stop":
        cmd_stop(a.head)
        return 0
    if a.cmd == "status":
        cmd_status()
        return 0
    if a.cmd == "hook":
        if a.hook_cmd == "print":
            cmd_hook_print(a.notes, a.head)
        elif a.hook_cmd == "install":
            cmd_hook_install(a.project, a.notes, a.head)
        else:
            cmd_hook_uninstall(a.project, a.head)
        return 0

    if a.cmd == "init":
        api = init_api()
    else:
        api = make_api()
    try:
        if a.cmd == "report":
            cmd_report(api, a.notes, a.no, a.head, a.force)
        elif a.cmd == "watch":
            cmd_watch(api, os.environ.get("NANGNANG_HEAD_SURFACE"), a.head, a.once, a.interval,
                      follow=a.follow, all_open=a.all_open, include_existing=a.include_existing)
        elif a.cmd == "follow":
            cmd_follow(api, a.notes, a.head, a.all_open, a.once, a.interval,
                       include_existing=a.include_existing)
        elif a.cmd == "init":
            if not cmd_init(api, a.pin, a.auto, a.force, env_path=env_write_path(a.env)):
                return 1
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
