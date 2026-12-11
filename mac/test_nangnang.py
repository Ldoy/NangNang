"""python3 -m unittest discover -s mac  (네트워크·cmux는 가짜)"""

import io
import json
import os
import sys
import tempfile
import unittest
import urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nangnang as n  # noqa: E402

NOTES = """# 수신함
## 보고
- [12-10 20:10] (N3) 다른 보고 (근거: x)
- [12-10 20:12] (N3) 결재#7: 알림 문구를 정해야 함
  종류: 일반
  선택지: ① 짧게 (추천) ② 길게 ③ 보류
  근거: 폰 화면이 좁음
  되돌리기: 가능 · 안 정하면 막히는 것: 푸시
- [12-10 20:20] (N3) 결재#8: 다른 것
  선택지: ① 가 ② 나 (추천)
"""


EN_NOTES = """- [12-10 21:00] (Head N) Decision#5: Ship v0.1
  Options: ① Merge (recommended) ② Hold
  Reason: CI green
  Undo: revert PR
"""


class FakeApi:
    """decisions 테이블을 메모리로 흉내(조건부 update 포함)."""

    def __init__(self):
        self.rows = []
        self.notified = []

    def find(self, head, no):
        return [r for r in self.rows if r["head"] == head and r["no"] == no]

    def insert(self, row):
        row = dict(row, id=f"id{len(self.rows)}", status="pending")
        self.rows.append(row)
        return row

    def notify(self, did, lang=None, body_text=None):
        self.notified.append(did)
        self.bodies = getattr(self, "bodies", []) + [body_text]
        self.langs = getattr(self, "langs", []) + [lang]
        return {"status": 200, "sent": getattr(self, "sent_count", 1)}

    def answered(self, head=None):
        return [dict(r) for r in self.rows if r["status"] == "answered" and (not head or r["head"] == head)]

    def transition(self, did, frm, patch):
        out = []
        for r in self.rows:
            if r["id"] == did and r["status"] == frm:
                r.update(patch)
                out.append(dict(r))
        return out

    def finish(self, head, no, result):
        out = []
        for r in self.find(head, no):
            r.update(status="done", result=result)
            out.append(r)
        return out


class ParseTest(unittest.TestCase):
    def test_block(self):
        b = n.parse_block(NOTES, 7)
        self.assertEqual(b["head"], "N")
        self.assertEqual(b["no"], 7)
        self.assertEqual(b["title"], "알림 문구를 정해야 함")
        self.assertEqual(b["kind"], "일반")
        self.assertEqual(b["reason"], "폰 화면이 좁음")
        self.assertTrue(b["why"].startswith("되돌리기: 가능"))
        self.assertEqual(b["options"], [
            {"key": "①", "label": "짧게", "recommended": True},
            {"key": "②", "label": "길게", "recommended": False},
            {"key": "③", "label": "보류", "recommended": False},
        ])

    def test_block_stops_at_next_item(self):
        b = n.parse_block(NOTES, 8)
        self.assertEqual(b["kind"], "일반")  # 기본값
        self.assertEqual([o["recommended"] for o in b["options"]], [False, True])
        self.assertIsNone(b["reason"])

    def test_head_notes_style(self):
        b = n.parse_block("- (헤드 B) 결재#3: 머지\n  선택지: ① 함 (추천) ② 안 함\n", 3)
        self.assertEqual(b["head"], "B")

    def test_reason_mentions_other_decision(self):
        b = n.parse_block("- (헤드 N) 결재#10: 릴리스\n  선택지: ① 함 (추천) ② 보류\n  근거: 결재#2 ① 사례\n  되돌리기: 가능\n", 10)
        self.assertEqual(b["reason"], "결재#2 ① 사례")
        self.assertEqual(b["why"], "되돌리기: 가능")

    def test_english_block(self):
        b = n.parse_block(EN_NOTES, 5)
        self.assertEqual((b["head"], b["title"], b["kind"], b["lang"]), ("N", "Ship v0.1", "General", "en"))
        self.assertEqual(b["reason"], "CI green")
        self.assertEqual(b["why"], "Undo: revert PR")
        self.assertEqual([(o["label"], o["recommended"]) for o in b["options"]],
                         [("Merge", True), ("Hold", False)])

    def test_korean_labels_english_title_is_en(self):
        b = n.parse_block("- (헤드 N) 결재#34: Ship v0.2\n  종류: 운영 배포·릴리스\n  선택지: ① Merge (추천) ② Hold\n", 34)
        self.assertEqual(b["lang"], "en")

    def test_korean_block_has_no_lang(self):
        self.assertIsNone(n.parse_block(NOTES, 7)["lang"])

    def test_missing(self):
        with self.assertRaises(n.ParseError):
            n.parse_block(NOTES, 99)
        with self.assertRaises(n.ParseError):
            n.parse_block("- (N3) 결재#1: 선택지 없음\n  종류: 일반\n", 1)

    def test_dotenv_no_override(self):
        with tempfile.NamedTemporaryFile("w", suffix=".env", delete=False) as f:
            f.write("# c\nA=1\nexport B='two'\nC=\"3\"\n")
        env = {"A": "keep"}
        n.load_dotenv([f.name], env)
        os.unlink(f.name)
        self.assertEqual(env, {"A": "keep", "B": "two", "C": "3"})


class ReportTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.NamedTemporaryFile("w", suffix=".md", delete=False, encoding="utf-8")
        self.tmp.write(NOTES)
        self.tmp.close()
        self.api = FakeApi()

    def tearDown(self):
        os.unlink(self.tmp.name)

    def test_report_inserts_and_notifies_once(self):
        msgs = []
        n.cmd_report(self.api, self.tmp.name, 7, out=msgs.append)
        n.cmd_report(self.api, self.tmp.name, 7, out=msgs.append)
        self.assertEqual(len(self.api.rows), 1)
        self.assertEqual(self.api.notified, ["id0"])
        self.assertIn("건너뜀", msgs[-1])

    def test_english_report_sends_lang_and_no_lang_column(self):
        with open(self.tmp.name, "w", encoding="utf-8") as f:
            f.write(EN_NOTES)
        n.cmd_report(self.api, self.tmp.name, 5, out=lambda *_: None)
        n.cmd_report(self.api, self.tmp.name, 5, head="Z", force=True, out=lambda *_: None)
        self.assertEqual(self.api.langs, ["en", "en"])
        self.assertNotIn("lang", self.api.rows[0])

    def test_report_prints_notify_status_and_warns_when_no_subscription(self):
        msgs = []
        n.cmd_report(self.api, self.tmp.name, 7, out=msgs.append)
        self.assertIn("notify 200 · sent 1", msgs)
        self.assertFalse(any("⚠" in m for m in msgs))
        self.api.sent_count = 0
        msgs.clear()
        n.cmd_result(self.api, 7, "끝", head="N", out=msgs.append)
        self.assertIn("notify 200 · sent 0", msgs)
        self.assertIn("⚠ 폰 알림 등록 없음(push_subscriptions 0)", msgs)

    def test_korean_report_omits_lang(self):
        n.cmd_report(self.api, self.tmp.name, 7, out=lambda *_: None)
        self.assertEqual(self.api.langs, [None])

    def test_head_override(self):
        n.cmd_report(self.api, self.tmp.name, 7, head="Z", out=lambda *_: None)
        self.assertEqual(self.api.rows[0]["head"], "Z")


