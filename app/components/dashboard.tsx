"use client";

import { useEffect, useMemo, useState } from "react";
import { AgendaDialog } from "./agenda-dialog";
import { Glyph } from "./glyph";
import { Wilderness } from "./wilderness";
import { focusSteps, focusTarget, clockLabel, timeLabel, timeLeft, type Day, type Slot, type Timer } from "@/lib/dashboard";

type Action = { completed: boolean; id: string; content: string; groupName: string; parentId: string | null; dueDate: string | null; priority: string; section: string };
type Routine = { id: string; content: string; done: boolean; count: number; target: number | null };
export type DashboardProps = {
  userId: string;
  today: string;
  actions: Action[];
  focusTasks: Action[];
  savingDaily: Set<string>;
  queue: Action[];
  labels: Map<string, string>;
  routines: Routine[];
  excluded: boolean;
  dailyLoading: boolean;
  open: (view: "now" | "daily" | "agenda") => void;
  openTask: (id: string) => void;
  capture: () => void;
  complete: (id: string) => void;
  completeDaily: (id: string, date: string, done: boolean) => Promise<void>;
};

type RecordEntry = { stepId?: string; total?: number; itemId: string | null; end: number; duration: number; thread: string };
type FocusState = { timer: Timer | null; log: RecordEntry[] };
const empty: FocusState = { timer: null, log: [] };

function readFocus(key: string): FocusState {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!value || !Array.isArray(value.log) || (value.timer && !Number.isFinite(value.timer.remaining))) return empty;
    return value;
  } catch { return empty; }
}

