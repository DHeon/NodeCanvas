import assert from "node:assert/strict";
import { test } from "node:test";
import { gridBackground } from "../src/features/workspace/canvas-grid";
import {
  canvasCursor,
  KNIFE_CURSOR,
} from "../src/features/workspace/workspace-interaction";

const idle = {
  panning: false,
  spaceHeld: false,
  knife: false,
  connecting: false,
  tool: "select" as const,
};

test("포인터 모양은 지금 하는 동작을 먼저 따른다", () => {
  assert.equal(canvasCursor(idle), "default");
  assert.equal(canvasCursor({ ...idle, tool: "pen" }), "crosshair");
  assert.equal(canvasCursor({ ...idle, tool: "eraser" }), "none");
  assert.equal(canvasCursor({ ...idle, connecting: true }), "crosshair");
  assert.equal(canvasCursor({ ...idle, knife: true }), KNIFE_CURSOR);
  assert.equal(canvasCursor({ ...idle, knife: true, spaceHeld: true }), "grab");
  assert.equal(
    canvasCursor({ ...idle, panning: true, spaceHeld: true, tool: "eraser" }),
    "grabbing",
  );
});

test("점 격자 간격은 축소할수록 넓어져 화면에서 18px 아래로 좁아지지 않는다", () => {
  assert.equal(gridBackground(1).tile, "24px 24px");
  for (const zoom of [0.1, 0.25, 0.5, 0.74, 1, 2]) {
    const step = Number.parseFloat(gridBackground(zoom).tile);
    assert.ok(step >= 18, `zoom ${zoom}: ${step}px`);
  }
  assert.match(gridBackground(0.5).image, /^radial-gradient\(circle, /);
});
