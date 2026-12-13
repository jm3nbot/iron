import { placeSlots, timeLabel, type Day, type Slot } from "@/lib/dashboard";
import { DayStrip } from "./dashboard";

export function AgendaWeek({ days, selected, today, select, move, goToday }: {
  days: Day[];
  selected: string;
  today: string;
  select: (key: string, slot?: Slot) => void;
  move: (amount: number) => void;
  goToday: () => void;
}) {
  const layout = days.map(day => ({ ...day, blocks: placeSlots(day.slots), untimed: day.slots.filter(s => s.start === undefined) }));
  const all = layout.flatMap(d => d.blocks);
  const start = Math.floor(Math.min(480, ...all.map(b => b.from)) / 60);
  const end = Math.ceil(Math.max(1080, ...all.map(b => b.to)) / 60);
  const dateTitle = (d: Date) => d.toLocaleDateString(undefined, {month: "short", day: "numeric"});
  return <div className="agenda-week">
    <div className="agenda-month-head">
      <strong>{dateTitle(days[0].date)} – {dateTitle(days[6].date)}, {days[6].date.getFullYear()}</strong>
      <div className="agenda-month-actions">
        <button type="button" onClick={() => move(-7)} aria-label="Previous week">←</button>
        <button type="button" onClick={goToday}>Today</button>
        <button type="button" onClick={() => move(7)} aria-label="Next week">→</button>
      </div>
    </div>
    <DayStrip days={days} selected={selected} onSelect={select}/>
    <div className="week-grid" key={days[0].key}>
      <div className="week-corner">All day</div>
      {layout.map(day => <div key={day.key} className="week-untimed">
        {day.untimed.slice(0, 2).map(s => <button key={s.source+s.id} title={s.title} className={`slot-${s.source} ${s.done ? "slot-done" : ""}`} onClick={() => select(day.key,s)}>{s.title}</button>)}
        {day.untimed.length > 2 && <button onClick={() => select(day.key)}>+{day.untimed.length - 2} more</button>}
      </div>)}
      <div className="week-scale">{Array.from({length:end-start}, (_,i) =>
        <time key={i}>{timeLabel((i+start)*60).replace(":00","")}</time>)}</div>
      {layout.map(day => <div className={`week-column ${day.key===selected?"chosen":""} ${today===day.key?"current":""}`} key={day.key}>
        <button className="week-pick" aria-label={`View ${day.key}, ${day.slots.length} entries`} onClick={() => select(day.key)}/>
        {day.blocks.map(({slot,from,to,column,columns}) => {
          const time = timeLabel(slot.start ?? from);
          const label = time + " · " + slot.title;
          return <button key={slot.source+slot.id} className={`week-block slot-${slot.source} ${slot.done ? "slot-done" : ""}`}
            title={label} aria-label={label} onClick={() => select(day.key,slot)}
            style={{top: ((from/60-start)/(end-start))*100+"%",height: (to-from)/60/(end-start)*100+"%",left: column/columns*100+"%",width: 100/columns+"%"}}>
            <span>{slot.title}</span>{to-from>=60 && <small>{time}</small>}
          </button>;
        })}
      </div>)}
    </div>
  </div>;
}
