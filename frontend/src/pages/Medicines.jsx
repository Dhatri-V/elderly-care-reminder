import { useState } from "react";
import { dayIn, smallPhoto, useApp } from "../app-context.js";
import { useT } from "../i18n.jsx";
import { parsePattern } from "../pattern.js";
import { Empty, Field, Icon, Loaded, Modal, Segmented, useConfirm, useLoad, useSubmit, useToast, focusFirstError } from "../ui.jsx";
import { fraction } from "../words.js";
import { MedicinePhoto } from "./Today.jsx";

const SLOTS = ["morning", "afternoon", "night"];
const DEFAULT_TIMES = { morning: "08:00", afternoon: "13:00", night: "20:00" };

export default function Medicines() {
  const { call, elder } = useApp();
  const t = useT();
  const [view, setView] = useState("list");
  const [editing, setEditing] = useState(null); // {medicine?} for the medicine form
  const [scheduling, setScheduling] = useState(null); // medicine to add a schedule to

  const result = useLoad(async () => {
    const medicines = await call(`/elders/${elder.id}/medicines`);
    const schedules = await Promise.all(medicines.map((m) => call(`/medicines/${m.id}/schedules`)));
    return medicines.map((m, i) => ({ ...m, schedules: schedules[i] }));
  }, [elder.id]);

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <p className="eyebrow">{elder.name}</p>
          <h1>{t("medicines")}</h1>
        </div>
        <button className="btn" onClick={() => setEditing({})}>
          <Icon name="plus" /> {t("addMedicine")}
        </button>
      </header>

      <Segmented
        name="view"
        label={t("view")}
        value={view}
        onChange={setView}
        options={[
          ["list", t("allMedicines")],
          ["plan", t("dailyPlan")],
        ]}
      />

      <Loaded result={result}>
        {(medicines) =>
          medicines.length === 0 ? (
            <div className="card">
              <Empty icon="pill" title={t("noMedicines")}>
                <p className="muted">{t("noMedicinesHint")}</p>
                <button className="btn" onClick={() => setEditing({})}>
                  <Icon name="plus" /> {t("addMedicine")}
                </button>
              </Empty>
            </div>
          ) : view === "plan" ? (
            <DailyPlan medicines={medicines} />
          ) : (
            <div className="cards">
              {medicines.map((m) => (
                <MedicineCard
                  key={m.id}
                  medicine={m}
                  onEdit={() => setEditing({ medicine: m })}
                  onSchedule={() => setScheduling(m)}
                  onChange={result.reload}
                />
              ))}
            </div>
          )
        }
      </Loaded>

      {editing && (
        <MedicineForm
          medicine={editing.medicine}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            result.reload();
          }}
        />
      )}
      {scheduling && (
        <ScheduleForm
          medicine={scheduling}
          onClose={() => setScheduling(null)}
          onSaved={() => {
            setScheduling(null);
            result.reload();
          }}
        />
      )}
    </div>
  );
}

