import { useState } from "react";
import { LOCALES, localDate, useApp } from "../app-context.js";
import { useT } from "../i18n.jsx";
import { Empty, Field, Icon, Loaded, Modal, useConfirm, useLoad, useSubmit, useToast, focusFirstError } from "../ui.jsx";

export default function Appointments() {
  const { call, elder, lang } = useApp();
  const t = useT();
  const toast = useToast();
  const confirm = useConfirm();
  const [submit] = useSubmit();
  const [editing, setEditing] = useState(null);
  const result = useLoad(() => call(`/elders/${elder.id}/appointments`), [elder.id]);
  const now = new Date().toLocaleString("sv", { timeZone: elder.timezone }).replace(" ", "T").slice(0, 16);

  async function remove(a) {
    if (!(await confirm({ title: t("deleteVisitQ", { title: a.title }) }))) return;
    if (await submit(() => call(`/appointments/${a.id}`, { method: "DELETE" }))) {
      toast(t("deleted"));
      result.reload();
    }
  }

  function visit(a) {
    const date = localDate(a.starts_at);
    const fmt = (options) => date.toLocaleString(LOCALES[lang], options);
    return (
      <li key={a.id} className="card visit">
        <div className="date-block" aria-hidden="true">
          <span>{fmt({ month: "short" })}</span>
          <strong>{fmt({ day: "numeric" })}</strong>
        </div>
        <div className="grow">
          <h3>{a.title}</h3>
          <p className="muted">
            {fmt({ weekday: "long", hour: "numeric", minute: "2-digit" })}
            {a.doctor && ` · ${a.doctor}`}
            {a.location && ` · ${a.location}`}
          </p>
        </div>
        <button className="icon-btn" onClick={() => setEditing(a)} aria-label={t("editName", { name: a.title })}>
          <Icon name="edit" />
        </button>
        <button className="icon-btn danger" onClick={() => remove(a)} aria-label={t("deleteName", { name: a.title })}>
          <Icon name="trash" />
        </button>
      </li>
    );
  }

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <p className="eyebrow">{elder.name}</p>
          <h1>{t("visits")}</h1>
        </div>
        <button className="btn" onClick={() => setEditing({})}>
          <Icon name="plus" /> {t("addVisit")}
        </button>
      </header>

      <Loaded result={result}>
        {(all) => {
          const upcoming = all.filter((a) => a.starts_at.slice(0, 16) >= now);
          const past = all.filter((a) => a.starts_at.slice(0, 16) < now).reverse();
          return (
            <>
              {upcoming.length === 0 ? (
                <div className="card">
                  <Empty icon="calendar" title={t("noVisits")}>
                    <button className="btn" onClick={() => setEditing({})}>
                      <Icon name="plus" /> {t("addVisit")}
                    </button>
                  </Empty>
                </div>
              ) : (
                <ul className="visit-list">
                  {upcoming.map(visit)}
                </ul>
              )}
              {past.length > 0 && (
                <details className="past">
                  <summary>{t("pastVisits", { n: past.length })}</summary>
                  <ul className="visit-list">
                    {past.map(visit)}
                  </ul>
                </details>
              )}
            </>
          );
        }}
      </Loaded>

      {editing && (
        <VisitForm
          visit={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            result.reload();
          }}
        />
      )}
    </div>
  );
}

function VisitForm({ visit, onClose, onSaved }) {
  const { call, elder } = useApp();
  const t = useT();
  const toast = useToast();
  const [submit, busy] = useSubmit();
  const [values, setValues] = useState({
    title: visit?.title ?? "",
    doctor: visit?.doctor ?? "",
    location: visit?.location ?? "",
    starts_at: visit?.starts_at.slice(0, 16) ?? "",
  });
  const [errors, setErrors] = useState({});
  const set = (key) => (e) => setValues({ ...values, [key]: e.target.value });

  async function save(e) {
    e.preventDefault();
    const found = {};
    if (!values.title.trim()) found.title = t("required");
    if (!values.starts_at) found.starts_at = t("required");
    setErrors(found);
    if (Object.keys(found).length) return focusFirstError();
    const body = { ...values, doctor: values.doctor || null, location: values.location || null };
    const ok = await submit(() =>
      visit
        ? call(`/appointments/${visit.id}`, { method: "PUT", body })
        : call(`/elders/${elder.id}/appointments`, { method: "POST", body }),
    );
    if (ok) {
      toast(t("saved"));
      onSaved();
    }
  }

  return (
    <Modal title={visit ? t("editName", { name: visit.title }) : t("addVisit")} onClose={onClose}>
      <form className="form" onSubmit={save} noValidate>
        <Field label={t("visitWhat")} error={errors.title}>
          <input value={values.title} onChange={set("title")} placeholder={t("visitPlaceholder")} autoFocus />
        </Field>
        <Field label={t("whenLocal", { name: elder.name })} error={errors.starts_at}>
          <input type="datetime-local" value={values.starts_at} onChange={set("starts_at")} />
        </Field>
        <div className="row two">
          <Field label={t("doctor")} hint={t("optional")}>
            <input value={values.doctor} onChange={set("doctor")} placeholder="Dr. Rao" />
          </Field>
          <Field label={t("place")} hint={t("optional")}>
            <input value={values.location} onChange={set("location")} />
          </Field>
        </div>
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
