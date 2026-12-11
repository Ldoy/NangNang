# 냥냥 맥 CLI (`mac/nangnang.py`)

python3 표준 라이브러리만 씁니다. 자세한 옵션은 파일 맨 위 docstring에 있습니다.

## 설치

```bash
pipx install 'git+https://github.com/Ldoy/NangNang#subdirectory=mac'
nangnang --help
```

의존성은 없습니다(python3 3.9 이상). 저장소에서 바로 `python3 mac/nangnang.py …`로 써도 됩니다.

## 설정

`.env`는 아래 순서로 찾고, 앞 파일이 이깁니다(이미 있는 환경 변수는 덮지 않음).

1. `--env <파일>`
2. 현재 폴더 `.env`
3. `mac/.env` (저장소에서 쓸 때)
4. `~/.config/nangnang/.env` (pipx 설치판 기본)

`nangnang init`은 이 순서에서 처음 있는 파일에 공간 id·토큰을 적고, 하나도 없으면 `~/.config/nangnang/.env`를 만듭니다.
처음에는 `mac/.env.example`을 위 중 한 곳에 복사해서 채웁니다(git 제외).

```
NANGNANG_SUPABASE_URL=…
NANGNANG_SERVICE_KEY=…      # 맥에만, 커밋 금지
NANGNANG_HEAD_SURFACE=…     # 헤드 창 cmux surface
NANGNANG_HEAD=N             # 선택
```

## 명령

| 명령 | 하는 일 |
|---|---|
| `report <notes> <번호> [--head N]` | 결재 블록 하나를 폰 카드로 보냄 |
| `watch [--head N] [--follow <notes>]` | 폰 답을 헤드 창에 입력, 60초마다 세션 신호, `--follow`면 자동 report도 |
| `follow --notes <notes> [--head N] [--all-open]` | `## 결재 대기`에서 새 블록만 자동 report(30초마다) |
| `start --notes <notes> [--head N] [--all-open]` | `watch --follow`를 백그라운드로 띄움(이미 돌면 알림) |
| `stop [--head N]` | start로 띄운 watch 끄기 |
| `status` | start로 띄운 watch의 head·pid·로그 마지막 줄 |
| `init --pin 1234` 또는 `init --auto` | 개인 공간을 만들고 링크·PIN을 한 번 보여 줌, `mac/.env`에 공간 id·토큰 기록 |
| `register --project <이름> --desc '<한 줄>'` | 세션 등록 |
| `result <번호> '<한 줄>'` | 결재 끝, 결과 한 줄 푸시 |

## 개인 공간 (init)

- `NANGNANG_SERVICE_KEY`가 있으면 서버 RPC `create_space(p_pin)`를 service role로 부릅니다.
- **호스팅판:** service 키 없이 `NANGNANG_ANON_KEY`만 있으면 `create_space_public(p_pin)`을 anon으로 부르고, 받은 공간 키를 `NANGNANG_SPACE_KEY`로 `.env`에 적습니다(화면에 안 보임). 너무 많이 만들면 `too many spaces` 한 줄 안내.
- RPC가 없으면 `서버에 … 없음` 한 줄로 끝납니다.
- 링크 `<NANGNANG_SITE_URL>/s/<토큰>`(기본 `https://nangnang.vercel.app`)과 PIN은 **그때 한 번만** 보입니다. PIN은 어디에도 저장하지 않습니다.
- 그 뒤로는 `NANGNANG_SPACE_ID`가 있으면 report·register·watch가 그 공간에만 씁니다.

## 공간 키 방식 (service role 키 없이)

`NANGNANG_SPACE_KEY`가 있으면 CLI는 service role 키 대신 **anon 키 + 공간 키**로 서버 함수만 부릅니다.

```
NANGNANG_SUPABASE_URL=…
NANGNANG_ANON_KEY=…        # 공개돼도 되는 anon 키
NANGNANG_SPACE_KEY=…       # init이 적음(화면에 안 보임). 이 공간에만 쓸 수 있음
```

| 하는 일 | 서버 함수 |
|---|---|
| report | `mac_report_decision(p_key, p_decision)` → id |
| 중복 확인·대기 확인·answered 조회 | `mac_list_decisions(p_key, p_head, p_status)` |
| delivered·done·result | `mac_set_result(p_key, p_id, p_patch)` — `p_patch.expect_status`가 있으면 그 상태일 때만 바꿈(한 번만 전달) |
| register·watch 신호 | `mac_upsert_session(p_key, p_head, p_project, p_desc, p_state)` |
| 폰 알림 | Edge Function `notify` + `x-nangnang-key` 헤더 |

`init`(공간 만들기)만은 service role 키가 필요합니다. `NANGNANG_SPACE_KEY`가 없으면 전처럼 service role REST를 씁니다.

## follow가 보내는 블록

- 기본: `→ 보류:` 줄이 있고 `→ 결정:`·`→ 처리:`가 없는 블록 — 자동사냥이 사람에게 넘긴 것
- `--all-open`: `→ 결정:`·`→ 처리:`가 없는 블록 전부
- 보낸 번호는 상태 파일에 적어 두 번 보내지 않습니다: 옛 `mac/.nangnang-state.json`이 있으면 그것, 없으면 `~/.config/nangnang/state-<head>.json`. 같은 헤드·번호가 DB에 이미 있어도 건너뜁니다.
- 첫 실행 때는 지금 있는 블록을 모두 '본 것'으로 적고 보내지 않습니다(그 뒤 새로 생긴 블록부터). 옛 블록도 보내려면 `--include-existing`(follow·watch --follow·start 모두).

## 백그라운드로 켜 두기 (start)

```bash
nangnang start --notes ~/path/head-N-notes.md --head N   # pid·로그: ~/.config/nangnang/N.pid · N.log
nangnang status
nangnang stop --head N
```

- `stop`은 pid 파일의 프로세스가 `nangnang.py watch`일 때만 끕니다(pid 재사용으로 다른 프로세스를 끄지 않음).
- 맥을 켤 때 자동으로 띄우려면 직접 등록하세요(이 CLI는 설치하지 않습니다). 예: 로그인 항목에 위 `start` 한 줄을 넣은 셸 스크립트, 또는 `~/Library/LaunchAgents`에 plist를 직접 만들기.

## Claude Code 세션을 열면 자동으로 켜기 (hook)

```bash
nangnang hook print --notes ~/path/head-N-notes.md --head N          # 설정 조각만 보기
nangnang hook install --project ~/path/project --notes ~/path/head-N-notes.md --head N
nangnang hook uninstall --project ~/path/project --head N
```

- `install`은 그 폴더의 `.claude/settings.local.json`에만 씁니다(git 제외 파일). 기존 파일은 `settings.local.json.bak-<시각>`으로 복사한 뒤 `hooks.SessionStart`에 한 항목만 더하고, 같은 헤드 항목이 있으면 건너뜁니다.
- 넣는 명령은 `nangnang start --notes … --head N`(이미 돌면 그대로, 출력은 버리고 실패해도 세션을 막지 않음)이고, 끝에 `# nangnang-hook:N` 표시가 있어 `uninstall`이 우리 항목만 뺍니다.
- `~/.claude/settings.json`(전역)에는 쓰지 않습니다.

## 테스트

```bash
python3 -m unittest discover -s mac
```
