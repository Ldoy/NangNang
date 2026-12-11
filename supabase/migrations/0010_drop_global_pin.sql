-- 냥냥 v1.2 정리: 전역 PIN 지우기. 0008에서 옛 전역 RPC를 지운 뒤로 쓰는 곳이 없다
-- (함수 본문·pg_depend 참조 0 확인. 기본 공간 PIN은 0005에서 spaces.pin_hash로 옮김).
-- 공간별 PIN(private.check_space_pin, private.pin_fail_<공간>)은 그대로.

drop function private.check_pin(text);
drop table public.app_pin;
drop sequence private.pin_fail_idx;
drop sequence private.pin_fail_ts_0;
drop sequence private.pin_fail_ts_1;
drop sequence private.pin_fail_ts_2;
drop sequence private.pin_fail_ts_3;
drop sequence private.pin_fail_ts_4;
