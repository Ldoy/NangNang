# 미룬 일 (Deferred Work)

## 2026-12-10

- [ ] notify 실제 웹 푸시 발송 확인 (S4)
- [ ] 시연 뒤 데모 PIN 교체 — 세션 기록에 한 번 노출 (S4)
- [ ] PIN 잠금이 전역이라 남이 사장을 10분 잠글 수 있음 (S9)
- [ ] Vercel 프로젝트 env를 대시보드에 등록 — 지금은 -b 빌드 env (S6)
- [ ] Vercel git 연결 없음 — main 머지가 자동 배포 안 됨 (릴리스 v0)
- [ ] 프리뷰 배포 SSO 보호로 302 (S10)
- [ ] 실제 결정 행 확정→Realtime 흐름 확인 (S6)
- [ ] 데모 영상 주소 DEMO_VIDEO_URL 채우기 (S8)
- [ ] CLI가 notify 응답 코드 출력 (S5)
- [ ] notify 함수 v2~v4 배포 기록 확인 (S4)
- [ ] dev-system 설치·develop 흐름 정식화 (시연 뒤)

## 2026-12-11

- [ ] sessions 실데이터 화면 확인 (v1.0 PR #27)
- [ ] 세션 피드 모드에 '나중에' 없음 (PR #27)
- [ ] follow 첫 실행 때 '→ 보류'인데 결정 줄 없는 옛 블록을 보냄 — DB에 있으면 건너뜀 (PR #29)
- [ ] 공간 알림 실기기 확인 (PR #33)
- [ ] 공간 구독 저장 PIN 오류 때 PIN 안 지움 (PR #33)
- [ ] /s 공간 신호 원격 확인 (PR #40)
- [ ] 비공개 채널(realtime.messages RLS) 검토 (PR #40)
- [ ] notify deno check 못 함 — 로컬에 deno 없음 (PR #42)
- [ ] npm publish 뒤 사용법을 'npx nangnang'으로 교체 (PR #45)
- [ ] 운영 DB 적용 대기 0004~0010 + notify 배포 — 순서 0004~0007 → 앱 전환 배포 → 0008~0010, 0010은 app_pin 삭제라 적용 전 백업 (결재#48 보류)
- [ ] 원격 sessions 생기면 돌고 있는 옛 watch 재시작 (PR #26)
