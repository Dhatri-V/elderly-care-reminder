import { useState } from "react";
import { fromUtc } from "../api.js";
import { useApp } from "../app-context.js";
import { LANGUAGES, useLang, useT } from "../i18n.jsx";
import { Field, Icon, Loaded, Modal, Segmented, useConfirm, useLoad, useSubmit, useToast } from "../ui.jsx";
import Appointments from "./Appointments.jsx";
import { Ask, Scan, Week } from "./Assistant.jsx";

const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York", "America/Los_Angeles", "Australia/Sydney"];

const PAGES = {
  phone: { icon: "phone", page: ConnectPhone },
  visits: { icon: "calendar", page: Appointments },
  scan: { icon: "camera", page: Scan },
  ask: { icon: "chat", page: Ask },
  report: { icon: "chart", page: Week },
  people: { icon: "users", page: People },
  alerts: { icon: "bell", page: Alerts },
  password: { icon: "settings", page: ChangePassword },
};

export default function More({ sub }) {
  const { elder, go, logout } = useApp();
  const t = useT();
  const [lang, setLang] = useLang();

  if (PAGES[sub]) {
    const Page = PAGES[sub].page;
    return (
      <div className="stack narrow">
        <button className="btn ghost small back" onClick={() => go("more")}>
          ← {t("nav_more")}
        </button>
        <Page />
      </div>
    );
  }

  return (
    <div className="stack narrow">
      <h1>{t("nav_more")}</h1>
      <ul className="list card menu">
        {Object.entries(PAGES).map(([name, { icon }]) => (
          <li key={name}>
            <a className="menu-row" href={`#/more/${name}`}>
              <span className="menu-icon">
                <Icon name={icon} />
              </span>
              <span className="grow">
                <strong className="block">{t(`more_${name}`, { name: elder.name })}</strong>
                <span className="muted small">{t(`more_${name}_hint`, { name: elder.name })}</span>
              </span>
              <span aria-hidden="true">›</span>
            </a>
          </li>
        ))}
      </ul>
      <section className="card">
        <h2>{t("appLanguage")}</h2>
        <Segmented name="ui-lang" label={t("appLanguage")} value={lang} onChange={setLang} options={LANGUAGES} />
      </section>
      <button className="btn ghost" onClick={logout}>
        <Icon name="logout" /> {t("logOut")}
      </button>
    </div>
  );
}

