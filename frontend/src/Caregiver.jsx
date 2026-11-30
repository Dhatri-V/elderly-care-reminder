import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import { AppContext } from "./app-context.js";
import { LANGUAGES, useLang, useT } from "./i18n.jsx";
import Appointments from "./pages/Appointments.jsx";
import Assistant from "./pages/Assistant.jsx";
import Medicines from "./pages/Medicines.jsx";
import Settings, { ElderForm } from "./pages/Settings.jsx";
import Today from "./pages/Today.jsx";
import { ConfirmProvider, ErrorState, Field, Icon, Loading, Segmented, ToastProvider, focusFirstError } from "./ui.jsx";

const PAGES = {
  today: { icon: "home", page: Today },
  medicines: { icon: "pill", page: Medicines },
  appointments: { icon: "calendar", page: Appointments },
  assistant: { icon: "spark", page: Assistant },
  settings: { icon: "settings", page: Settings },
};

const store = {
  get: (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key, value) => {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // private mode: just don't remember
    }
  },
};

function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, "").split("/")[0] || "today";
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const go = useCallback((name) => {
    location.hash = `#/${name}`;
    window.scrollTo(0, 0);
  }, []);
  return [PAGES[route] ? route : "today", go];
}

export default function Caregiver() {
  const [token, setToken] = useState(() => store.get("token"));
  const login = (value) => {
    store.set("token", value);
    setToken(value);
  };
  return (
    <ToastProvider>
      <ConfirmProvider>{token ? <Shell token={token} logout={() => login(null)} /> : <Login onLogin={login} />}</ConfirmProvider>
    </ToastProvider>
  );
}

function Brand() {
  return (
    <span className="brand">
      <img src="/icon.svg" alt="" width="32" height="32" />
      <span>Medicine Reminder</span>
    </span>
  );
}

function Login({ onLogin }) {
  const t = useT();
  const [lang, setLang] = useLang();
  const [mode, setMode] = useState("login");
  const [values, setValues] = useState({ email: "", password: "", repeat: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setValues({ ...values, [key]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    const found = {};
    if (!/^\S+@\S+\.\S+$/.test(values.email)) found.email = t("badEmail");
    if (values.password.length < 8) found.password = t("shortPassword");
    if (mode === "register" && values.repeat !== values.password) found.repeat = t("passwordsDiffer");
    setErrors(found);
    if (Object.keys(found).length) return focusFirstError();

    setBusy(true);
    const body = { email: values.email.trim(), password: values.password };
    try {
      if (mode === "register") await api("/auth/register", { method: "POST", body });
      const { access_token } = await api("/auth/login", { method: "POST", body });
      onLogin(access_token);
    } catch (err) {
      setErrors({ form: err.status === 401 ? t("wrongLogin") : err.message });
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth-card">
        <Brand />
        <h1>{mode === "login" ? t("welcomeBack") : t("createAccount")}</h1>
        <p className="muted">{t("authHint")}</p>
        <Segmented
          name="auth-mode"
          label={t("account")}
          value={mode}
          onChange={(m) => {
            setMode(m);
            setErrors({});
          }}
          options={[
            ["login", t("signIn")],
            ["register", t("signUp")],
          ]}
        />
        <form className="form" onSubmit={submit} noValidate>
          <Field label={t("email")} error={errors.email}>
            <input type="email" value={values.email} onChange={set("email")} autoComplete="email" autoFocus />
          </Field>
          <Field label={t("password")} hint={mode === "register" ? t("passwordHint") : null} error={errors.password}>
            <input
              type="password"
              value={values.password}
              onChange={set("password")}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </Field>
          {mode === "register" && (
            <Field label={t("repeatPassword")} error={errors.repeat}>
              <input type="password" value={values.repeat} onChange={set("repeat")} autoComplete="new-password" />
            </Field>
          )}
          {errors.form && (
            <p className="banner danger" role="alert">
              <Icon name="alert" /> {errors.form}
            </p>
          )}
          <button className="btn block" disabled={busy}>
            {busy ? t("pleaseWait") : mode === "login" ? t("signIn") : t("createAccount")}
          </button>
        </form>
        <div className="auth-lang">
          <Segmented name="login-lang" label={t("appLanguage")} value={lang} onChange={setLang} options={LANGUAGES} />
        </div>
      </div>
    </main>
  );
}

function Shell({ token, logout }) {
  const t = useT();
  const [lang] = useLang();
  const [route, go] = useRoute();
  const [elders, setElders] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [elderId, setElderId] = useState(() => Number(store.get("elder")) || null);

  // The api with the login token. Any 401 means the login expired.
  const call = useCallback(
    (path, options = {}) =>
      api(path, { ...options, token }).catch((e) => {
        if (e.status === 401) logout();
        throw e;
      }),
    [token],
  );

  const reloadElders = useCallback(async () => {
    try {
      setElders(await call("/elders"));
      setLoadError(null);
    } catch (e) {
      setLoadError(e);
    }
  }, [call]);

  useEffect(() => {
    reloadElders();
  }, [reloadElders]);

  const selectElder = (id) => {
    setElderId(id);
    store.set("elder", String(id));
  };

  if (loadError && !elders) return <ErrorState error={loadError} onRetry={reloadElders} />;
  if (!elders) return <Loading />;

  const elder = elders.find((e) => e.id === elderId) ?? elders[0];
  const context = { call, elders, elder, reloadElders, selectElder, lang, go, logout };

  if (elders.length === 0) {
    return (
      <AppContext.Provider value={context}>
        <main className="auth">
          <div className="auth-card">
            <Brand />
            <h1>{t("firstPersonTitle")}</h1>
            <p className="muted">{t("firstPersonHint")}</p>
            <ElderForm
              onSaved={(saved) => {
                selectElder(saved.id);
                reloadElders();
              }}
            />
            <button className="btn ghost block" onClick={logout}>
              {t("logOut")}
            </button>
          </div>
        </main>
      </AppContext.Provider>
    );
  }

  const Page = PAGES[route].page;
  const switcher = (
    <label className="switcher">
      <span className="visually-hidden">{t("caringFor")}</span>
      <span className="avatar" aria-hidden="true">
        {elder.name.slice(0, 1)}
      </span>
      <select value={elder.id} onChange={(e) => selectElder(Number(e.target.value))}>
        {elders.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </select>
    </label>
  );
  const navLinks = (className) =>
    Object.entries(PAGES).map(([name, { icon }]) => (
      <a key={name} href={`#/${name}`} className={className} aria-current={route === name ? "page" : undefined}>
        <Icon name={icon} />
        <span>{t(`nav_${name}`)}</span>
      </a>
    ));

  return (
    <AppContext.Provider value={context}>
      <a href="#main" className="skip" onClick={(e) => (e.preventDefault(), document.getElementById("main").focus())}>
        {t("skip")}
      </a>
      <div className="shell">
        <aside className="sidebar">
          <Brand />
          <span className="eyebrow">{t("caringFor")}</span>
          {switcher}
          <nav aria-label={t("menu")}>{navLinks("nav-link")}</nav>
        </aside>
        <div className="content">
          <header className="topbar">
            <Brand />
            {switcher}
          </header>
          <main id="main" tabIndex="-1">
            <Page key={`${route}-${elder.id}`} />
          </main>
        </div>
        <nav className="tabbar" aria-label={t("menu")}>
          {navLinks("tab")}
        </nav>
      </div>
    </AppContext.Provider>
  );
}
