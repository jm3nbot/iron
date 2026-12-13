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
