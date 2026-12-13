import assert from "node:assert/strict";
import test from "node:test";
import { clockLabel, focusChoices, focusSteps, focusTarget, minutesOfDay, placeSlots, timeLabel, timeLeft } from "../lib/dashboard.ts";

test("focus uses elapsed time across reloads, pausing and resuming without drifting", () => {
  const timer = { total: 60000, remaining: 60000, started: 1000, itemId: null };
  assert.equal(timeLeft(timer, 900), 60000);
  const paused = { ...timer, started: null, remaining: timeLeft(timer, 12000) };
  assert.equal(timeLeft(paused, 40000), 49000);
  const resumed = { ...paused, started: 40000 };
  assert.equal(timeLeft(resumed, 41000), 48000);
  assert.equal(timeLeft(resumed, 99000), 0);
  assert.equal(clockLabel(1), "00:01");
  assert.equal(clockLabel(0), "00:00");
  assert.equal(clockLabel(5400000), "90:00");
});

test("focus offers open leaves in queue order and omits archived and completed items", () => {
  const item = (id, parentId = null) => ({ id, parentId, completed: false, archived: false });
  const items = [
    item("project"), item("step", "project"), item("first", "step"),
    item("second", "project"), item("third"),
    { ...item("old", "third"), archived: true },
    { ...item("done", "third"), completed: true },
  ];
  assert.deepEqual(focusChoices(items).map(t => t.id), ["first", "second", "third"]);
  assert.deepEqual(focusChoices([]), []);
});

test("untimed entries stay off the hour grid and Toronto times respect DST", () => {
  assert.equal(minutesOfDay("2026-12-13"), undefined);
  assert.equal(minutesOfDay("invalidTdate"), undefined);
  assert.equal(minutesOfDay("2026-12-13T15:30:00Z", "America/Toronto"), 630);
  assert.equal(minutesOfDay("2026-06-13T15:30:00Z", "America/Toronto"), 690);
  assert.equal(timeLabel(0), "12:00 AM");
  assert.equal(timeLabel(720), "12:00 PM");
  assert.equal(timeLabel(1439), "11:59 PM");
});

test("overlapping blocks share space, reuse columns and return to full width at the boundary", () => {
  const slots = [{start: 660}, {start: 540, end: 660}, {}, {start: 550, end: 600}, {start: 600, end: 640}];
  const placed = placeSlots(slots);
  assert.deepEqual(placed.map(({from, to, column, columns}) => [from, to, column, columns]), [
    [540, 660, 0, 2], [550, 600, 1, 2], [600, 640, 1, 2], [660, 690, 0, 1],
  ]);
  assert.equal(slots[0].start, 660);
  const [late] = placeSlots([{start: 1439, end: 1500}]);
  assert.equal(late.to, 1440);
  assert.equal(late.to - late.from, 30);
  assert.equal(timeLabel(late.slot.start), "11:59 PM");
});

test("active timers keep their task, then explicit choices win over recent sessions", () => {
  const tasks = [{id:"first"}, {id:"recent"}, {id:"picked"}, {id:"done", completed:true}];
  const timer = { itemId: "recent" };
  assert.equal(focusTarget(tasks, timer, "picked").id, "recent");
  assert.equal(focusTarget(tasks, {itemId:"removed"}), undefined);
  assert.equal(focusTarget(tasks, null, "picked", "recent").id, "picked");
  assert.equal(focusTarget(tasks, null, undefined, "recent").id, "recent");
  assert.equal(focusTarget(tasks, null, undefined, "done").id, "first");
});

test("parent sessions expose real subtasks in order, across nested levels and stale links", () => {
  const task = (id,parentId=null) => ({ id, parentId, completed:false, section:"projects", groupName:"A" });
  const root = task("project");
  const tasks = [root, task("branch","project"), task("one","branch"),
    {...task("two","project"),completed:true}, {...task("other","project"),groupName:"B"}];
  assert.deepEqual(focusSteps(tasks,root).map(t=>t.id), ["one","two"]);
  assert.deepEqual(focusSteps(tasks,tasks[2]), []);
  root.parentId = "branch";
  assert.deepEqual(focusSteps(tasks,root).map(t=>t.id), ["one","two"]);
});
