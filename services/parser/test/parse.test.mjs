// 형식별 회귀 테스트 (§9.3). fixtures/ 에 실제 공모전 문서를 추가하면 자동으로 검사한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { handleParse, createServer } from "../server.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, "fixtures");

test("rejects unsupported extension", async () => {
  const r = await handleParse(Buffer.from("hello"), "a.exe");
  assert.equal(r.status, 415);
});

test("corrupt hwp is not reported as success", async () => {
  const r = await handleParse(Buffer.from("this is not a real hwp file"), "broken.hwp");
  assert.notEqual(r.status, 200);
  assert.equal(r.body.success, false);
});

test("health endpoint", async () => {
  const server = createServer().listen(0);
  const { port } = server.address();
  const res = await fetch(`http://127.0.0.1:${port}/healthz`);
  assert.equal(res.status, 200);
  server.close();
});

if (existsSync(fixtures)) {
  for (const name of readdirSync(fixtures).filter((n) => /\.(hwp|hwpx|hwpml)$/i.test(n))) {
    test(`fixture parses: ${name}`, async () => {
      const r = await handleParse(readFileSync(join(fixtures, name)), name);
      assert.equal(r.status, 200, r.body.error);
      assert.ok(r.body.markdown.length > 20);
    });
  }
}
