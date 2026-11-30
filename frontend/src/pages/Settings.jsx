import { useState } from "react";
import { useApp } from "../app-context.js";
import { LANGUAGES, useLang, useT } from "../i18n.jsx";
import { Field, Icon, Loaded, Modal, Segmented, useConfirm, useLoad, useSubmit, useToast } from "../ui.jsx";

const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York", "America/Los_Angeles", "Australia/Sydney"];

export const screenLink = (elder) => `${location.origin}/#/screen/${elder.screen_token}`;

export default function Settings() {
  const { call, elders, reloadElders, logout } = useApp();
  const t = useT();
  const [lang, setLang] = useLang();
  const [editing, setEditing] = useState(null);
  const me = useLoad(() => call("/auth/me"), []);

  return (
    <div className="stack">
      <header className="page-head">
        <h1>{t("settings")}</h1>
      </header>

      <section className="card">
        <div className="row spread">
          <h2>{t("people")}</h2>
          <button className="btn small" onClick={() => setEditing({})}>
            <Icon name="plus" size={18} /> {t("addPerson")}
          </button>
        </div>
        <ul className="list">
          {elders.map((e) => (
            <ElderRow key={e.id} elder={e} onEdit={() => setEditing(e)} onChange={reloadElders} />
          ))}
        </ul>
      </section>

      <TelegramCard me={me} />

      <section className="card">
        <h2>{t("appLanguage")}</h2>
        <Segmented name="ui-lang" label={t("appLanguage")} value={lang} onChange={setLang} options={LANGUAGES} />
      </section>

      <section className="card">
        <h2>{t("account")}</h2>
        <Loaded result={me}>{(user) => <p className="muted">{t("signedInAs", { email: user.email })}</p>}</Loaded>
        <div>
          <button className="btn ghost" onClick={logout}>
            <Icon name="logout" /> {t("logOut")}
          </button>
        </div>
      </section>

      {editing && (
        <ElderForm
          elder={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reloadElders();
          }}
        />
      )}
    </div>
  );
}

function ElderRow({ elder, onEdit, onChange }) {
  const { call } = useApp();
  const t = useT();
  const toast = useToast();
  const confirm = useConfirm();
  const [submit] = useSubmit();
  const link = screenLink(elder);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast(t("linkCopied"));
    } catch {
      toast(link);
    }
  }

  async function newLink() {
    const ok = await confirm({ title: t("newLinkQ"), body: t("newLinkBody", { name: elder.name }), action: t("newLink") });
    if (ok && (await submit(() => call(`/elders/${elder.id}/screen-token`, { method: "POST" })))) {
      toast(t("newLinkDone"));
      onChange();
    }
  }

  async function remove() {
    const ok = await confirm({ title: t("deletePersonQ", { name: elder.name }), body: t("deletePersonBody") });
    if (ok && (await submit(() => call(`/elders/${elder.id}`, { method: "DELETE" })))) {
      toast(t("deleted"));
      onChange();
    }
  }

  return (
    <li className="elder-row">
      <div className="row">
        <span className="avatar" aria-hidden="true">
          {elder.name.slice(0, 1)}
        </span>
        <span className="grow">
          <strong>{elder.name}</strong>
          <span className="muted small block">
            {LANGUAGES.find(([v]) => v === elder.language)?.[1]} · {elder.timezone}
          </span>
        </span>
        <button className="icon-btn" onClick={onEdit} aria-label={t("editName", { name: elder.name })}>
          <Icon name="edit" />
        </button>
        <button className="icon-btn danger" onClick={remove} aria-label={t("deleteName", { name: elder.name })}>
          <Icon name="trash" />
        </button>
      </div>
      <div className="link-box">
        <span className="small muted">{t("screenLinkHint", { name: elder.name })}</span>
        <div className="row">
          <button className="btn small" onClick={copy}>
            <Icon name="link" size={18} /> {t("copyLink")}
          </button>
          <a className="btn small ghost" href={link} target="_blank" rel="noreferrer">
            {t("openScreen")}
          </a>
          <button className="btn small ghost" onClick={newLink}>
            {t("newLink")}
          </button>
        </div>
      </div>
    </li>
  );
}

export function ElderForm({ elder, onClose, onSaved }) {
  const { call } = useApp();
  const t = useT();
  const toast = useToast();
  const [submit, busy] = useSubmit();
  const [values, setValues] = useState({
    name: elder?.name ?? "",
    language: elder?.language ?? "kn",
    timezone: elder?.timezone ?? "Asia/Kolkata",
  });
  const [error, setError] = useState("");

  async function save(e) {
    e.preventDefault();
    if (!values.name.trim()) return setError(t("required"));
    const body = { ...values, name: values.name.trim() };
    let saved;
    const ok = await submit(async () => {
      saved = elder
        ? await call(`/elders/${elder.id}`, { method: "PUT", body })
        : await call("/elders", { method: "POST", body });
    });
    if (ok) {
      toast(t("saved"));
      onSaved(saved);
    }
  }

  const form = (
    <form className="form" onSubmit={save} noValidate>
      <Field label={t("personName")} hint={t("personNameHint")} error={error}>
        <input value={values.name} onChange={(e) => setValues({ ...values, name: e.target.value })} autoFocus />
      </Field>
      <div className="field">
        <span className="field-label">{t("spokenLanguage")}</span>
        <Segmented
          name="elder-lang"
          label={t("spokenLanguage")}
          value={values.language}
          onChange={(v) => setValues({ ...values, language: v })}
          options={LANGUAGES}
        />
      </div>
      <Field label={t("timezone")}>
        <select value={values.timezone} onChange={(e) => setValues({ ...values, timezone: e.target.value })}>
          {[...new Set([values.timezone, ...TIMEZONES])].map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </Field>
      <div className="modal-actions">
        {onClose && (
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("cancel")}
          </button>
        )}
        <button className="btn" disabled={busy}>
          {busy ? t("saving") : elder ? t("save") : t("addPerson")}
        </button>
      </div>
    </form>
  );
  // Without onClose it is shown inline (first-time setup).
  return onClose ? (
    <Modal title={elder ? t("editName", { name: elder.name }) : t("addPerson")} onClose={onClose}>
      {form}
    </Modal>
  ) : (
    form
  );
}

function TelegramCard({ me }) {
  const { call } = useApp();
  const t = useT();
  const toast = useToast();
  const [submit, busy] = useSubmit();
  const [chatId, setChatId] = useState("");
  const current = me.data?.telegram_chat_id;

  async function save(e) {
    e.preventDefault();
    if (!chatId.trim()) return;
    if (await submit(() => call("/auth/me/telegram", { method: "PUT", body: { chat_id: chatId.trim() } }))) {
      toast(t("alertsOn"));
      setChatId("");
      me.reload();
    }
  }

  return (
    <section className="card">
      <h2>{t("alerts")}</h2>
      <p className="muted">{t("alertsHint")}</p>
      {current && (
        <p className="chip ok">
          <Icon name="check" size={16} /> {t("alertsConnected")}
        </p>
      )}
      <ol className="muted small steps">
        <li>{t("tgStep1")}</li>
        <li>{t("tgStep2")}</li>
      </ol>
      <form className="row" onSubmit={save}>
        <label className="visually-hidden" htmlFor="chat-id">
          {t("chatId")}
        </label>
        <input id="chat-id" className="grow" value={chatId} onChange={(e) => setChatId(e.target.value)} placeholder={t("chatId")} />
        <button className="btn" disabled={busy || !chatId.trim()}>
          {t("save")}
        </button>
      </form>
    </section>
  );
}
