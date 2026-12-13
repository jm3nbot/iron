export type Slot = {
  id: string;
  source: "workspace" | "event" | "task" | "quercus";
  title: string;
  detail: string;
  start?: number;
  end?: number;
  done?: boolean;
};

export type Day = { key: string; date: Date; slots: Slot[] };

export function minutesOfDay(value?: string | null, timeZone?: string) {
  if (!value || !value.includes("T")) return undefined;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return undefined;
  if (!timeZone) return date.getHours() * 60 + date.getMinutes();
  const [h, m] = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone })
    .format(date).split(":").map(Number);
  return h * 60 + m;
}

export function timeLabel(minutes: number) {
  const h = Math.floor(minutes / 60);
  return `${h % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${h >= 12 && h < 24 ? "PM" : "AM"}`;
}

// Lay out overlapping events independently for each connected group of times.
export function placeSlots(slots: Slot[]) {
  const result: { slot: Slot; from: number; to: number; column: number; columns: number }[] = [];
  let ends: number[] = [];
  let group = 0;
  for (const slot of [...slots].sort((a, b) => (a.start ?? 0) - (b.start ?? 0))) {
    if (slot.start === undefined) continue;
    // Keep late deadlines tappable at the bottom of the day. Labels use the exact start.
    const from = Math.min(slot.start, 1440 - 30);
    const to = Math.min(1440, Math.max(from + 30, slot.end ?? 0));
    if (ends.every(end => end <= from)) {
      ends = [];
      group = result.length;
    }
    let column = ends.findIndex(end => end <= from);
    if (column < 0) {
      column = ends.length;
      for (let i = group; i < result.length; i++) result[i].columns = column + 1;
    }
    ends[column] = to;
    result.push({ slot, from, to, column, columns: ends.length });
  }
  return result;
}

export type Timer = {
  itemId: string | null;
  stepId?: string;
  total: number;
  remaining: number;
  started: number | null;
};

export function timeLeft(timer: Timer, now: number) {
  const spent = timer.started === null ? 0 : Math.max(0, now - timer.started);
  return Math.max(0, timer.remaining - spent);
}

export function clockLabel(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}

export function focusChoices<T extends { id: string; parentId: string | null; completed: boolean; archived: boolean }>(ordered: T[]) {
  const available = ordered.filter(t => !t.completed && !t.archived);
  const parents = new Set(available.map(item => item.parentId));
  return available.filter(item => !parents.has(item.id));
}

type FocusNode = { id: string; parentId: string | null; completed: boolean; section: string; groupName: string };

// Only a terminal step can be checked in a focus session. Keep the tree order
// and ignore stale cross-project links and cycles from older workspaces.
export function focusSteps<T extends FocusNode>(tasks: T[], root: T | undefined) {
  const steps: T[] = [];
  if (!root) return steps;
  const children = new Map<string, T[]>();
  for (const task of tasks) {
    if (!task.parentId || task.section !== root.section || task.groupName !== root.groupName) continue;
    const group = children.get(task.parentId) ?? [];
    group.push(task);
    children.set(task.parentId, group);
  }
  const seen = new Set([root.id]);
  const visit = (task: T) => {
    if (seen.has(task.id)) return;
    seen.add(task.id);
    const nested = children.get(task.id);
    if (nested?.some(child => !child.completed) && !task.completed) nested.forEach(visit);
    else steps.push(task);
  };
  children.get(root.id)?.forEach(visit);
  return steps;
}

export function focusTarget<T extends { id: string; completed: boolean }>(
  tasks: T[], timer: Pick<Timer, "itemId"> | null, choice?: string, latest?: string | null, fallback?: T,
) {
  const open = (id?: string | null) => tasks.find(t => t.id === id && !t.completed);
  // Never switch an active timer to another task when its source disappears.
  if (timer) return open(timer.itemId);
  return open(choice) ?? open(latest) ?? fallback ?? tasks.find(t => !t.completed);
}