function ChangePassword() {
  const { call } = useApp();
  const t = useT();
  const [values, setValues] = useState({ current_password: "", new_password: "" });
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function save(e) {
    e.preventDefault();
    if (values.new_password.length < 8) return setError(t("shortPassword"));
    try {
      await call("/auth/me/password", { method: "PUT", body: values });
      setValues({ current_password: "", new_password: "" });
      setSaved(true);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  return <>
    <h1>{t("more_password")}</h1>
    <p className="muted">{t("more_password_hint")}</p>
    <form className="form" onSubmit={save} noValidate>
      <Field label={t("currentPassword")} error={error}>
        <input type="password" value={values.current_password} onChange={(e) => setValues({ ...values, current_password: e.target.value })} autoComplete="current-password" />
      </Field>
      <Field label={t("newPassword")} hint={t("passwordHint")}>
        <input type="password" value={values.new_password} onChange={(e) => setValues({ ...values, new_password: e.target.value })} autoComplete="new-password" />
      </Field>
      {saved && <p className="banner ok"><Icon name="check" /> {t("passwordChanged")}</p>}
      <button className="btn">{t("changePassword")}</button>
    </form>
  </>;
}

// Show a 6-digit code to type on the elder's phone.
function ConnectPhone() {
  const { call, elder } = useApp();
  const t = useT();
  const toast = useToast();
  const [submit, busy] = useSubmit();
  const [pair, setPair] = useState(null);

  async function newCode() {
    await submit(async () => setPair(await call(`/elders/${elder.id}/pair-code`, { method: "POST" })));
  }

  async function copyLink() {
    const link = `${location.origin}/#/screen/${elder.screen_token}`;
    try {
      await navigator.clipboard.writeText(link);
      toast(t("linkCopied"));
    } catch {
      toast(link);
    }
  }

  const minutesLeft = pair ? Math.max(0, Math.round((fromUtc(pair.expires_at) - Date.now()) / 60_000)) : 0;

  return (
    <>
      <h1>{t("more_phone", { name: elder.name })}</h1>
      <ol className="steps-big">
        <li>{t("phoneStep1", { name: elder.name, site: location.host })}</li>
        <li>{t("phoneStep2")}</li>
        <li>{t("phoneStep3")}</li>
      </ol>
      <section className="card center">
        {pair ? (
          <>
            <p className="muted">{t("yourCode")}</p>
            <p className="pair-code" aria-live="polite">
              {pair.code.slice(0, 3)} {pair.code.slice(3)}
            </p>
            <p className="muted small">{t("codeExpires", { n: minutesLeft })}</p>
            <button className="btn ghost" onClick={newCode} disabled={busy}>
              {t("newCode")}
            </button>
          </>
        ) : (
          <button className="btn big" onClick={newCode} disabled={busy}>
            {t("showCode")}
          </button>
        )}
      </section>
      <p className="muted small">
        {t("orLink")}{" "}
        <button className="link-btn" onClick={copyLink}>
          {t("copyLink")}
        </button>{" "}
        ·{" "}
        <a href={`/#/screen/${elder.screen_token}`} target="_blank" rel="noreferrer">
          {t("previewScreen")}
        </a>
      </p>
    </>
  );
}

function People() {
  const { call, elders, reloadElders } = useApp();
  const t = useT();
  const toast = useToast();
  const confirm = useConfirm();
  const [submit] = useSubmit();
  const [editing, setEditing] = useState(null);

  async function remove(elder) {
    const ok = await confirm({ title: t("deletePersonQ", { name: elder.name }), body: t("deletePersonBody") });
    if (ok && (await submit(() => call(`/elders/${elder.id}`, { method: "DELETE" })))) {
      toast(t("deleted"));
      reloadElders();
    }
  }

  async function newLink(elder) {
    const ok = await confirm({ title: t("newLinkQ"), body: t("newLinkBody", { name: elder.name }), action: t("disconnect") });
    if (ok && (await submit(() => call(`/elders/${elder.id}/screen-token`, { method: "POST" })))) {
      toast(t("newLinkDone"));
      reloadElders();
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>{t("more_people")}</h1>
        <button className="btn" onClick={() => setEditing({})}>
          <Icon name="plus" /> {t("addPerson")}
        </button>
      </div>
      <ul className="list card">
        {elders.map((e) => (
          <li key={e.id} className="list-row">
            <span className="avatar" aria-hidden="true">
              {e.name.slice(0, 1)}
            </span>
            <span className="grow">
              <strong>{e.name}</strong>
              <span className="muted small block">
                {t("speaks", { lang: LANGUAGES.find(([v]) => v === e.language)?.[1] })}
              </span>
            </span>
            <button className="icon-btn" onClick={() => setEditing(e)} aria-label={t("editName", { name: e.name })}>
              <Icon name="edit" />
            </button>
            <button className="icon-btn" onClick={() => newLink(e)} aria-label={t("disconnectName", { name: e.name })}>
              <Icon name="phone" />
            </button>
            <button className="icon-btn danger" onClick={() => remove(e)} aria-label={t("deleteName", { name: e.name })}>
              <Icon name="trash" />
            </button>
          </li>
        ))}
      </ul>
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
    </>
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
      <details className="advanced">
        <summary>{t("timezone")}</summary>
        <select value={values.timezone} onChange={(e) => setValues({ ...values, timezone: e.target.value })}>
          {[...new Set([values.timezone, ...TIMEZONES])].map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </details>
      <div className="modal-actions">
        {onClose && (
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("cancel")}
          </button>
        )}
        <button className="btn" disabled={busy}>
          {busy ? t("saving") : elder ? t("save") : t("continue")}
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

function Alerts() {
  const { call } = useApp();
  const t = useT();
  const toast = useToast();
  const [submit, busy] = useSubmit();
  const [chatId, setChatId] = useState("");
  const me = useLoad(() => call("/auth/me"), []);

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
    <>
      <h1>{t("more_alerts")}</h1>
      <p className="muted">{t("alertsHint")}</p>
      <Loaded result={me}>
        {(user) =>
          user.telegram_chat_id && (
            <p className="banner ok">
              <Icon name="check" /> {t("alertsConnected")}
            </p>
          )
        }
      </Loaded>
      <ol className="steps-big">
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
    </>
  );
}