function MedicineCard({ medicine: m, onEdit, onSchedule, onChange }) {
  const { call } = useApp();
  const t = useT();
  const toast = useToast();
  const confirm = useConfirm();
  const [submit] = useSubmit();
  const low = m.refill_threshold > 0 && m.stock_count <= m.refill_threshold;

  async function remove() {
    if (!(await confirm({ title: t("deleteMedicineQ", { name: m.name }), body: t("deleteMedicineBody") }))) return;
    if (await submit(() => call(`/medicines/${m.id}`, { method: "DELETE" }))) {
      toast(t("deleted"));
      onChange();
    }
  }

  async function removeSchedule(s) {
    if (!(await confirm({ title: t("deleteScheduleQ", { pattern: s.pattern }), body: t("deleteScheduleBody") }))) return;
    if (await submit(() => call(`/schedules/${s.id}`, { method: "DELETE" }))) {
      toast(t("deleted"));
      onChange();
    }
  }

  return (
    <article className="card medicine-card">
      <div className="row top">
        <MedicinePhoto medicine={m} size="lg" />
        <div className="grow">
          <h3>
            {m.name} <span className="muted">{m.strength}</span>
          </h3>
          <div className="row">
            {m.food_timing !== "any" && <span className="chip">{t(`food_${m.food_timing}`)}</span>}
            <span className={`chip ${low ? "warn" : ""}`}>
              {t("inStock", { n: fraction(m.stock_count) })}
              {low && ` · ${t("refillSoon")}`}
            </span>
          </div>
        </div>
        <div className="row">
          <button className="icon-btn" onClick={onEdit} aria-label={t("editName", { name: m.name })}>
            <Icon name="edit" />
          </button>
          <button className="icon-btn danger" onClick={remove} aria-label={t("deleteName", { name: m.name })}>
            <Icon name="trash" />
          </button>
        </div>
      </div>

      <div className="schedules">
        {m.schedules.length === 0 && <p className="muted">{t("noSchedule")}</p>}
        {m.schedules.map((s) => (
          <div key={s.id} className="schedule-row">
            <PatternPreview pattern={s.pattern} times={s} compact />
            <span className="muted small">
              {t("fromDate", { date: s.start_date })}
              {s.end_date && ` ${t("toDate", { date: s.end_date })}`}
            </span>
            <button
              className="icon-btn danger"
              onClick={() => removeSchedule(s)}
              aria-label={t("deleteScheduleQ", { pattern: s.pattern })}
            >
              <Icon name="trash" size={18} />
            </button>
          </div>
        ))}
        <button className="btn small ghost" onClick={onSchedule}>
          <Icon name="plus" size={18} /> {t("addSchedule")}
        </button>
      </div>
    </article>
  );
}

// Morning / afternoon / night with tablet icons. ½ shows as a half pill.
export function PatternPreview({ pattern, times, compact }) {
  const t = useT();
  const parsed = parsePattern(pattern);
  if (parsed.error) return null;
  const total = parsed.amounts.reduce((a, b) => a + b, 0);
  return (
    <div className={`pattern ${compact ? "compact" : ""}`} aria-label={`${pattern}`}>
      {SLOTS.map((slot, i) => (
        <div key={slot} className={`slot ${parsed.amounts[i] ? "" : "off"}`}>
          <span className="slot-name">{t(slot)}</span>
          <span className="pills" aria-hidden="true">
            {parsed.amounts[i] === 0
              ? "—"
              : [...Array(Math.floor(parsed.amounts[i]))].map((_, k) => <span key={k} className="tablet" />)}
            {parsed.amounts[i] % 1 !== 0 && <span className="tablet half" />}
          </span>
          <span className="slot-amount">
            {parsed.amounts[i] ? fraction(parsed.amounts[i]) : 0}
            {times && parsed.amounts[i] > 0 && <span className="muted"> · {times[`${slot}_time`].slice(0, 5)}</span>}
          </span>
        </div>
      ))}
      {!compact && <p className="muted small">{t("perDay", { n: fraction(total) })}</p>}
    </div>
  );
}

function PatternFields({ values, setValues, errors }) {
  const t = useT();
  const parsed = parsePattern(values.pattern);
  const set = (key) => (e) => setValues({ ...values, [key]: e.target.value });
  return (
    <>
      <Field label={t("doses")} hint={t("patternHint")} error={errors.pattern}>
        <input
          value={values.pattern}
          onChange={set("pattern")}
          placeholder="1-0-1"
          inputMode="text"
          autoComplete="off"
          aria-describedby="pattern-preview"
        />
      </Field>
      <div className="quick">
        {["1-0-1", "1-0-0", "0-0-1", "1-1-1", "½-0-½"].map((p) => (
          <button type="button" key={p} className="chip button" onClick={() => setValues({ ...values, pattern: p })}>
            {p}
          </button>
        ))}
      </div>
      <div id="pattern-preview" className="preview-box" aria-live="polite">
        {parsed.error ? <span className="muted">{t(parsed.error)}</span> : <PatternPreview pattern={values.pattern} />}
      </div>
      <div className="row three">
        {SLOTS.map((slot, i) =>
          parsed.amounts && parsed.amounts[i] === 0 ? null : (
            <Field key={slot} label={t(`${slot}Time`)}>
              <input type="time" value={values[`${slot}_time`]} onChange={set(`${slot}_time`)} required />
            </Field>
          ),
        )}
      </div>
      <div className="row two">
        <Field label={t("startDate")}>
          <input type="date" value={values.start_date} onChange={set("start_date")} required />
        </Field>
        <Field label={t("endDate")} hint={t("optional")} error={errors.end_date}>
          <input type="date" value={values.end_date} onChange={set("end_date")} />
        </Field>
      </div>
    </>
  );
}

