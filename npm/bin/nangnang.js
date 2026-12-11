#!/usr/bin/env node
// 냥냥 CLI npx 래퍼: 같은 패키지의 nangnang.py를 python3로 실행한다(인자·입출력 그대로, 종료코드 전달).
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, "..", "nangnang.py");
const python = process.env.NANGNANG_PYTHON || "python3";

if (!existsSync(script)) {
  console.error("nangnang.py가 패키지에 없습니다(npm pack의 prepack이 복사합니다).");
  process.exit(1);
}

const child = spawn(python, [script, ...process.argv.slice(2)], { stdio: "inherit" });

child.on("error", (err) => {
  if (err.code === "ENOENT") {
    console.error(`python3가 필요합니다(3.9 이상). 설치: https://www.python.org/downloads/ 또는 brew install python (다른 경로면 NANGNANG_PYTHON)`);
  } else {
    console.error(`python3 실행 실패: ${err.message}`);
  }
  process.exit(1);
});

for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => child.kill(sig));
}

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
