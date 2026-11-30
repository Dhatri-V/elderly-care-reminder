import { useEffect, useRef, useState } from "react";
import { dayIn, readAsDataUrl, useApp } from "../app-context.js";
import { useT } from "../i18n.jsx";
import { parsePattern } from "../pattern.js";
import { Empty, Field, Icon, Loaded, Modal, Segmented, useConfirm, useLoad, useSubmit, useToast, focusFirstError } from "../ui.jsx";
import { PatternPreview } from "./Medicines.jsx";

export default function Assistant() {
  const { elder } = useApp();
  const t = useT();
  const [tab, setTab] = useState("scan");
  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <p className="eyebrow">{elder.name}</p>
          <h1>{t("assistant")}</h1>
        </div>
      </header>
      <Segmented
        name="assistant-tab"
        label={t("assistant")}
        value={tab}
        onChange={setTab}
        options={[
          ["scan", t("scanTab")],
          ["ask", t("askTab")],
          ["week", t("weekTab")],
        ]}
      />
      {tab === "scan" && <Scan key={elder.id} />}
      {tab === "ask" && <Ask key={elder.id} />}
      {tab === "week" && <Week key={elder.id} />}
    </div>
  );
}

// ---------- prescription scan: photo -> drafts -> caregiver checks -> save ----------