function newSchedule(elder) {
  return {
    pattern: "1-0-1",
    morning_time: DEFAULT_TIMES.morning,
    afternoon_time: DEFAULT_TIMES.afternoon,
    night_time: DEFAULT_TIMES.night,
    start_date: dayIn(new Date(), elder.timezone),
    end_date: "",
  };
}

function scheduleErrors(values, t) {
  const errors = {};
  const parsed = parsePattern(values.pattern);
  if (parsed.error) errors.pattern = t(parsed.error);
  if (values.end_date && values.end_date < values.start_date) errors.end_date = t("endBeforeStart");
  return errors;
}

const scheduleBody = (v) => ({ ...v, end_date: v.end_date || null });

function MedicineForm({ medicine, onClose, onSaved }) {
  const { call, elder } = useApp();
  const t = useT();
  const toast = useToast();
  const [submit, busy] = useSubmit();
  const isNew = !medicine;
  const [values, setValues] = useState({
    name: medicine?.name ?? "",
    strength: medicine?.strength ?? "",
    photo_url: medicine?.photo_url ?? "",
    food_timing: medicine?.food_timing ?? "after",
    stock_count: medicine?.stock_count ?? "",
    refill_threshold: medicine?.refill_threshold ?? "",
  });
  const [schedule, setSchedule] = useState(newSchedule(elder));
  const [errors, setErrors] = useState({});
  const set = (key) => (e) => setValues({ ...values, [key]: e.target.value });

  async function pickPhoto(e) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      setValues({ ...values, photo_url: await smallPhoto(file) });
    } catch {
      toast(t("photoFailed"), "error");
    }
  }

  async function save(e) {
    e.preventDefault();
    const found = {};
    if (!values.name.trim()) found.name = t("required");
    if (values.stock_count !== "" && values.stock_count < 0) found.stock_count = t("notNegative");
    if (isNew) Object.assign(found, scheduleErrors(schedule, t));
    setErrors(found);
    if (Object.keys(found).length) return focusFirstError();

    const body = {
      ...values,
      name: values.name.trim(),
      strength: values.strength || null,
      photo_url: values.photo_url || null,
      stock_count: Number(values.stock_count || 0),
      refill_threshold: Number(values.refill_threshold || 0),
    };
    const ok = await submit(async () => {
      if (isNew) {
        const saved = await call(`/elders/${elder.id}/medicines`, { method: "POST", body });
        await call(`/medicines/${saved.id}/schedules`, { method: "POST", body: scheduleBody(schedule) });
      } else {
        await call(`/medicines/${medicine.id}`, { method: "PUT", body });
      }
    });
    if (ok) {
      toast(isNew ? t("medicineAdded", { name: body.name }) : t("saved"));
      onSaved();
    }
  }

  return (
    <Modal title={isNew ? t("addMedicine") : t("editName", { name: medicine.name })} onClose={onClose} wide>
      <form className="form" onSubmit={save} noValidate>
        <div className="row top">
          <div className="photo-pick">
            {values.photo_url ? (
              <img className="thumb xl" src={values.photo_url} alt={t("tabletPhoto")} />
            ) : (
              <span className="thumb xl placeholder" aria-hidden="true">
                <Icon name="camera" size={32} />
              </span>
            )}
            <label className="btn small ghost">
              <input type="file" accept="image/*" capture="environment" onChange={pickPhoto} className="visually-hidden" />
              {values.photo_url ? t("changePhoto") : t("addPhoto")}
            </label>
            {values.photo_url && (
              <button type="button" className="btn small ghost" onClick={() => setValues({ ...values, photo_url: "" })}>
                {t("removePhoto")}
              </button>
            )}
          </div>
          <div className="grow stack">
            <Field label={t("medicineName")} error={errors.name}>
              <input value={values.name} onChange={set("name")} placeholder="Metformin" autoFocus required />
            </Field>
            <Field label={t("strength")} hint={t("optional")}>
              <input value={values.strength} onChange={set("strength")} placeholder="500 mg" />
            </Field>
          </div>
        </div>

        <div className="field">
          <span className="field-label">{t("food")}</span>
          <Segmented
            name="food_timing"
            label={t("food")}
            value={values.food_timing}
            onChange={(v) => setValues({ ...values, food_timing: v })}
            options={["before", "after", "with", "any"].map((f) => [f, t(`food_${f}`)])}
          />
        </div>

        <div className="row two">
          <Field label={t("tabletsInStock")} error={errors.stock_count}>
            <input type="number" min="0" step="0.5" value={values.stock_count} onChange={set("stock_count")} />
          </Field>
          <Field label={t("refillAt")} hint={t("refillHint")}>
            <input type="number" min="0" step="0.5" value={values.refill_threshold} onChange={set("refill_threshold")} />
          </Field>
        </div>

        {isNew && (
          <fieldset className="fieldset">
            <legend>{t("whenToTake")}</legend>
            <PatternFields values={schedule} setValues={setSchedule} errors={errors} />
          </fieldset>
        )}

        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("cancel")}
          </button>
          <button className="btn" disabled={busy}>
            {busy ? t("saving") : t("save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ScheduleForm({ medicine, onClose, onSaved }) {
  const { call, elder } = useApp();
  const t = useT();
  const toast = useToast();
  const [submit, busy] = useSubmit();
  const [values, setValues] = useState(newSchedule(elder));
  const [errors, setErrors] = useState({});

  async function save(e) {
    e.preventDefault();
    const found = scheduleErrors(values, t);
    setErrors(found);
    if (Object.keys(found).length) return focusFirstError();
    const ok = await submit(() =>
      call(`/medicines/${medicine.id}/schedules`, { method: "POST", body: scheduleBody(values) }),
    );
    if (ok) {
      toast(t("saved"));
      onSaved();
    }
  }

  return (
    <Modal title={t("scheduleFor", { name: medicine.name })} onClose={onClose}>
      <form className="form" onSubmit={save} noValidate>
        <PatternFields values={values} setValues={setValues} errors={errors} />
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("cancel")}
          </button>
          <button className="btn" disabled={busy}>
            {busy ? t("saving") : t("save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// Today's plan: what to take in the morning, afternoon and night.
function DailyPlan({ medicines }) {
  const { elder } = useApp();
  const t = useT();
  const today = dayIn(new Date(), elder.timezone);
  const rows = [];
  for (const m of medicines) {
    for (const s of m.schedules) {
      if (s.start_date > today || (s.end_date && s.end_date < today)) continue;
      const amounts = parsePattern(s.pattern).amounts ?? [0, 0, 0];
      SLOTS.forEach((slot, i) => {
        if (amounts[i]) rows.push({ slot, time: s[`${slot}_time`].slice(0, 5), medicine: m, amount: amounts[i] });
      });
    }
  }
  rows.sort((a, b) => a.time.localeCompare(b.time));

  return (
    <div className="plan">
      {SLOTS.map((slot) => {
        const items = rows.filter((r) => r.slot === slot);
        return (
          <section key={slot} className="card">
            <h2>{t(slot)}</h2>
            {items.length === 0 ? (
              <p className="muted">{t("nothingThen")}</p>
            ) : (
              <ul className="list">
                {items.map((r, i) => (
                  <li key={i} className="list-row">
                    <span className="time">{r.time}</span>
                    <MedicinePhoto medicine={r.medicine} />
                    <span className="grow">
                      <strong>{r.medicine.name}</strong> <span className="muted">{r.medicine.strength}</span>
                      {r.medicine.food_timing !== "any" && (
                        <span className="muted small block">{t(`food_${r.medicine.food_timing}`)}</span>
                      )}
                    </span>
                    <span className="amount">× {fraction(r.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
