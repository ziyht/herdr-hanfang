import test from "node:test";
import assert from "node:assert/strict";
import { CMD_LABEL, cmdState, commandRunning } from "../cmd.js";

const label = (value) => ({ [CMD_LABEL]: value });

test("cmdState: 认 run / ok / fail / end", () => {
  assert.equal(cmdState(label("run:1797402905730")), "run");
  assert.equal(cmdState(label("ok:1797402909766")), "ok");
  assert.equal(cmdState(label("fail:1797402917510")), "fail");
  assert.equal(cmdState(label("end:1797402901203")), "end");
});

test("cmdState: 没有钩子、没报过、写得看不懂时是 null", () => {
  assert.equal(cmdState(undefined), null);
  assert.equal(cmdState({}), null);
  assert.equal(cmdState({ [CMD_LABEL]: undefined }), null);
  assert.equal(cmdState(label("run:abc")), null);
  assert.equal(cmdState(label("run")), null);
  assert.equal(cmdState(label("paused:12")), null);
  assert.equal(cmdState(label("")), null);
});

test("commandRunning: 只有 run 算在跑", () => {
  assert.equal(commandRunning(label("run:1")), true);
  assert.equal(commandRunning(label("ok:2")), false);
  assert.equal(commandRunning(label("fail:3")), false);
  // shell 刚启动时报的 end:清掉旧的 run,不算在跑
  assert.equal(commandRunning(label("end:4")), false);
  assert.equal(commandRunning({}), false);
  assert.equal(commandRunning(undefined), false);
});