class WatchTest(unittest.TestCase):
    def setUp(self):
        self.api = FakeApi()
        r = self.api.insert({"head": "N", "no": 7})
        r.update(status="answered", choice="①")
        self.sent = []

    def send(self, surface, text):
        self.sent.append((surface, text))

    def test_delivers_once(self):
        q = lambda *_: None
        self.assertEqual(n.deliver_once(self.api, "surface:1", send=self.send, out=q), 1)
        self.assertEqual(n.deliver_once(self.api, "surface:1", send=self.send, out=q), 0)
        self.assertEqual(self.sent, [("surface:1", "결재#7 ①")])
        self.assertEqual(self.api.rows[0]["status"], "delivered")
        self.assertTrue(self.api.rows[0]["delivered_at"])

    def test_race_other_watcher_claimed(self):
        stale = self.api.answered()          # 두 watch가 같은 목록을 봄
        self.api.answered = lambda head=None: [dict(r) for r in stale]
        q = lambda *_: None
        n.deliver_once(self.api, "s", send=self.send, out=q)
        n.deliver_once(self.api, "s", send=self.send, out=q)
        self.assertEqual(len(self.sent), 1)

    def test_send_failure_reverts_for_retry(self):
        def boom(*_):
            raise RuntimeError("cmux 없음")
        q = lambda *_: None
        self.assertEqual(n.deliver_once(self.api, "s", send=boom, out=q), 0)
        self.assertEqual(self.api.rows[0]["status"], "answered")
        self.assertEqual(n.deliver_once(self.api, "s", send=self.send, out=q), 1)

    def test_backlog_all_delivered(self):
        r = self.api.insert({"head": "N", "no": 8})
        r.update(status="answered", choice="②")
        n.deliver_once(self.api, "s", send=self.send, out=lambda *_: None)
        self.assertEqual([t for _, t in self.sent], ["결재#7 ①", "결재#8 ②"])

    def test_head_filter(self):
        r = self.api.insert({"head": "A", "no": 1})
        r.update(status="answered", choice="①")
        n.deliver_once(self.api, "s", head="N", send=self.send, out=lambda *_: None)
        self.assertEqual([t for _, t in self.sent], ["결재#7 ①"])

    def test_result_sends_push(self):
        self.api.rows[0]["title"] = "릴리스"
        r = self.api.insert({"head": "N", "no": 9, "title": "Ship v0.1"})
        q = lambda *_: None
        n.cmd_result(self.api, 7, "배포 끝", head="N", out=q)
        n.cmd_result(self.api, 9, "shipped", head="N", out=q)
        self.assertEqual(self.api.notified, ["id0", r["id"]])
        self.assertEqual(self.api.bodies, ["✅ 배포 끝", "✅ shipped"])
        self.assertEqual(self.api.langs, [None, "en"])

    def test_result(self):
        n.cmd_result(self.api, 7, "머지함", head="N", out=lambda *_: None)
        self.assertEqual(self.api.rows[0]["status"], "done")
        self.assertEqual(self.api.rows[0]["result"], "머지함")