function Focus({ userId, actions, focusTasks, labels, complete }: Pick<DashboardProps, "userId" | "actions" | "focusTasks" | "labels" | "complete">) {
  const key = "ink-and-iron-focus-v1:" + userId;
  const [state, setState] = useState(() => readFocus(key));
  const [minutes, setMinutes] = useState(() => (state.timer?.total || state.log[0]?.total || 1500000) / 60000);
  const [still, setStill] = useState(() => {
    try { return localStorage.getItem(key + ":still") === "true"; } catch { return false; }
  });
  const [choice, setChoice] = useState<string>();
  const [panel, setPanel] = useState<"room" | "picker" | "log" | "thread" | null>(null);
  const [thread, setThread] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [warning, setWarning] = useState("");
  const { log, timer } = state;
  const item = focusTarget(focusTasks, timer, choice, log[0]?.itemId, actions[0]);
  const options = focusTasks.filter(task => !task.completed);
  const steps = useMemo(() => focusSteps(focusTasks, item), [focusTasks, item]);
  const openSteps = steps.filter(t => !t.completed);
  const preferred = timer?.stepId ?? (item && log[0]?.itemId === item.id ? log[0].stepId : undefined);
  const step = openSteps.find(t => t.id === preferred) ?? openSteps[0];
  const stepId = step?.id;
  const itemId = item?.id ?? null;
  const context = item && ((item.parentId && labels.get(item.parentId)) || item.groupName || (item.section === "now" ? "Now" : "Projects"));
  const label = item?.content || (timer?.itemId ? "Task no longer open" : "Open focus");
  const previous = item && log.find(entry => entry.itemId === item.id)?.thread;
  const left = timer ? timeLeft(timer, now) : 0;
  const running = timer && timer.started !== null && left > 0;
  const status = !timer ? "Focus session" : !left ? "Time’s up" : running ? "In focus" : "Paused";

  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key === key + ":still") setStill(event.newValue === "true");
      if (event.key !== key) return;
      setChoice(undefined);
      setThread("");
      setState(readFocus(key));
      setNow(Date.now());
      setPanel(null);
    };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [key]);

  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, 500);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", tick);
    };
  }, [running]);

  function save(next: FocusState) {
    setState(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setWarning("");
    } catch {
      setWarning("Focus storage unavailable. This session will only last while Dashboard is open.");
    }
  }

  function start() {
    const time = Date.now();
    const total = minutes * 60000;
    setNow(time);
    save({ log, timer: { itemId, stepId, started: time, total, remaining: total } });
    setPanel("room");
  }

  function togglePause() {
    if (!timer) return;
    const time = Date.now();
    setNow(time);
    save({ log, timer: { ...timer, remaining: timeLeft(timer, time), started: timer.started === null ? time : null } });
  }

  function finish(end: number, note = "") {
    if (!timer) return;
    const entry = { itemId: timer.itemId, stepId, total: timer.total, duration: timer.total - timeLeft(timer, end), end, thread: note };
    save({ timer: null, log: [entry, ...log].slice(0, 100) });
    setPanel(null);
    setChoice(undefined);
    setThread("");
  }

  return <>
    <div className="focus-banner">
      <Wilderness still={still}/>
      <div className="db-caption"><Glyph name="timer" size={16}/>{status}</div>
      <h2>{label}</h2>
      {item && <small className="focus-path"><Glyph name="branch" size={14}/> {step ? step.content : context}</small>}
      {previous && <p className="focus-cue">{previous}</p>}
      <div className="db-tools">
        {timer ? <button className="db-primary" onClick={() => setPanel("room")}>{clockLabel(left)} · Open session</button> : <>
          <button className="db-primary" onClick={start}><Glyph name="play" size={14}/>Start focus</button>
          <select aria-label="Session length" value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
            {[10, 15, 25, 45, 60, 90].map(n => <option key={n} value={n}>{n} min</option>)}
          </select>
          {options.length > 1 && <button className="db-action" onClick={() => setPanel("picker")}><Glyph name="swap" size={15}/>Swap</button>}
        </>}
      </div>
    </div>
    <button className="db-action db-history" onClick={() => setPanel("log")}><Glyph name="history" size={16}/>Session log</button>
    {warning && <p role="alert">{warning}</p>}
    {panel === "picker" && <AgendaDialog title="Choose a focus task" onClose={() => setPanel(null)}>
      <div className="focus-list">{options.map(action =>
        <button key={action.id} onClick={() => { setChoice(action.id); setPanel(null); }}>
          <span className="focus-option">{action.parentId && <Glyph name="branch" size={15}/>}{action.content}</span><small>{(action.parentId && labels.get(action.parentId)) || action.groupName || action.section}</small>
        </button>)}</div>
    </AgendaDialog>}
    {panel === "log" && <AgendaDialog title="Session log" onClose={() => setPanel(null)}>
      <div className="focus-list">
        <p>Last 100 sessions in this browser. Notes are private to this account.</p>
        {!log.length && <p>Your sessions will appear here when you end them.</p>}
        {log.map(entry => <article key={entry.end}>
          <strong>{entry.itemId ? labels.get(entry.itemId) || "Unavailable task" : "Open focus"}</strong>
          <small>{new Date(entry.end).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · {entry.duration < 60000 ? "Under a minute" : Math.floor(entry.duration / 60000) + " min"}</small>
          {entry.stepId && labels.has(entry.stepId) && <small>↳ {labels.get(entry.stepId)}</small>}
          {entry.thread && <p>{entry.thread}</p>}
        </article>)}
      </div>
    </AgendaDialog>}
    {timer && (panel === "room" || panel === "thread") &&
      <AgendaDialog title="Focus session" className="focus-room" onClose={() => setPanel(null)} header={<>
        <div className="focus-brand"><span aria-label="Ink & Iron" role="img"/> <b>/</b> focus</div>
        <button className="wind-switch" title={still ? "Enable background motion" : "Stop background motion"}
          aria-label="Background motion" aria-pressed={!still} onClick={() => {
            setStill(!still);
            try { localStorage.setItem(key + ":still", String(!still)); } catch { /* Current session only. */ }
          }}><Glyph name="wind" size={18}/></button>
      </>}>
        <Wilderness still={still}/>
        <div className="focus-body">
          <div className="focus-status" role="status"><i data-running={!!running}/>{status}{context && <><b>/</b><Glyph name="branch" size={14}/>{context}</>}</div>
          <h2>{label}</h2>
          {panel === "room" && timer && steps.length > 0 && <div className="focus-steps">
            <label><Glyph name="branch" size={16}/>
              <select aria-label="Current subtask" value={step?.id ?? ""} disabled={!step}
                onChange={e => save({log, timer: {...timer, stepId: e.target.value}})}>
                {!step && <option value="">All steps done</option>}
                {steps.map(t => <option key={t.id} value={t.id} disabled={t.completed}>{t.completed ? "✓ " : ""}{t.content}</option>)}
              </select>
            </label>
            <span>{steps.length - openSteps.length}/{steps.length}</span>
          </div>}
          {previous && <p className="room-thread">{previous}</p>}
          {panel === "room" ? <>
            <div className="focus-clock" role="timer">
              <svg viewBox="0 0 200 200" aria-hidden="true">
                <circle cx="100" cy="100" r="97" strokeDasharray="1 4.08" strokeWidth="6"/>
                <circle cx="100" cy="100" r="87" pathLength="1" strokeDasharray={`${left / timer.total} 1`} transform="rotate(-90 100 100)"/>
              </svg>{clockLabel(left)}
            </div>
            <div className="db-tools">
              {left > 0 && <button className="db-primary" onClick={togglePause}>{running ? "Pause" : "Resume"}</button>}
              {step ? <button className="db-secondary" onClick={() => complete(step.id)}>Complete step</button>
                : item && <button className="db-secondary" onClick={() => { finish(Date.now()); complete(item.id); }}>Complete task</button>}
              <button className="db-secondary" onClick={() => finish(Date.now())}>End session</button>
            </div>
            <div className="db-tools">
              {item && <button className="db-action" onClick={() => { if (running) togglePause(); setPanel("thread"); }}>Leave a thread</button>}
              <button className="db-action" onClick={() => setPanel(null)}>Back to Dashboard</button>
            </div>
          </> : <form onSubmit={e => { e.preventDefault(); if (thread.trim()) finish(Date.now(), thread.trim()); }}>
            <label>Where should you pick up next time?
              <textarea maxLength={500} value={thread} required onChange={e => setThread(e.target.value)} />
            </label>
            <div className="db-tools">
              <button className="db-primary" disabled={!thread.trim()}>Save and end session</button>
              <button type="button" className="db-secondary" onClick={() => setPanel("room")}>Back</button>
            </div>
          </form>}
          {warning && <p role="alert">{warning}</p>}
        </div>
      </AgendaDialog>}
  </>;
}

