import { useEffect, useState } from "react";
import { dayIn, smallPhoto, useApp } from "../app-context.js";
import { useT } from "../i18n.jsx";
import { parsePattern } from "../pattern.js";
import { Empty, Field, Icon, Loaded, Modal, useConfirm, useLoad, useSubmit, useToast } from "../ui.jsx";
import { fraction } from "../words.js";
import { MedicinePhoto, useTablets } from "./Today.jsx";

const SLOTS = ["morning", "afternoon", "night"];
const AMOUNTS = [0.5, 1, 1.5, 2];
const DEFAULT_TIMES = { morning: "08:00", afternoon: "13:00", night: "20:00" };

// [1, 0, 0.5] -> "1-0-½" (what the backend stores)
export const toPattern = (amounts) => amounts.map((n) => (n % 1 ? `${Math.floor(n) || ""}½` : n)).join("-");
export const toAmounts = (pattern) => parsePattern(pattern).amounts ?? [0, 0, 0];

export default function Medicines({ sub }) {
  const { call, elder, go } = useApp();
  const t = useT();
  const tablets = useTablets();
  const [editing, setEditing] = useState(sub === "new" ? {} : null);

  const result = useLoad(async () => {
    const medicines = await call(`/elders/${elder.id}/medicines`);
    const schedules = await Promise.all(medicines.map((m) => call(`/medicines/${m.id}/schedules`)));
    return medicines.map((m, i) => ({ ...m, schedule: schedules[i][0] ?? null }));
  }, [elder.id]);

  useEffect(() => {
    if (sub === "new") setEditing({});
  }, [sub]);

  function close(saved) {
    setEditing(null);
    if (sub) go("medicines");
    if (saved) result.reload();
  }

  return (
    <div className="stack narrow">
      <header className="page-head">
        <h1>{t("medicinesFor", { name: elder.name })}</h1>
        <button className="btn" onClick={() => setEditing({})}>
          <Icon name="plus" /> {t("addMedicine")}
        </button>
      </header>

      <Loaded result={result}>
        {(medicines) =>
          medicines.length === 0 ? (
            <div className="card">
              <Empty icon="pill" title={t("noMedicines")}>
                <button className="btn" onClick={() => setEditing({})}>
                  <Icon name="plus" /> {t("addMedicine")}
                </button>
              </Empty>
            </div>
          ) : (
            <ul className="list card">
              {medicines.map((m) => {
                const amounts = m.schedule ? toAmounts(m.schedule.pattern) : [0, 0, 0];
                const low = m.refill_threshold > 0 && m.stock_count <= m.refill_threshold;
                return (
                  <li key={m.id}>
                    <button className="medicine-row" onClick={() => setEditing({ medicine: m })}>
                      <MedicinePhoto medicine={m} size="lg" />
                      <span className="grow">
                        <strong className="block">
                          {m.name} <span className="muted">{m.strength}</span>
                        </strong>
                        <span className="block">
                          {SLOTS.map((slot, i) => (amounts[i] ? `${t(slot)} ${fraction(amounts[i])}` : null))
                            .filter(Boolean)
                            .join(" · ") || t("noTimesYet")}
                        </span>
                        <span className="muted block">
                          {m.food_timing !== "any" && `${t(`food_${m.food_timing}`)} · `}
                          <span className={low ? "warn-text" : ""}>{t("leftAtHome", { n: tablets(m.stock_count) })}</span>
                        </span>
                      </span>
                      <Icon name="edit" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        }
      </Loaded>

      {editing && <MedicineSetup medicine={editing.medicine} onClose={close} />}
    </div>
  );
}

// Morning / afternoon / night: tap to turn on, then pick how many tablets.
export function SlotPicker({ amounts, onChange, times, onTimeChange }) {
  const t = useT();
  const set = (i, value) => onChange(amounts.map((a, j) => (j === i ? value : a)));
  return (
    <div className="slots">
      {SLOTS.map((slot, i) => (
        <div key={slot} className={`slot-card ${amounts[i] ? "on" : ""}`}>
          <label className="slot-toggle">
            <input type="checkbox" checked={amounts[i] > 0} onChange={(e) => set(i, e.target.checked ? 1 : 0)} />
            <span className="slot-name">{t(slot)}</span>
          </label>
          {amounts[i] > 0 && (
            <>
              <div className="amounts" role="radiogroup" aria-label={t("howMany", { when: t(slot) })}>
                {AMOUNTS.map((n) => (
                  <button
                    type="button"
                    key={n}
                    role="radio"
                    aria-checked={amounts[i] === n}
                    className={`amount ${amounts[i] === n ? "on" : ""}`}
                    onClick={() => set(i, n)}
                  >
                    {fraction(n)}
                  </button>
                ))}
              </div>
              {times && (
                <label className="slot-time">
                  <span className="muted small">{t("atTime")}</span>
                  <input type="time" value={times[slot]} onChange={(e) => onTimeChange(slot, e.target.value)} />
                </label>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  );
}

function startValues(medicine) {
  const s = medicine?.schedule;
  return {
    name: medicine?.name ?? "",
    strength: medicine?.strength ?? "",
    photo_url: medicine?.photo_url ?? "",
    amounts: s ? toAmounts(s.pattern) : [1, 0, 0],
    times: s
      ? { morning: s.morning_time.slice(0, 5), afternoon: s.afternoon_time.slice(0, 5), night: s.night_time.slice(0, 5) }
      : DEFAULT_TIMES,
    food_timing: medicine?.food_timing ?? "after",
    stock_count: medicine ? String(medicine.stock_count) : "",
  };
}

// Adding: one simple question per step. Editing: all the questions on one page.
function MedicineSetup({ medicine, onClose }) {
  const { call, elder } = useApp();
  const t = useT();
  const toast = useToast();
  const confirm = useConfirm();
  const [submit, busy] = useSubmit();
  const isNew = !medicine;
  const [values, setValues] = useState(() => startValues(medicine));
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const set = (key, value) => setValues((v) => ({ ...v, [key]: value }));

  async function pickPhoto(e) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      set("photo_url", await smallPhoto(file));
    } catch {
      toast(t("photoFailed"), "error");
    }
  }

  const steps = [
    {
      title: t("qName"),
      check: () => (values.name.trim() ? "" : t("qNameMissing")),
      body: (
        <>
          <Field label={t("medicineName")}>
            <input value={values.name} onChange={(e) => set("name", e.target.value)} placeholder="Metformin" />
          </Field>
          <Field label={t("strength")} hint={t("strengthHint")}>
            <input value={values.strength} onChange={(e) => set("strength", e.target.value)} placeholder="500 mg" />
          </Field>
        </>
      ),
    },
    {
      title: t("qPhoto"),
      check: () => "",
      body: (
        <div className="photo-step">
          <p className="muted">{t("qPhotoHint", { name: elder.name })}</p>
          {values.photo_url ? (
            <img className="photo-big" src={values.photo_url} alt={t("tabletPhoto")} />
          ) : (
            <span className="photo-big placeholder" aria-hidden="true">
              <Icon name="camera" size={40} />
            </span>
          )}
          <div className="row">
            <label className="btn">
              <input type="file" accept="image/*" capture="environment" onChange={pickPhoto} className="visually-hidden" />
              <Icon name="camera" /> {values.photo_url ? t("changePhoto") : t("takePhoto")}
            </label>
            {values.photo_url && (
              <button type="button" className="btn ghost" onClick={() => set("photo_url", "")}>
                {t("removePhoto")}
              </button>
            )}
          </div>
        </div>
      ),
    },
    {
      title: t("qWhen", { name: elder.name }),
      check: () => (values.amounts.some((n) => n > 0) ? "" : t("qWhenMissing")),
      body: (
        <SlotPicker
          amounts={values.amounts}
          onChange={(amounts) => set("amounts", amounts)}
          times={values.times}
          onTimeChange={(slot, time) => set("times", { ...values.times, [slot]: time })}
        />
      ),
    },
    {
      title: t("qFood"),
      check: () => "",
      body: (
        <div className="options" role="radiogroup" aria-label={t("qFood")}>
          {["before", "after", "with", "any"].map((f) => (
            <button
              type="button"
              key={f}
              role="radio"
              aria-checked={values.food_timing === f}
              className={`option ${values.food_timing === f ? "on" : ""}`}
              onClick={() => set("food_timing", f)}
            >
              {t(`food_${f}`)}
            </button>
          ))}
        </div>
      ),
    },
    {
      title: t("qStock"),
      check: () => (values.stock_count !== "" && Number(values.stock_count) < 0 ? t("notNegative") : ""),
      body: (
        <Field label={t("tabletsAtHome")} hint={t("qStockHint")}>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.5"
            value={values.stock_count}
            onChange={(e) => set("stock_count", e.target.value)}
            placeholder="30"
          />
        </Field>
      ),
    },
  ];

  async function save() {
    const problem = steps.map((s) => s.check()).find(Boolean);
    if (problem) return setError(problem);
    const perDay = values.amounts.reduce((a, b) => a + b, 0);
    const stock = Number(values.stock_count || 0);
    const body = {
      name: values.name.trim(),
      strength: values.strength.trim() || null,
      photo_url: values.photo_url || null,
      food_timing: values.food_timing,
      stock_count: stock,
      // Warn when about 5 days of tablets are left (only if we know the stock).
      refill_threshold: stock ? Math.ceil(perDay * 5) : 0,
    };
    const schedule = {
      pattern: toPattern(values.amounts),
      morning_time: values.times.morning,
      afternoon_time: values.times.afternoon,
      night_time: values.times.night,
      start_date: medicine?.schedule?.start_date ?? dayIn(new Date(), elder.timezone),
      end_date: medicine?.schedule?.end_date ?? null,
    };
    const ok = await submit(async () => {
      if (isNew) {
        const saved = await call(`/elders/${elder.id}/medicines`, { method: "POST", body });
        await call(`/medicines/${saved.id}/schedules`, { method: "POST", body: schedule });
      } else {
        await call(`/medicines/${medicine.id}`, { method: "PUT", body });
        if (medicine.schedule) await call(`/schedules/${medicine.schedule.id}`, { method: "PUT", body: schedule });
        else await call(`/medicines/${medicine.id}/schedules`, { method: "POST", body: schedule });
      }
    });
    if (ok) {
      toast(isNew ? t("medicineAdded", { name: body.name }) : t("saved"));
      onClose(true);
    }
  }

  async function remove() {
    if (!(await confirm({ title: t("deleteMedicineQ", { name: medicine.name }), body: t("deleteMedicineBody") }))) return;
    if (await submit(() => call(`/medicines/${medicine.id}`, { method: "DELETE" }))) {
      toast(t("deleted"));
      onClose(true);
    }
  }

  function next(e) {
    e.preventDefault();
    const problem = steps[step].check();
    setError(problem);
    if (problem) return;
    if (step < steps.length - 1) setStep(step + 1);
    else save();
  }

  if (!isNew) {
    return (
      <Modal title={t("editName", { name: medicine.name })} onClose={() => onClose(false)} wide>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          noValidate
        >
          {steps.map((s) => (
            <section key={s.title} className="setup-section">
              <h3>{s.title}</h3>
              {s.body}
            </section>
          ))}
          {error && (
            <p className="banner danger" role="alert">
              <Icon name="alert" /> {error}
            </p>
          )}
          <div className="modal-actions spread">
            <button type="button" className="btn ghost danger-text" onClick={remove} disabled={busy}>
              <Icon name="trash" /> {t("delete")}
            </button>
            <button className="btn" disabled={busy}>
              {busy ? t("saving") : t("save")}
            </button>
          </div>
        </form>
      </Modal>
    );
  }

  const last = step === steps.length - 1;
  return (
    <Modal title={t("addMedicine")} onClose={() => onClose(false)} wide>
      <form className="form" onSubmit={next} noValidate>
        <div className="progress" aria-hidden="true">
          {steps.map((_, i) => (
            <span key={i} className={i <= step ? "on" : ""} />
          ))}
        </div>
        <p className="eyebrow">{t("stepOf", { n: step + 1, total: steps.length })}</p>
        <h3 className="step-title">{steps[step].title}</h3>
        {steps[step].body}
        {error && (
          <p className="banner danger" role="alert">
            <Icon name="alert" /> {error}
          </p>
        )}
        <div className="modal-actions spread">
          {step > 0 ? (
            <button type="button" className="btn ghost" onClick={() => (setError(""), setStep(step - 1))}>
              ← {t("back")}
            </button>
          ) : (
            <span />
          )}
          <button className="btn" disabled={busy}>
            {last ? (busy ? t("saving") : t("save")) : step === 1 && !values.photo_url ? t("skipStep") : t("next")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