function Scan() {
  const { call, elder, go } = useApp();
  const t = useT();
  const toast = useToast();
  const [submit, busy] = useSubmit();
  const [photo, setPhoto] = useState(null);
  const [drafts, setDrafts] = useState(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [startDate, setStartDate] = useState(dayIn(new Date(), elder.timezone));

  async function pick(e) {
    const file = e.target.files[0];
    if (!file) return;
    const image = await readAsDataUrl(file);
    setPhoto(image);
    setDrafts(null);
    setError("");
    setReading(true);
    try {
      const items = await call(`/elders/${elder.id}/prescriptions/scan`, { method: "POST", body: { image } });
      setDrafts(items.map((d) => ({ ...d, keep: true, strength: d.strength ?? "", pattern: d.pattern ?? "", name: d.name ?? "" })));
    } catch (err) {
      setError(err.message);
    }
    setReading(false);
  }

  const update = (i, key, value) => setDrafts(drafts.map((d, j) => (j === i ? { ...d, [key]: value } : d)));
  const kept = drafts?.filter((d) => d.keep) ?? [];
  const invalid = kept.some((d) => !d.name.trim() || parsePattern(d.pattern).error);

  async function save() {
    const medicines = kept.map(({ name, strength, pattern, food_timing }) => ({
      name: name.trim(),
      strength: strength || null,
      pattern,
      food_timing,
    }));
    const ok = await submit(() =>
      call(`/elders/${elder.id}/prescriptions/confirm`, { method: "POST", body: { start_date: startDate, medicines } }),
    );
    if (ok) {
      toast(t("scanSaved", { n: medicines.length }));
      go("medicines");
    }
  }

  return (
    <div className="grid-2 scan">
      <section className="card">
        <h2>{t("scanTitle")}</h2>
        <p className="muted">{t("scanHint")}</p>
        <label className="dropzone">
          <input type="file" accept="image/*" capture="environment" onChange={pick} className="visually-hidden" />
          {photo ? (
            <img src={photo} alt={t("prescriptionPhoto")} />
          ) : (
            <>
              <Icon name="camera" size={36} />
              <strong>{t("takePhoto")}</strong>
            </>
          )}
        </label>
        {photo && (
          <p className="muted small">{t("tapToChange")}</p>
        )}
      </section>

      <section className="card">
        <h2>{t("checkAndSave")}</h2>
        {reading && (
          <div className="state" role="status">
            <span className="spinner" aria-hidden="true" />
            {t("reading")}
          </div>
        )}
        {error && (
          <div className="banner danger" role="alert">
            <Icon name="alert" />
            {error}
          </div>
        )}
        {!reading && !drafts && !error && <p className="muted">{t("scanEmpty")}</p>}
        {drafts && drafts.length === 0 && <p className="muted">{t("scanNothing")}</p>}
        {drafts && drafts.length > 0 && (
          <div className="stack">
            {drafts.map((d, i) => {
              const patternError = d.keep && parsePattern(d.pattern).error;
              return (
                <fieldset key={i} className={`draft ${d.keep ? "" : "skipped"}`}>
                  <legend>
                    <label className="check">
                      <input type="checkbox" checked={d.keep} onChange={(e) => update(i, "keep", e.target.checked)} />
                      {t("saveThis")}
                    </label>
                  </legend>
                  {d.problem && d.keep && (
                    <p className="banner warn small">
                      <Icon name="alert" size={18} /> {d.problem}
                    </p>
                  )}
                  <div className="row two">
                    <Field label={t("medicineName")} error={d.keep && !d.name.trim() ? t("required") : null}>
                      <input value={d.name} onChange={(e) => update(i, "name", e.target.value)} disabled={!d.keep} />
                    </Field>
                    <Field label={t("strength")}>
                      <input value={d.strength} onChange={(e) => update(i, "strength", e.target.value)} disabled={!d.keep} />
                    </Field>
                  </div>
                  <div className="row two">
                    <Field label={t("doses")} error={patternError ? t(patternError) : null}>
                      <input value={d.pattern} onChange={(e) => update(i, "pattern", e.target.value)} disabled={!d.keep} />
                    </Field>
                    <Field label={t("food")}>
                      <select value={d.food_timing} onChange={(e) => update(i, "food_timing", e.target.value)} disabled={!d.keep}>
                        {["before", "after", "with", "any"].map((f) => (
                          <option key={f} value={f}>
                            {t(`food_${f}`)}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  {d.keep && !patternError && <PatternPreview pattern={d.pattern} compact />}
                </fieldset>
              );
            })}
            <Field label={t("startDate")}>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
            <button className="btn" onClick={save} disabled={busy || invalid || kept.length === 0}>
              <Icon name="check" /> {t("confirmSave", { n: kept.length })}
            </button>
            {invalid && <p className="field-error">{t("fixFirst")}</p>}
          </div>
        )}
      </section>
    </div>
  );
}

// ---------- questions about the elder's documents, with sources ----------

function Ask() {
  const { call, elder } = useApp();
  const t = useT();
  const toast = useToast();
  const confirm = useConfirm();
  const [submit] = useSubmit();
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [thinking, setThinking] = useState(false);
  const [adding, setAdding] = useState(false);
  const docs = useLoad(() => call(`/elders/${elder.id}/documents`), [elder.id]);
  const end = useRef(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, thinking]);

  async function send(e) {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    setMessages((m) => [...m, { role: "user", text: q }]);
    setQuestion("");
    setThinking(true);
    try {
      const r = await call(`/elders/${elder.id}/ask`, { method: "POST", body: { question: q } });
      setMessages((m) => [...m, { role: "assistant", text: r.answer, sources: r.sources }]);
    } catch (err) {
      setMessages((m) => [...m, { role: "assistant", text: err.message, error: true }]);
    }
    setThinking(false);
  }

  async function removeDoc(d) {
    if (!(await confirm({ title: t("deleteDocQ", { title: d.title }) }))) return;
    if (await submit(() => call(`/elders/${elder.id}/documents/${d.id}`, { method: "DELETE" }))) {
      toast(t("deleted"));
      docs.reload();
    }
  }

  return (
    <div className="grid-2 ask">
      <section className="card chat">
        <h2>{t("askTitle")}</h2>
        <p className="muted small">{t("askHint")}</p>
        <div className="messages" aria-live="polite">
          {messages.length === 0 && <p className="muted">{t("askEmpty")}</p>}
          {messages.map((m, i) => (
            <div key={i} className={`bubble ${m.role} ${m.error ? "error" : ""}`}>
              <p>{m.text}</p>
              {m.sources?.length > 0 && (
                <div className="sources">
                  {m.sources.map((s) => (
                    <details key={s.n}>
                      <summary>
                        [{s.n}] {s.title}
                      </summary>
                      <p>{s.text}</p>
                    </details>
                  ))}
                </div>
              )}
            </div>
          ))}
          {thinking && (
            <div className="bubble assistant">
              <span className="dots" aria-label={t("thinking")}>
                <i />
                <i />
                <i />
              </span>
            </div>
          )}
          <div ref={end} />
        </div>
        <form className="composer" onSubmit={send}>
          <label className="visually-hidden" htmlFor="question">
            {t("askPlaceholder")}
          </label>
          <input
            id="question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={t("askPlaceholder")}
            maxLength={1000}
            autoComplete="off"
          />
          <button className="btn" disabled={thinking || !question.trim()} aria-label={t("send")}>
            <Icon name="send" />
          </button>
        </form>
      </section>

      <section className="card">
        <div className="row spread">
          <h2>{t("documents")}</h2>
          <button className="btn small ghost" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} /> {t("add")}
          </button>
        </div>
        <Loaded result={docs}>
          {(list) =>
            list.length === 0 ? (
              <Empty icon="doc" title={t("noDocs")}>
                <p className="muted">{t("noDocsHint")}</p>
              </Empty>
            ) : (
              <ul className="list">
                {list.map((d) => (
                  <li key={d.id} className="list-row">
                    <Icon name="doc" />
                    <span className="grow">{d.title}</span>
                    <button className="icon-btn danger" onClick={() => removeDoc(d)} aria-label={t("deleteName", { name: d.title })}>
                      <Icon name="trash" size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </section>

      {adding && (
        <DocumentForm
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            docs.reload();
          }}
        />
      )}
    </div>
  );
}

function DocumentForm({ onClose, onSaved }) {
  const { call, elder } = useApp();
  const t = useT();
  const toast = useToast();
  const [submit, busy] = useSubmit();
  const [values, setValues] = useState({ title: "", text: "" });
  const [errors, setErrors] = useState({});

  async function save(e) {
    e.preventDefault();
    const found = {};
    if (!values.title.trim()) found.title = t("required");
    if (!values.text.trim()) found.text = t("required");
    setErrors(found);
    if (Object.keys(found).length) return focusFirstError();
    if (await submit(() => call(`/elders/${elder.id}/documents`, { method: "POST", body: values }))) {
      toast(t("saved"));
      onSaved();
    }
  }

  return (
    <Modal title={t("addDocument")} onClose={onClose} wide>
      <form className="form" onSubmit={save} noValidate>
        <Field label={t("docTitle")} error={errors.title}>
          <input
            value={values.title}
            onChange={(e) => setValues({ ...values, title: e.target.value })}
            placeholder={t("docTitlePlaceholder")}
            autoFocus
          />
        </Field>
        <Field label={t("docText")} hint={t("docTextHint")} error={errors.text}>
          <textarea rows="10" value={values.text} onChange={(e) => setValues({ ...values, text: e.target.value })} />
        </Field>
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

// ---------- weekly report ----------

function Week() {
  const { call, elder } = useApp();
  const t = useT();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function write() {
    setLoading(true);
    setError("");
    try {
      setReport(await call(`/elders/${elder.id}/summary/weekly`));
    } catch (e) {
      setError(e.message);
    }
    setLoading(false);
  }

  return (
    <section className="card">
      <div className="row spread">
        <h2>{t("weekTitle")}</h2>
        <button className="btn" onClick={write} disabled={loading}>
          <Icon name="spark" /> {report ? t("writeAgain") : t("writeReport")}
        </button>
      </div>
      <p className="muted small">{t("weekHint")}</p>
      {loading && (
        <div className="state" role="status">
          <span className="spinner" aria-hidden="true" />
          {t("writing")}
        </div>
      )}
      {error && (
        <div className="banner danger" role="alert">
          <Icon name="alert" />
          {error}
        </div>
      )}
      {report && !loading && (
        <div className="stack">
          <blockquote className="summary">{report.summary}</blockquote>
          {report.stats.map((s) => {
            const pct = (n) => (s.total ? Math.round((100 * n) / s.total) : 0);
            return (
              <div key={s.medicine} className="bar-row">
                <div className="row spread">
                  <strong>{s.medicine}</strong>
                  <span className="muted small">
                    {t("takenOf", { taken: s.taken, total: s.total })}
                    {s.missed > 0 && ` · ${t("missedN", { n: s.missed })}`}
                  </span>
                </div>
                <div className="bar" role="img" aria-label={`${pct(s.taken)}%`}>
                  <span className="taken" style={{ width: `${pct(s.taken)}%` }} />
                  <span className="missed" style={{ width: `${pct(s.missed)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