export function DayStrip({ days, selected, onSelect }: { days: Day[]; selected: string; onSelect: (key: string) => void }) {
  return <div className="day-strip">{days.map(day =>
    <button key={day.key} aria-pressed={day.key === selected} aria-label={day.date.toLocaleDateString(undefined, { dateStyle: "full" })} onClick={() => onSelect(day.key)}>
      <small>{day.date.toLocaleDateString(undefined, { weekday: "short" })}</small>{day.date.getDate()}
    </button>)}</div>;
}

export function Dashboard(props: DashboardProps & { days: Day[]; agenda: (date: string, slot?: Slot) => void; calendarNotice: string }) {
  const { days, today, agenda, open, queue, routines } = props;
  const [selection, setSelection] = useState("");
  const day = days.find(d => d.key === (selection || today)) ?? days[0];
  const [error, setError] = useState("");
  const due = props.actions.filter(t => t.dueDate && t.dueDate <= today).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const sectionLink = (text: string, onClick: () => void) => <button className="db-action" onClick={onClick}>{text}<Glyph name="arrow" size={15}/></button>;
  return <div className="dashboard">
    <div className="db-title"><Glyph name="sun" size={25}/><h1>{new Date(today + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</h1></div>
    <div className="db-columns">
      <div>
        <Focus userId={props.userId} focusTasks={props.focusTasks} actions={props.actions} labels={props.labels} complete={props.complete} />
        <section>
          <div className="db-heading"><h2>Now <small>{queue.length}</small></h2>{sectionLink("Open queue", () => open("now"))}</div>
          {queue.slice(0, 5).map(t => <div className="db-line" key={t.id}>
            <button className="db-check" aria-label={"Complete " + t.content} onClick={() => props.complete(t.id)}><Glyph name="check" size={13}/></button>
            <button className="db-task" onClick={() => props.openTask(t.id)}>{t.content}
              {t.parentId && props.labels.has(t.parentId) && <small>{props.labels.get(t.parentId)}</small>}
            </button>
            {t.priority !== "none" && <small className={"db-priority " + t.priority}>{t.priority}</small>}
          </div>)}
          {!queue.length && <p>Your queue is clear.</p>}
          <button className="db-action db-add" onClick={props.capture}><Glyph name="plus" size={16}/>Add to Now</button>
        </section>
        {due.length > 0 && <section>
          <div className="db-heading"><h2>Due by today <small>{due.length}</small></h2>{sectionLink("Agenda", () => agenda(today))}</div>
          {due.slice(0, 4).map(t => <button className="db-due" key={t.id} onClick={() => props.openTask(t.id)}>
            <span>{t.content}</span><small>{t.dueDate === today ? "Today" : new Date(t.dueDate + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })}</small>
          </button>)}
        </section>}
      </div>
      <div className="db-side">
        <section>
          <div className="db-heading"><h2>{day.key === today ? "Today" : day.date.toLocaleDateString(undefined, { weekday: "long" })}</h2>{sectionLink("Agenda", () => agenda(day.key))}</div>
          <DayStrip days={days} selected={day.key} onSelect={setSelection}/>
          {props.calendarNotice && <p role="status">{props.calendarNotice}</p>}
          <div className="day-schedule" key={day.key}>
            {day.slots.slice(0, 6).map(slot => <button key={slot.source + slot.id} onClick={() => agenda(day.key, slot)}>
              <time>{slot.start === undefined ? "All day" : timeLabel(slot.start)}</time>
              <span className={`slot-${slot.source} ${slot.done ? "slot-done" : ""}`}>{slot.title}<small>{slot.detail}</small></span>
            </button>)}
            {!day.slots.length && !props.calendarNotice && <p>Nothing scheduled for this day.</p>}
            {day.slots.length > 6 && sectionLink("See all " + day.slots.length + " entries", () => agenda(day.key))}
          </div>
        </section>
        <section>
          <div className="db-heading"><h2>Daily <small>{routines.filter(r => r.done).length}/{routines.length}</small></h2>{sectionLink("Tracker", () => open("daily"))}</div>
          {props.dailyLoading ? <p>Loading routines…</p> : props.excluded ? <p>Today is excluded from tracking.</p> :
            !routines.length ? <p>No routines scheduled today.</p> : routines.map(r =>
              <div className="db-line db-routine" key={r.id}>
                <button className="db-check" aria-label={(r.done ? "Uncheck " : "Complete ") + r.content} aria-pressed={r.done} disabled={props.savingDaily.has(r.id)} onClick={async () => {
                  setError("");
                  try { await props.completeDaily(r.id, today, !r.done); }
                  catch { setError("Could not save that routine. Try again."); }
                }}><Glyph name="check" size={13}/></button>
                <span>{r.content}</span>{r.target && <small>{r.count}/{r.target} this week</small>}
              </div>)}
          {error && <p role="alert">{error}</p>}
        </section>
      </div>
    </div>
  </div>;
}