class ApiTest(unittest.TestCase):
    def test_conditional_patch_request(self):
        seen = {}

        class Resp(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def opener(req, timeout):
            seen.update(url=req.full_url, method=req.get_method(), prefer=req.get_header("Prefer"),
                        auth=req.get_header("Authorization"), body=json.loads(req.data))
            return Resp(b"[]")

        api = n.Api("https://x.supabase.co/", "k", opener=opener)
        self.assertEqual(api.transition("u1", "answered", {"status": "delivered"}), [])
        self.assertEqual(seen["method"], "PATCH")
        self.assertIn("id=eq.u1", seen["url"])
        self.assertIn("status=eq.answered", seen["url"])
        self.assertEqual(seen["prefer"], "return=representation")
        self.assertEqual(seen["auth"], "Bearer k")

    def test_notify_body_lang(self):
        bodies = []

        class Resp(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def opener(req, timeout):
            bodies.append(json.loads(req.data))
            return Resp(b"")

        api = n.Api("https://x", "k", opener=opener)
        api.notify("d1")
        api.notify("d2", "en")
        self.assertEqual(bodies, [{"decision_id": "d1"}, {"decision_id": "d2", "lang": "en"}])

    def test_cmux_commands(self):
        calls = []
        n.cmux_send("surface:3", "결재#7 ①", run=lambda cmd, **kw: calls.append(cmd))
        self.assertEqual(calls, [
            ["cmux", "send", "--surface", "surface:3", "--", "결재#7 ①"],
            ["cmux", "send-key", "--surface", "surface:3", "Enter"],
        ])


class FakeHttp:
    """urlopen 대신 쓰는 가짜 HTTP. sessions가 없으면(table=False) 404."""

    def __init__(self, pending=(), table=True):
        self.pending = list(pending)
        self.table = table
        self.calls = []

    def __call__(self, req, timeout):
        import urllib.error
        url = urllib.parse.urlsplit(req.full_url)
        q = dict(urllib.parse.parse_qsl(url.query))
        body = json.loads(req.data) if req.data else None
        self.calls.append((req.get_method(), url.path, q, req.get_header("Prefer"), body))
        if url.path == "/rest/v1/sessions":
            if not self.table:
                raise urllib.error.HTTPError(req.full_url, 404, "nf", {}, io.BytesIO(b'{"code":"PGRST205"}'))
            return _Resp(b"")
        if url.path == "/rest/v1/decisions":
            head = q.get("head", "eq.").split(".", 1)[1]
            rows = [{"id": "x"}] if head in self.pending else []
            return _Resp(json.dumps(rows).encode())
        return _Resp(b"[]")

    def session_posts(self):
        return [c for c in self.calls if c[1] == "/rest/v1/sessions"]


class _Resp(io.BytesIO):
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class SessionTest(unittest.TestCase):
    def api(self, **kw):
        self.http = FakeHttp(**kw)
        return n.Api("https://x.supabase.co", "k", opener=self.http)

    def test_register_upsert_working(self):
        n.cmd_register(self.api(), "NangNang", "냥냥 v1", head="N", out=lambda *_: None)
        (method, path, q, prefer, body), = self.http.session_posts()
        self.assertEqual((method, q), ("POST", {}))  # on_conflict 없음 → PK로 병합
        self.assertIn("resolution=merge-duplicates", prefer)
        self.assertEqual({k: body[k] for k in ("head", "project", "description", "state")},
                         {"head": "N", "project": "NangNang", "description": "냥냥 v1", "state": "working"})
        self.assertTrue(body["last_seen"].endswith("Z"))

    def test_heartbeat_waiting_and_every_60s(self):
        t = [0.0]
        beat = n.Heartbeat(self.api(pending=["N"]), "N", out=lambda *_: None, clock=lambda: t[0])
        self.assertTrue(beat.tick())
        t[0] = 30
        self.assertFalse(beat.tick())
        t[0] = 61
        self.assertTrue(beat.tick())
        posts = self.http.session_posts()
        self.assertEqual(len(posts), 2)
        self.assertEqual(posts[0][4]["state"], "waiting")
        self.assertNotIn("project", posts[0][4])  # 주기 신호는 project·description을 덮지 않음

    def test_heartbeat_missing_table_warns_once(self):
        msgs, t = [], [0.0]
        beat = n.Heartbeat(self.api(table=False), "N", out=msgs.append, clock=lambda: t[0])
        for i in range(3):
            t[0] = i * 61
            self.assertFalse(beat.tick())
        self.assertEqual(len(msgs), 1)
        self.assertIn("404", msgs[0])

    def test_watch_once_beats_and_delivers_despite_404(self):
        msgs = []
        api = self.api(table=False)
        n.cmd_watch(api, "s", head="N", once=True, out=msgs.append)
        self.assertEqual(len(self.http.session_posts()), 1)
        self.assertTrue(any(c[1] == "/rest/v1/decisions" and c[2].get("status") == "eq.answered"
                            for c in self.http.calls))

    def test_no_head_no_beat(self):
        beat = n.Heartbeat(self.api(), None, out=lambda *_: None)
        self.assertFalse(beat.tick())
        self.assertEqual(self.http.calls, [])


FOLLOW_NOTES = """# 헤드 N notes
## 상황
- 결재#3: 이건 상황 칸이라 무시
  선택지: ① 가 (추천)

## 결재 대기
- [12-10 19:54] (헤드 N) 결재#1: 옛것, 이미 결정
  선택지: ① 가 (추천) ② 나
  → 결정: ① (사장, 12-10 19:56)
- [12-10 20:00] (헤드 N) 결재#2: 열려 있음(보류 아님)
  선택지: ① 가 (추천) ② 나
- [12-10 20:10] (헤드 N) 결재#4: 보류된 것
  종류: 운영 배포·릴리스
  선택지: ① 배포 (추천) ② 보류
  근거: 결재#2 ① 다음
  → 보류: 운영 배포·릴리스 (자동사냥)

## 기록
- 결재#9: 기록 칸
  선택지: ① 가
"""


class FollowTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.notes = os.path.join(self.dir, "head-N-notes.md")
        self.state = os.path.join(self.dir, "state.json")
        self.write(FOLLOW_NOTES)
        self.api = FakeApi()
        self.t = [0.0]
        self.msgs = []

    def tearDown(self):
        import shutil
        shutil.rmtree(self.dir)

    def write(self, text):
        with open(self.notes, "w", encoding="utf-8") as f:
            f.write(text)

    def follower(self, **kw):
        kw.setdefault("include_existing", True)  # 옛 동작을 보는 테스트들
        return n.Follower(self.api, self.notes, "N", state_path=self.state, out=self.msgs.append,
                          clock=lambda: self.t[0], **kw)

    def test_first_run_skips_existing_then_sends_new(self):
        f = self.follower(include_existing=False)
        self.assertEqual(f.tick(), [])
        self.assertEqual(self.api.rows, [])
        with open(self.state) as fp:
            self.assertEqual(json.load(fp)[f"{os.path.abspath(self.notes)}|N"], [1, 2, 4])
        self.write(FOLLOW_NOTES.replace("## 기록", """- [12-10 20:30] (헤드 N) 결재#5: 새 보류
  선택지: ① 함 (추천) ② 안 함
  → 보류: 운영 DB 직접 적용

## 기록"""))
        self.t[0] = 31
        self.assertEqual(f.tick(), [5])
        self.assertEqual([r["no"] for r in self.api.rows], [5])
        # 재시작해도 옛 블록을 다시 보내지 않음
        self.t[0] = 0
        self.assertEqual(self.follower(include_existing=False).tick(), [])

    def test_include_existing_sends_held_on_first_run(self):
        self.assertEqual(self.follower(include_existing=True).tick(), [4])

    def test_start_passes_include_existing(self):
        env = {"XDG_CONFIG_HOME": os.path.join(self.dir, "cfg"), "NANGNANG_SUPABASE_URL": "https://x",
               "NANGNANG_SERVICE_KEY": "k", "NANGNANG_HEAD_SURFACE": "s"}
        cmds = []
        n.cmd_start(self.notes, "N", environ=env, spawn=lambda c, **k: cmds.append(c) or FakeProc(1),
                    alive=lambda p: False, out=self.msgs.append, include_existing=True)
        self.assertIn("--include-existing", cmds[0])

    def test_scan_only_pending_section(self):
        blocks = n.scan_blocks(n.pending_section(FOLLOW_NOTES))
        self.assertEqual([(b["no"], b["held"], b["decided"]) for b in blocks],
                         [(1, False, True), (2, False, False), (4, True, False)])

    def test_default_sends_held_only_once(self):
        f = self.follower()
        self.assertEqual(f.tick(), [4])
        self.assertEqual(self.api.rows[0]["kind"], "운영 배포·릴리스")
        self.assertEqual(self.api.rows[0]["reason"], "결재#2 ① 다음")
        self.t[0] = 31
        self.assertEqual(f.tick(), [])
        # 새 follower(재시작)도 상태 파일로 중복 막음
        self.assertEqual(self.follower().tick(), [])
        self.assertEqual(len(self.api.rows), 1)
        with open(self.state) as fp:
            self.assertEqual(json.load(fp)[f"{os.path.abspath(self.notes)}|N"], [1, 4])

    def test_all_open(self):
        self.assertEqual(self.follower(all_open=True).tick(), [2, 4])

    def test_first_run_marks_decided_and_new_block_later(self):
        f = self.follower()
        f.tick()
        self.write(FOLLOW_NOTES.replace("## 기록", """- [12-10 20:30] (헤드 N) 결재#5: 새 보류
  선택지: ① 함 (추천) ② 안 함
  → 보류: 운영 DB 직접 적용

## 기록"""))
        self.t[0] = 31
        self.assertEqual(f.tick(), [5])
        self.assertNotIn(1, [r["no"] for r in self.api.rows])

    def test_decided_after_held_is_not_sent(self):
        self.write(FOLLOW_NOTES.replace("  → 보류: 운영 배포·릴리스 (자동사냥)",
                                        "  → 보류: 운영 배포·릴리스 (자동사냥)\n  → 결정: ① (사장)"))
        self.assertEqual(self.follower().tick(), [])

    def test_throttle_30s(self):
        f = self.follower()
        f.tick()
        self.write(FOLLOW_NOTES.replace("결재#2: 열려 있음(보류 아님)\n  선택지: ① 가 (추천) ② 나",
                                        "결재#2: 열려 있음\n  선택지: ① 가 (추천) ② 나\n  → 보류: x"))
        self.t[0] = 10
        self.assertEqual(f.tick(), [])
        self.t[0] = 30
        self.assertEqual(f.tick(), [2])

    def test_send_failure_retries_and_warns_once(self):
        calls = {"n": 0}
        real = self.api.insert

        def flaky(row):
            calls["n"] += 1
            if calls["n"] < 3:
                raise RuntimeError("HTTP 503")
            return real(row)
        self.api.insert = flaky
        f = self.follower()
        self.assertEqual(f.tick(), [])
        self.t[0] = 31
        self.assertEqual(f.tick(), [])
        self.t[0] = 62
        self.assertEqual(f.tick(), [4])
        self.assertEqual(sum("보내기 실패" in m for m in self.msgs), 1)

    def test_bad_block_skipped_with_one_warning(self):
        self.write(FOLLOW_NOTES.replace("  선택지: ① 배포 (추천) ② 보류\n", ""))
        f = self.follower()
        self.assertEqual(f.tick(), [])
        self.t[0] = 31
        f.tick()
        self.assertEqual(sum("못 읽어" in m for m in self.msgs), 1)

    def test_missing_notes_warns(self):
        os.unlink(self.notes)
        self.assertEqual(self.follower().tick(), [])
        self.assertIn("못 읽음", self.msgs[0])

    def test_watch_with_follow(self):
        self.api.answered = lambda head=None: []
        self.api.upsert_session = lambda row: None
        self.api.has_pending = lambda head: False
        n.cmd_watch(self.api, "s", head="N", once=True, out=self.msgs.append,
                    follow=self.notes, state_path=self.state, include_existing=True)
        self.assertEqual([r["no"] for r in self.api.rows], [4])


class SpaceHttp(FakeHttp):
    """create_space RPC와 decisions·sessions를 흉내."""

    def __init__(self, rpc=True, **kw):
        super().__init__(**kw)
        self.rpc = rpc

    def __call__(self, req, timeout):
        import urllib.error
        path = urllib.parse.urlsplit(req.full_url).path
        if path == "/rest/v1/rpc/create_space":
            self.calls.append(("POST", path, {}, None, json.loads(req.data)))
            if not self.rpc:
                raise urllib.error.HTTPError(req.full_url, 404, "nf", {}, io.BytesIO(b'{"code":"PGRST202"}'))
            return _Resp(json.dumps({"id": "sp-1", "token": "t" * 32}).encode())
        if path == "/rest/v1/decisions" and req.get_method() == "POST":
            body = json.loads(req.data)
            self.calls.append(("POST", path, {}, None, body))
            return _Resp(json.dumps([dict(body, id="d1")]).encode())
        if path == "/functions/v1/notify":
            self.calls.append(("POST", path, {}, None, json.loads(req.data)))
            return _Resp(b'{"sent":1}')
        return super().__call__(req, timeout)


class InitTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.env = os.path.join(self.dir, ".env")
        with open(self.env, "w") as f:
            f.write("# 주석\nNANGNANG_SUPABASE_URL=https://x\nexport NANGNANG_SPACE_TOKEN=old\n")
        self.msgs = []

    def tearDown(self):
        import shutil
        shutil.rmtree(self.dir)

    def run_init(self, http, environ=None, **kw):
        api = n.Api("https://x.supabase.co", "k", opener=http)
        environ = {} if environ is None else environ
        return n.cmd_init(api, env_path=self.env, environ=environ, out=self.msgs.append, **kw), environ

    def test_init_writes_env_and_prints_link_once(self):
        http = SpaceHttp()
        space, environ = self.run_init(http, pin="4321")
        self.assertEqual(space["id"], "sp-1")
        self.assertEqual(http.calls[0][4], {"p_pin": "4321"})
        with open(self.env) as f:
            text = f.read()
        self.assertEqual(text, "# 주석\nNANGNANG_SUPABASE_URL=https://x\nNANGNANG_SPACE_TOKEN=" + "t" * 32
                         + "\nNANGNANG_SPACE_ID=sp-1\n")
        self.assertNotIn("4321", text)  # PIN은 파일에 안 씀
        self.assertEqual(oct(os.stat(self.env).st_mode & 0o777), "0o600")
        out = "\n".join(self.msgs)
        self.assertEqual(out.count("https://nangnang.vercel.app/s/" + "t" * 32), 1)
        self.assertEqual(out.count("4321"), 1)
        self.assertEqual(environ["NANGNANG_SPACE_ID"], "sp-1")

    def test_auto_pin_and_site_url(self):
        http = SpaceHttp()
        self.run_init(http, auto=True, environ={"NANGNANG_SITE_URL": "https://n.example/"})
        pin = http.calls[0][4]["p_pin"]
        self.assertRegex(pin, r"^\d{6}$")
        self.assertTrue(any("https://n.example/s/" in m for m in self.msgs))

    def test_missing_rpc_one_line(self):
        space, _ = self.run_init(SpaceHttp(rpc=False), pin="1234")
        self.assertIsNone(space)
        self.assertEqual(self.msgs, ["❌ 서버에 create_space 없음(RPC 아직 없음 — 배포되지 않았습니다)"])
        with open(self.env) as f:
            self.assertNotIn("SPACE_ID", f.read())

    def test_refuses_existing_space_and_bad_pin(self):
        with self.assertRaises(SystemExit):
            self.run_init(SpaceHttp(), pin="1234", environ={"NANGNANG_SPACE_ID": "old"})
        with self.assertRaises(SystemExit):
            self.run_init(SpaceHttp(), pin="12a")
        space, _ = self.run_init(SpaceHttp(), pin="1234", force=True, environ={"NANGNANG_SPACE_ID": "old"})
        self.assertEqual(space["id"], "sp-1")

    def test_space_id_on_report_and_sessions(self):
        http = SpaceHttp()
        api = n.Api("https://x.supabase.co", "k", opener=http)
        api.space_id = "sp-1"
        n.report_text(api, NOTES, 7, out=lambda *_: None)
        n.cmd_register(api, "P", "d", head="N", out=lambda *_: None)
        inserted = [c[4] for c in http.calls if c[1] == "/rest/v1/decisions" and c[0] == "POST"]
        self.assertEqual(inserted[0]["space_id"], "sp-1")
        self.assertEqual(http.session_posts()[0][4]["space_id"], "sp-1")
        gets = [c[2] for c in http.calls if c[1] == "/rest/v1/decisions" and c[0] == "GET"]
        self.assertTrue(gets and all(q.get("space_id") == "eq.sp-1" for q in gets))

    def test_no_space_no_field(self):
        http = SpaceHttp()
        api = n.Api("https://x.supabase.co", "k", opener=http)
        n.cmd_register(api, "P", "d", head="N", out=lambda *_: None)
        self.assertNotIn("space_id", http.session_posts()[0][4])


class EnvPathTest(unittest.TestCase):
    """임시 HOME·현재 폴더로 .env 찾는 순서와 init이 쓰는 곳."""

    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.home = os.path.join(self.root, "home")
        self.cwd = os.path.join(self.root, "work")
        os.makedirs(self.home)
        os.makedirs(self.cwd)
        self.old = (os.getcwd(), os.environ.get("HOME"), os.environ.pop("XDG_CONFIG_HOME", None))
        os.environ["HOME"] = self.home
        os.chdir(self.cwd)
        self.here = n.HERE
        n.HERE = os.path.join(self.root, "pkg")  # mac/.env 자리(설치판처럼 비어 있음)
        os.makedirs(n.HERE)
        self.config = os.path.join(self.home, ".config", "nangnang", ".env")

    def tearDown(self):
        import shutil
        cwd, home, xdg = self.old
        os.chdir(cwd)
        if home is None:
            os.environ.pop("HOME", None)
        else:
            os.environ["HOME"] = home
        if xdg is not None:
            os.environ["XDG_CONFIG_HOME"] = xdg
        n.HERE = self.here
        shutil.rmtree(self.root)

    def put(self, path, text):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w") as f:
            f.write(text)

    def test_order(self):
        explicit = os.path.join(self.root, "x.env")
        self.assertEqual(n.env_candidates(explicit), [
            explicit, os.path.abspath(".env"),
            os.path.join(n.HERE, ".env"), self.config])

    def test_load_precedence(self):
        explicit = os.path.join(self.root, "x.env")
        self.put(explicit, "A=explicit\n")
        self.put(os.path.join(self.cwd, ".env"), "A=cwd\nB=cwd\n")
        self.put(os.path.join(n.HERE, ".env"), "B=mac\nC=mac\n")
        self.put(self.config, "C=config\nD=config\n")
        env = {}
        n.load_dotenv(n.env_candidates(explicit), env)
        self.assertEqual(env, {"A": "explicit", "B": "cwd", "C": "mac", "D": "config"})

    def test_write_path(self):
        self.assertEqual(n.env_write_path(), self.config)  # 아무것도 없으면 ~/.config
        self.put(self.config, "")
        self.assertEqual(n.env_write_path(), self.config)
        self.put(os.path.join(n.HERE, ".env"), "")
        self.assertEqual(n.env_write_path(), os.path.join(n.HERE, ".env"))
        self.put(os.path.join(self.cwd, ".env"), "")
        self.assertEqual(n.env_write_path(), os.path.abspath(".env"))
        self.assertEqual(n.env_write_path("~/my.env"), os.path.join(self.home, "my.env"))

    def test_init_creates_config_env(self):
        api = n.Api("https://x.supabase.co", "k", opener=SpaceHttp())
        msgs = []
        n.cmd_init(api, pin="1234", environ={}, out=msgs.append)
        with open(self.config) as f:
            self.assertIn("NANGNANG_SPACE_ID=sp-1", f.read())
        self.assertTrue(any(self.config in m for m in msgs))

    def test_main_env_flag_after_command(self):
        explicit = os.path.join(self.root, "x.env")
        self.put(explicit, "NANGNANG_HEAD=Q\n")
        saved = {k: os.environ.pop(k, None) for k in ("NANGNANG_HEAD", "NANGNANG_SUPABASE_URL")}
        try:
            with self.assertRaises(SystemExit):  # URL·키 없음 → Api가 멈춤, 그 전에 --env는 읽힘
                n.main(["register", "--project", "P", "--desc", "d", "--env", explicit])
            self.assertEqual(os.environ.get("NANGNANG_HEAD"), "Q")
        finally:
            os.environ.pop("NANGNANG_HEAD", None)
            for k, v in saved.items():
                if v is not None:
                    os.environ[k] = v


class FakeProc:
    def __init__(self, pid):
        self.pid = pid


class StartStopTest(unittest.TestCase):
    """임시 HOME(XDG_CONFIG_HOME)·가짜 프로세스로 start/stop/status."""

    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.env = {"XDG_CONFIG_HOME": os.path.join(self.root, "cfg"), "NANGNANG_SUPABASE_URL": "https://x",
                    "NANGNANG_SERVICE_KEY": "k", "NANGNANG_HEAD_SURFACE": "s"}
        self.notes = os.path.join(self.root, "head-N-notes.md")
        with open(self.notes, "w") as f:
            f.write("## 결재 대기\n")
        self.spawned, self.killed, self.live, self.msgs = [], [], set(), []

    def tearDown(self):
        import shutil
        shutil.rmtree(self.root)

    def spawn(self, cmd, **kw):
        self.spawned.append((cmd, kw))
        pid = 4000 + len(self.spawned)
        self.live.add(pid)
        return FakeProc(pid)

    def alive(self, pid):
        return pid in self.live

    def kill(self, pid, sig):
        self.killed.append((pid, sig))
        self.live.discard(pid)

    def start(self, **kw):
        return n.cmd_start(self.notes, "N", environ=self.env, spawn=self.spawn, alive=self.alive,
                           out=self.msgs.append, **kw)

    def test_start_writes_pid_and_log(self):
        pid = self.start(all_open=True, env_file="x.env")
        pid_path, log_path = n.run_paths("N", self.env)
        self.assertEqual(pid_path, os.path.join(self.root, "cfg", "nangnang", "N.pid"))
        self.assertEqual(n.read_pid(pid_path), pid)
        cmd, kw = self.spawned[0]
        self.assertEqual(cmd[3:7], ["watch", "--head", "N", "--follow"])
        self.assertEqual(cmd[7], os.path.abspath(self.notes))
        self.assertIn("--all-open", cmd)
        self.assertEqual(cmd[-2:], ["--env", os.path.abspath("x.env")])
        self.assertTrue(kw["start_new_session"])
        self.assertTrue(os.path.isfile(log_path))

    def test_start_twice_reports_running(self):
        first = self.start()
        self.assertEqual(self.start(), first)
        self.assertEqual(len(self.spawned), 1)
        self.assertIn("이미 돌고 있음", self.msgs[-1])

    def test_start_replaces_stale_pid(self):
        first = self.start()
        self.live.discard(first)
        self.assertNotEqual(self.start(), first)
        self.assertEqual(len(self.spawned), 2)

    def test_start_needs_config_and_notes(self):
        del self.env["NANGNANG_HEAD_SURFACE"]
        with self.assertRaises(SystemExit):
            self.start()
        self.env["NANGNANG_HEAD_SURFACE"] = "s"
        os.unlink(self.notes)
        with self.assertRaises(SystemExit):
            self.start()
        self.assertEqual(self.spawned, [])

    def test_stop(self):
        pid = self.start()
        self.assertTrue(n.cmd_stop("N", self.env, alive=self.alive, kill=self.kill, out=self.msgs.append))
        self.assertEqual(self.killed, [(pid, n.signal.SIGTERM)])
        self.assertIsNone(n.read_pid(n.run_paths("N", self.env)[0]))
        self.assertFalse(n.cmd_stop("N", self.env, alive=self.alive, kill=self.kill, out=self.msgs.append))
        self.assertIn("없음", self.msgs[-1])

    def test_stop_stale_does_not_kill(self):
        pid = self.start()
        self.live.discard(pid)  # 죽었거나 pid가 남의 것이 됨
        self.assertFalse(n.cmd_stop("N", self.env, alive=self.alive, kill=self.kill, out=self.msgs.append))
        self.assertEqual(self.killed, [])

    def test_status(self):
        self.assertEqual(n.cmd_status(self.env, alive=self.alive, out=self.msgs.append), [])
        pid = self.start()
        with open(n.run_paths("N", self.env)[1], "a") as f:
            f.write("전달: 헤드 N 결재#3 ①\n")
        rows = n.cmd_status(self.env, alive=self.alive, out=self.msgs.append)
        self.assertEqual(rows, [("N", pid, "돌고 있음")])
        self.assertIn("결재#3 ①", self.msgs[-1])

    def test_default_state_path(self):
        legacy = os.path.join(self.root, "legacy.json")
        orig = n.DEFAULT_STATE
        n.DEFAULT_STATE = legacy
        try:
            self.assertEqual(n.default_state_path("N", self.env),
                             os.path.join(self.root, "cfg", "nangnang", "state-N.json"))
            with open(legacy, "w") as f:
                f.write("{}")
            self.assertEqual(n.default_state_path("N", self.env), legacy)
        finally:
            n.DEFAULT_STATE = orig

    def test_pid_is_ours_rejects_dead_and_foreign(self):
        self.assertFalse(n.pid_is_ours(2 ** 22 + 12345))  # 없는 pid
        me = os.getpid()  # 살아 있는 pid로 명령줄만 바꿔 봄
        self.assertTrue(n.pid_is_ours(me, ps=lambda p: "/usr/bin/python3 -u /x/mac/nangnang.py watch --head N"))
        self.assertTrue(n.pid_is_ours(me, ps=lambda p: "/home/u/.local/bin/nangnang watch --head N"))
        self.assertFalse(n.pid_is_ours(me, ps=lambda p: "zsh -c cd ~/NangNang && nangnang status"))
        self.assertFalse(n.pid_is_ours(me, ps=lambda p: "/bin/sleep 30"))


class RpcHttp:
    """mac_* RPC를 흉내: decisions를 메모리에, expect_status 조건부 전환."""

    def __init__(self):
        self.rows, self.calls = [], []

    def __call__(self, req, timeout):
        path = urllib.parse.urlsplit(req.full_url).path
        body = json.loads(req.data) if req.data else {}
        hdr = {k.lower(): v for k, v in req.header_items()}
        self.calls.append((path, body, hdr))
        name = path.rsplit("/", 1)[-1]
        if path == "/functions/v1/notify":
            return _Resp(b'{"sent":1}')
        if name == "mac_report_decision":
            row = dict(body["p_decision"], id=f"r{len(self.rows)}", status="pending")
            self.rows.append(row)
            return _Resp(json.dumps(row["id"]).encode())
        if name == "mac_list_decisions":
            out = [r for r in self.rows if (body["p_head"] is None or r["head"] == body["p_head"])
                   and (body["p_status"] is None or r["status"] == body["p_status"])]
            return _Resp(json.dumps(out).encode())
        if name == "mac_set_result":
            patch = dict(body["p_patch"])
            expect = patch.pop("expect_status", None)
            for r in self.rows:
                if r["id"] == body["p_id"] and (expect is None or r["status"] == expect):
                    r.update(patch)
                    return _Resp(json.dumps(r).encode())
            return _Resp(b"null")
        if name == "mac_upsert_session":
            return _Resp(b"")
        raise AssertionError(path)

    def rpc(self, name):
        return [c for c in self.calls if c[0].endswith("/" + name)]


class KeyApiTest(unittest.TestCase):
    def setUp(self):
        self.http = RpcHttp()
        self.api = n.make_api({"NANGNANG_SUPABASE_URL": "https://x", "NANGNANG_ANON_KEY": "anon",
                               "NANGNANG_SPACE_KEY": "mk", "NANGNANG_SPACE_ID": "ignored"}, opener=self.http)
        self.q = lambda *_: None

    def test_make_api_picks_mode(self):
        self.assertIsInstance(self.api, n.KeyApi)
        svc = n.make_api({"NANGNANG_SUPABASE_URL": "https://x", "NANGNANG_SERVICE_KEY": "s",
                          "NANGNANG_SPACE_ID": "sp"})
        self.assertNotIsInstance(svc, n.KeyApi)
        self.assertEqual(svc.space_id, "sp")
        with self.assertRaises(SystemExit):
            n.make_api({"NANGNANG_SUPABASE_URL": "https://x", "NANGNANG_SPACE_KEY": "mk"})  # anon 없음

    def test_report_uses_rpc_and_notify_header(self):
        n.report_text(self.api, NOTES, 7, out=self.q)
        (path, body, hdr), = self.http.rpc("mac_report_decision")
        self.assertEqual(body["p_key"], "mk")
        self.assertEqual(body["p_decision"]["no"], 7)
        self.assertNotIn("space_id", body["p_decision"])
        self.assertEqual(hdr["authorization"], "Bearer anon")
        notify = [c for c in self.http.calls if c[0] == "/functions/v1/notify"][0]
        self.assertEqual(notify[2]["x-nangnang-key"], "mk")
        self.assertEqual(notify[1], {"decision_id": "r0"})
        # 두 번째 report는 list로 중복 확인 → 안 넣음
        n.report_text(self.api, NOTES, 7, out=self.q)
        self.assertEqual(len(self.http.rpc("mac_report_decision")), 1)

    def test_watch_delivers_once_with_expect_status(self):
        n.report_text(self.api, NOTES, 7, out=self.q)
        self.http.rows[0].update(status="answered", choice="①")
        sent = []
        send = lambda surface, text: sent.append(text)
        self.assertEqual(n.deliver_once(self.api, "s", "N", send=send, out=self.q), 1)
        self.assertEqual(n.deliver_once(self.api, "s", "N", send=send, out=self.q), 0)
        self.assertEqual(sent, ["결재#7 ①"])
        patch = self.http.rpc("mac_set_result")[0][1]["p_patch"]
        self.assertEqual((patch["status"], patch["expect_status"]), ("delivered", "answered"))
        # 다른 쪽이 먼저 바꾼 경우: null → 빈 목록
        self.assertEqual(self.api.transition("r0", "answered", {"status": "delivered"}), [])

    def test_send_failure_reverts(self):
        n.report_text(self.api, NOTES, 7, out=self.q)
        self.http.rows[0].update(status="answered", choice="①")

        def boom(*_):
            raise RuntimeError("cmux")
        n.deliver_once(self.api, "s", "N", send=boom, out=self.q)
        self.assertEqual(self.http.rows[0]["status"], "answered")

    def test_result_and_session(self):
        n.report_text(self.api, NOTES, 7, out=self.q)
        n.cmd_result(self.api, 7, "끝", head="N", out=self.q)
        self.assertEqual((self.http.rows[0]["status"], self.http.rows[0]["result"]), ("done", "끝"))
        n.cmd_register(self.api, "P", "설명", head="N", out=self.q)
        (path, body, _), = self.http.rpc("mac_upsert_session")
        self.assertEqual(body, {"p_key": "mk", "p_head": "N", "p_project": "P", "p_desc": "설명",
                                "p_state": "working"})
        t = [0.0]
        beat = n.Heartbeat(self.api, "N", out=self.q, clock=lambda: t[0])
        self.assertTrue(beat.tick())
        hb = self.http.rpc("mac_upsert_session")[-1][1]
        self.assertIsNone(hb["p_project"])  # 주기 신호는 project·설명 안 보냄

    def test_init_saves_mac_key_without_printing(self):
        class Http(SpaceHttp):
            def __call__(self, req, timeout):
                if urllib.parse.urlsplit(req.full_url).path == "/rest/v1/rpc/create_space":
                    return _Resp(json.dumps({"id": "sp-1", "token": "t" * 32, "mac_key": "SECRETKEY"}).encode())
                return super().__call__(req, timeout)
        d = tempfile.mkdtemp()
        env_path = os.path.join(d, ".env")
        msgs, environ = [], {}
        api = n.Api("https://x", "svc", opener=Http())
        n.cmd_init(api, pin="1234", env_path=env_path, environ=environ, out=msgs.append)
        with open(env_path) as f:
            self.assertIn("NANGNANG_SPACE_KEY=SECRETKEY", f.read())
        self.assertFalse(any("SECRETKEY" in m for m in msgs))
        self.assertEqual(environ["NANGNANG_SPACE_KEY"], "SECRETKEY")
        import shutil
        shutil.rmtree(d)

    def test_start_accepts_space_key_mode(self):
        d = tempfile.mkdtemp()
        notes = os.path.join(d, "n.md")
        open(notes, "w").close()
        env = {"XDG_CONFIG_HOME": d, "NANGNANG_SUPABASE_URL": "https://x", "NANGNANG_ANON_KEY": "a",
               "NANGNANG_SPACE_KEY": "mk", "NANGNANG_HEAD_SURFACE": "s"}
        spawned = []
        n.cmd_start(notes, "N", environ=env, spawn=lambda c, **k: spawned.append(c) or FakeProc(1),
                    alive=lambda p: False, out=self.q)
        self.assertEqual(len(spawned), 1)
        del env["NANGNANG_ANON_KEY"]
        os.remove(os.path.join(d, "nangnang", "N.pid"))
        with self.assertRaises(SystemExit):
            n.cmd_start(notes, "N", environ=env, spawn=lambda c, **k: FakeProc(2), alive=lambda p: False,
                        out=self.q)
        import shutil
        shutil.rmtree(d)


class InitPublicTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.env_path = os.path.join(self.dir, ".env")
        self.msgs = []

    def tearDown(self):
        import shutil
        shutil.rmtree(self.dir)

    def http(self, status=200, body=None):
        calls = []

        def opener(req, timeout):
            import urllib.error
            calls.append((urllib.parse.urlsplit(req.full_url).path, req.get_header("Authorization"),
                          json.loads(req.data)))
            if status != 200:
                raise urllib.error.HTTPError(req.full_url, status, "x", {}, io.BytesIO(body))
            return _Resp(body)
        opener.calls = calls
        return opener

    def run_init(self, environ, http):
        api = n.init_api(environ, opener=http)
        return n.cmd_init(api, pin="1234", env_path=self.env_path, environ=environ, out=self.msgs.append)

    def test_anon_uses_public_rpc_and_saves_key(self):
        http = self.http(body=json.dumps({"id": "sp", "token": "t" * 32, "mac_key": "MK"}).encode())
        env = {"NANGNANG_SUPABASE_URL": "https://x", "NANGNANG_ANON_KEY": "anon"}
        self.assertEqual(self.run_init(env, http)["id"], "sp")
        path, auth, body = http.calls[0]
        self.assertEqual((path, auth, body), ("/rest/v1/rpc/create_space_public", "Bearer anon", {"p_pin": "1234"}))
        with open(self.env_path) as f:
            text = f.read()
        for line in ("NANGNANG_SPACE_ID=sp", "NANGNANG_SPACE_TOKEN=" + "t" * 32, "NANGNANG_SPACE_KEY=MK"):
            self.assertIn(line, text)
        self.assertFalse(any("MK" in m for m in self.msgs))

    def test_service_key_keeps_create_space(self):
        http = self.http(body=json.dumps({"id": "sp", "token": "t" * 32}).encode())
        env = {"NANGNANG_SUPABASE_URL": "https://x", "NANGNANG_SERVICE_KEY": "svc", "NANGNANG_ANON_KEY": "anon"}
        self.run_init(env, http)
        self.assertEqual(http.calls[0][:2], ("/rest/v1/rpc/create_space", "Bearer svc"))

    def test_too_many_spaces(self):
        http = self.http(400, b'{"code":"P0001","message":"too many spaces"}')
        env = {"NANGNANG_SUPABASE_URL": "https://x", "NANGNANG_ANON_KEY": "anon"}
        self.assertIsNone(self.run_init(env, http))
        self.assertEqual(len(self.msgs), 1)
        self.assertIn("too many spaces", self.msgs[0])
        self.assertFalse(os.path.exists(self.env_path))

    def test_missing_public_rpc(self):
        http = self.http(404, b'{"code":"PGRST202"}')
        env = {"NANGNANG_SUPABASE_URL": "https://x", "NANGNANG_ANON_KEY": "anon"}
        self.assertIsNone(self.run_init(env, http))
        self.assertEqual(self.msgs, ["❌ 서버에 create_space_public 없음(RPC 아직 없음 — 배포되지 않았습니다)"])

    def test_public_without_mac_key_is_error(self):
        http = self.http(body=json.dumps({"id": "sp", "token": "t" * 32}).encode())
        env = {"NANGNANG_SUPABASE_URL": "https://x", "NANGNANG_ANON_KEY": "anon"}
        with self.assertRaises(RuntimeError):
            self.run_init(env, http)


class HookTest(unittest.TestCase):
    """임시 프로젝트 폴더에만 씀."""

    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.proj = os.path.join(self.root, "proj")
        os.makedirs(self.proj)
        self.notes = os.path.join(self.root, "head-N-notes.md")
        open(self.notes, "w").close()
        self.path = os.path.join(self.proj, ".claude", "settings.local.json")
        self.msgs = []
        self.which = lambda name: None  # 설치판 없음 → python3 + 이 파일

    def tearDown(self):
        import shutil
        shutil.rmtree(self.root)

    def load(self):
        with open(self.path) as f:
            return json.load(f)

    def install(self, head="N", now="t1"):
        return n.cmd_hook_install(self.proj, self.notes, head, which=self.which, out=self.msgs.append, now=now)

    def test_print_shape(self):
        n.cmd_hook_print(self.notes, "N", which=lambda name: "/bin/nangnang", out=self.msgs.append)
        data = json.loads(self.msgs[0])
        (group,), = data["hooks"].values()
        hook, = group["hooks"]
        self.assertEqual(list(data["hooks"]), ["SessionStart"])
        self.assertEqual(hook["type"], "command")
        self.assertTrue(hook["command"].startswith("nangnang start --notes "))
        self.assertIn("--head N", hook["command"])
        self.assertIn("|| true", hook["command"])
        self.assertTrue(hook["command"].endswith("# nangnang-hook:N"))

    def test_install_new_file_no_backup(self):
        self.assertTrue(self.install())
        hooks = self.load()["hooks"]["SessionStart"]
        self.assertEqual(len(hooks), 1)
        self.assertIn("nangnang.py", hooks[0]["hooks"][0]["command"])
        self.assertEqual(os.listdir(os.path.dirname(self.path)), ["settings.local.json"])

    def test_install_merges_and_backs_up(self):
        os.makedirs(os.path.dirname(self.path))
        orig = {"permissions": {"allow": ["Bash(ls)"]},
                "hooks": {"SessionStart": [{"matcher": "startup", "hooks": [{"type": "command", "command": "echo hi"}]}],
                          "Stop": [{"hooks": [{"type": "command", "command": "x"}]}]}}
        with open(self.path, "w") as f:
            json.dump(orig, f)
        self.assertTrue(self.install(now="t1"))
        data = self.load()
        self.assertEqual(data["permissions"], orig["permissions"])
        self.assertEqual(data["hooks"]["Stop"], orig["hooks"]["Stop"])
        self.assertEqual(data["hooks"]["SessionStart"][0], orig["hooks"]["SessionStart"][0])
        self.assertEqual(len(data["hooks"]["SessionStart"]), 2)
        with open(self.path + ".bak-t1") as f:
            self.assertEqual(json.load(f), orig)
        # 같은 헤드 다시 → 건너뜀, 파일·백업 안 늘어남
        self.assertFalse(self.install(now="t2"))
        self.assertEqual(len(self.load()["hooks"]["SessionStart"]), 2)
        self.assertFalse(os.path.exists(self.path + ".bak-t2"))
        # 다른 헤드는 따로
        self.assertTrue(self.install(head="B", now="t3"))
        self.assertEqual(len(self.load()["hooks"]["SessionStart"]), 3)

    def test_uninstall_only_ours(self):
        os.makedirs(os.path.dirname(self.path))
        with open(self.path, "w") as f:
            json.dump({"hooks": {"SessionStart": [{"hooks": [{"type": "command", "command": "echo hi"}]}]}}, f)
        self.install(now="t1")
        self.install(head="B", now="t2")
        self.assertTrue(n.cmd_hook_uninstall(self.proj, "N", out=self.msgs.append, now="t3"))
        cmds = [h["command"] for g in self.load()["hooks"]["SessionStart"] for h in g["hooks"]]
        self.assertEqual(len(cmds), 2)
        self.assertIn("echo hi", cmds)
        self.assertTrue(any("nangnang-hook:B" in c for c in cmds))
        self.assertFalse(n.cmd_hook_uninstall(self.proj, "N", out=self.msgs.append, now="t4"))
        self.assertIn("없음", self.msgs[-1])

    def test_uninstall_removes_empty_keys(self):
        self.install()
        n.cmd_hook_uninstall(self.proj, "N", out=self.msgs.append, now="t2")
        self.assertEqual(self.load(), {})

    def test_bad_json_untouched(self):
        os.makedirs(os.path.dirname(self.path))
        with open(self.path, "w") as f:
            f.write("{not json")
        with self.assertRaises(SystemExit):
            self.install()
        with open(self.path) as f:
            self.assertEqual(f.read(), "{not json")

    def test_missing_notes_or_no_settings(self):
        os.unlink(self.notes)
        with self.assertRaises(SystemExit):
            self.install()
        self.assertFalse(os.path.exists(self.path))
        self.assertFalse(n.cmd_hook_uninstall(self.proj, "N", out=self.msgs.append))

    def test_quotes_paths_with_spaces(self):
        spaced = os.path.join(self.root, "my notes.md")
        open(spaced, "w").close()
        cmd = n.hook_command(spaced, "N", which=lambda name: "/bin/nangnang")
        self.assertIn(shlex_quote(spaced), cmd)


def shlex_quote(s):
    import shlex
    return shlex.quote(s)


if __name__ == "__main__":
    unittest.main()
