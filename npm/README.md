# nangnang (npx 래퍼)

냥냥 맥 CLI(`mac/nangnang.py`)를 `npx`로 실행하는 얇은 래퍼입니다. 의존성은 없고, 안에서 **python3**(3.9 이상)로 같은 패키지의 `nangnang.py`를 실행합니다.

```bash
npx nangnang --help
npx nangnang init --auto
npx nangnang start --notes ~/path/head-N-notes.md --head N
```

- 인자·입출력은 그대로 넘기고, 파이썬의 종료코드를 그대로 돌려줍니다.
- python3가 없으면 설치 안내 한 줄을 보이고 1로 끝납니다. 다른 파이썬을 쓰려면 `NANGNANG_PYTHON=/path/to/python3`.
- 설정(`.env` 찾는 순서 등)과 명령은 [mac/README.md](../mac/README.md)와 같습니다. npx로 쓸 때는 `~/.config/nangnang/.env`가 기본 자리입니다.

## 만들기

```bash
cd npm
npm pack          # prepack이 ../mac/nangnang.py를 복사(복사본은 git 제외)
```

아직 npm에 올리지 않았습니다.
