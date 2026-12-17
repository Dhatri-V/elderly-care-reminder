import { useMemo, useState } from "react";
import { fromUtc } from "../api.js";
import { dayIn, doseTime, useApp } from "../app-context.js";
import { Icon, Loaded, useLoad } from "../ui.jsx";

const monthValue = (date, timeZone) => dayIn(date, timeZone).slice(0, 7);
const isoDay = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function datesFor(month) {
  const [year, value] = month.split("-").map(Number);
  const last = new Date(year, value, 0).getDate();
  return Array.from({ length: last }, (_, index) => new Date(year, value - 1, index + 1));
}

function status(doses) {
  if (!doses.length) return "none";
  const taken = doses.filter((dose) => dose.status === "taken").length;
  const missed = doses.filter((dose) => dose.status === "missed").length;
  if (taken === doses.length) return "taken";
  if (missed === doses.length) return "missed";
  return missed ? "mixed" : "none";
}

export default function History() {
  const { call, elder, lang } = useApp();
  const [month, setMonth] = useState(() => monthValue(new Date(), elder.timezone));
  const [selected, setSelected] = useState(null);
  const days = useMemo(() => datesFor(month), [month]);
  const from = isoDay(days[0]);
  const to = isoDay(days.at(-1));
  const result = useLoad(async () => {
    const [doses, medicines] = await Promise.all([
      call(`/elders/${elder.id}/doses?from=${from}&to=${to}`),
      call(`/elders/${elder.id}/medicines`),
    ]);
    const schedules = await Promise.all(medicines.map((medicine) => call(`/medicines/${medicine.id}/schedules`)));
    return { doses, medicines, schedules: schedules.flat() };
  }, [elder.id, from, to]);

  return <section className="stack history-page"><header className="page-head no-print"><div><h1>Dose history</h1><p className="muted">Choose a month to review or print for the doctor.</p></div><div className="row"><input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /><button className="btn" onClick={() => window.print()}><Icon name="print" /> Print for doctor</button></div></header><Loaded result={result}>{(data) => <Report data={data} days={days} selected={selected} setSelected={setSelected} elder={elder} lang={lang} />}</Loaded></section>;
}

function Report({ data, days, selected, setSelected, elder, lang }) {
  const byDay = new Map();
  for (const dose of data.doses) {
    const day = dayIn(fromUtc(dose.scheduled_at), elder.timezone);
    byDay.set(day, [...(byDay.get(day) ?? []), dose]);
  }
  const selectedDoses = selected ? byDay.get(selected) ?? [] : [];
  const medicine = (id) => data.medicines.find((item) => item.id === id);
  return <><article className="print-report"><h1>{elder.name}'s medicine report</h1><p>{days[0].toLocaleDateString()} to {days.at(-1).toLocaleDateString()}</p><h2>Medicines and adherence</h2><table><thead><tr><th>Medicine</th><th>Schedule</th><th>Adherence</th></tr></thead><tbody>{data.medicines.map((item) => { const doses = data.doses.filter((dose) => dose.medicine_id === item.id); const taken = doses.filter((dose) => dose.status === "taken").length; const schedule = data.schedules.find((entry) => entry.medicine_id === item.id); return <tr key={item.id}><td>{item.name}{item.strength && ` (${item.strength})`}</td><td>{schedule?.pattern ?? "As needed"}</td><td>{doses.length ? `${Math.round((taken * 100) / doses.length)}% (${taken}/${doses.length})` : "No doses"}</td></tr>; })}</tbody></table></article><section className="calendar no-print" aria-label="Dose history calendar">{days.map((day) => { const key = isoDay(day); const dayDoses = byDay.get(key) ?? []; return <button key={key} className={`calendar-day ${status(dayDoses)}`} onClick={() => setSelected(key)}><strong>{day.getDate()}</strong><span>{dayDoses.length ? status(dayDoses) : "No doses"}</span></button>; })}</section>{selected && <section className="card no-print"><h2>{selected}</h2>{selectedDoses.length ? <ul className="list">{selectedDoses.map((dose) => <li key={dose.id} className="list-row"><strong>{doseTime(dose, elder.timezone, lang)} {medicine(dose.medicine_id)?.name}</strong><span className={`chip ${dose.status}`}>{dose.status}</span></li>)}</ul> : <p>No doses were scheduled.</p>}</section>}</>;
}
