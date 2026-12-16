import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import { AppContext } from "./app-context.js";
import { LANGUAGES, useLang, useT } from "./i18n.jsx";
import Medicines from "./pages/Medicines.jsx";
import More, { ElderForm } from "./pages/More.jsx";
import Today from "./pages/Today.jsx";
import { ConfirmProvider, ErrorState, Field, focusFirstError, Icon, Loading, Segmented, ToastProvider } from "./ui.jsx";

const TABS = {
  today: { icon: "home", page: Today },
  medicines: { icon: "pill", page: Medicines },
  more: { icon: "menu", page: More },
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

// "#/more/visits" -> tab "more", sub-page "visits"
function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, "").split("/");
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const go = useCallback((path) => {
    location.hash = `#/${path}`;
    window.scrollTo(0, 0);
  }, []);
  const tab = TABS[route[0]] ? route[0] : "today";
  return [tab, route[1], go];
}

export default function Caregiver({ onElderPhone }) {
  const [token, setToken] = useState(() => store.get("token"));
  const login = (value) => {
    store.set("token", value);
    setToken(value);
  };
  return (
    <ToastProvider>
      <ConfirmProvider>
        {token ? (
          <Shell token={token} logout={() => login(null)} />
        ) : (
          <Welcome onLogin={login} onElderPhone={onElderPhone} />
        )}
      </ConfirmProvider>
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

// First thing anyone sees: who is using this phone?
function Welcome({ onLogin, onElderPhone }) {
  const t = useT();
  const [lang, setLang] = useLang();
  const [step, setStep] = useState("choose");

  if (step === "elder") return <PairPhone onBack={() => setStep("choose")} onConnected={onElderPhone} />;
  if (step === "family") return <Login onBack={() => setStep("choose")} onLogin={onLogin} />;

  return (
    <main className="auth">
      <div className="auth-card">
        <Brand />
        <h1>{t("whoUses")}</h1>
        <button className="choice" onClick={() => setStep("elder")}>
          <span className="choice-icon" aria-hidden="true">💊</span>
          <span>
            <strong>{t("iTake")}</strong>
            <span className="muted block">{t("iTakeHint")}</span>
          </span>
        </button>
        <button className="choice" onClick={() => setStep("family")}>
          <span className="choice-icon" aria-hidden="true">🤝</span>
          <span>
            <strong>{t("iHelp")}</strong>
            <span className="muted block">{t("iHelpHint")}</span>
          </span>
        </button>
        <div className="auth-lang">
          <Segmented name="welcome-lang" label={t("appLanguage")} value={lang} onChange={setLang} options={LANGUAGES} />
        </div>
      </div>
    </main>
  );
}

// The elder's phone: type the 6 numbers the family sees in their app.
function PairPhone({ onBack, onConnected }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function connect(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const { screen_token } = await api("/screen/pair", { method: "POST", body: { code } });
      onConnected(screen_token);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth-card">
        <button className="btn ghost small back" onClick={onBack}>
          ← {t("back")}
        </button>
        <h1>{t("typeCode")}</h1>
        <p className="muted">{t("typeCodeHint")}</p>
        <form className="form" onSubmit={connect} noValidate>
          <label className="visually-hidden" htmlFor="pair-code">
            {t("typeCode")}
          </label>
          <input
            id="pair-code"
            className="code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            autoFocus
          />
          {error && (
            <p className="banner danger" role="alert">
              <Icon name="alert" /> {error}
            </p>
          )}
          <button className="btn block big" disabled={busy || code.length !== 6}>
            {busy ? t("pleaseWait") : t("connect")}
          </button>
        </form>
      </div>
    </main>
  );
}

function Login({ onBack, onLogin }) {
  const t = useT();
  const [mode, setMode] = useState("register");
  const [values, setValues] = useState({ email: "", password: "", resetToken: "", newPassword: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setValues({ ...values, [key]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    const found = {};
    if (mode !== "reset" && !/^\S+@\S+\.\S+$/.test(values.email)) found.email = t("badEmail");
    if (["register", "login"].includes(mode) && values.password.length < 8) found.password = t("shortPassword");
    if (mode === "reset" && values.newPassword.length < 8) found.newPassword = t("shortPassword");
    if (mode === "reset" && !values.resetToken) found.resetToken = t("resetCodeRequired");
    setErrors(found);
    if (Object.keys(found).length) return focusFirstError();

    setBusy(true);
    try {
      if (mode === "forgot") {
        await api("/auth/forgot", { method: "POST", body: { email: values.email.trim() } });
        setMode("reset");
        setBusy(false);
        return;
      }
      if (mode === "reset") {
        await api("/auth/reset", { method: "POST", body: { token: values.resetToken, new_password: values.newPassword } });
        setMode("login");
        setValues({ ...values, password: "", resetToken: "", newPassword: "" });
        setErrors({ form: t("passwordReset") });
        setBusy(false);
        return;
      }
      const body = { email: values.email.trim(), password: values.password };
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
        <button className="btn ghost small back" onClick={onBack}>
          ← {t("back")}
        </button>
        <h1>{mode === "register" ? t("createAccount") : mode === "login" ? t("welcomeBack") : mode === "forgot" ? t("forgotPassword") : t("resetPassword")}</h1>
        <form className="form" onSubmit={submit} noValidate>
          {mode !== "reset" && <Field label={t("email")} error={errors.email}>
            <input type="email" value={values.email} onChange={set("email")} autoComplete="email" autoFocus />
          </Field>}
          {["register", "login"].includes(mode) && <Field label={t("password")} hint={mode === "register" ? t("passwordHint") : null} error={errors.password}>
            <input
              type="password"
              value={values.password}
              onChange={set("password")}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </Field>}
          {mode === "forgot" && <p className="muted">{t("forgotPasswordHint")}</p>}
          {mode === "reset" && <>
            <Field label={t("resetCode")} error={errors.resetToken}>
              <input value={values.resetToken} onChange={set("resetToken")} autoComplete="one-time-code" autoFocus />
            </Field>
            <Field label={t("newPassword")} hint={t("passwordHint")} error={errors.newPassword}>
              <input type="password" value={values.newPassword} onChange={set("newPassword")} autoComplete="new-password" />
            </Field>
          </>}
          {errors.form && (
            <p className="banner danger" role="alert">
              <Icon name="alert" /> {errors.form}
            </p>
          )}
          <button className="btn block big" disabled={busy}>
            {busy ? t("pleaseWait") : mode === "register" ? t("createAccount") : mode === "login" ? t("signIn") : mode === "forgot" ? t("sendResetCode") : t("resetPassword")}
          </button>
        </form>
        {["register", "login"].includes(mode) && <button
          className="btn ghost block"
          onClick={() => {
            setMode(mode === "register" ? "login" : "register");
            setErrors({});
          }}
        >
          {mode === "register" ? t("haveAccount") : t("newHere")}
        </button>}
        {mode === "login" && <button className="btn ghost block" onClick={() => { setMode("forgot"); setErrors({}); }}>
          {t("forgotPassword")}
        </button>}
        {["forgot", "reset"].includes(mode) && <button className="btn ghost block" onClick={() => { setMode("login"); setErrors({}); }}>
          {t("backToSignIn")}
        </button>}
      </div>
    </main>
  );
}

function Shell({ token, logout }) {
  const t = useT();
  const [lang] = useLang();
  const [tab, sub, go] = useRoute();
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
                go("today");
              }}
            />
          </div>
        </main>
      </AppContext.Provider>
    );
  }

  const Page = TABS[tab].page;
  // With one person there is nothing to switch, so just show the name.
  const switcher =
    elders.length > 1 ? (
      <label className="switcher">
        <span className="visually-hidden">{t("lookingAfter")}</span>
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
    ) : (
      <span className="switcher">
        <span className="avatar" aria-hidden="true">
          {elder.name.slice(0, 1)}
        </span>
        <strong>{elder.name}</strong>
      </span>
    );
  const navLinks = (className) =>
    Object.entries(TABS).map(([name, { icon }]) => (
      <a key={name} href={`#/${name}`} className={className} aria-current={tab === name ? "page" : undefined}>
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
          {switcher}
          <nav aria-label={t("menu")}>{navLinks("nav-link")}</nav>
        </aside>
        <div className="content">
          <header className="topbar">
            <Brand />
            {switcher}
          </header>
          <main id="main" tabIndex="-1">
            <Page key={`${tab}-${elder.id}`} sub={sub} />
          </main>
        </div>
        <nav className="tabbar" aria-label={t("menu")}>
          {navLinks("tab")}
        </nav>
      </div>
    </AppContext.Provider>
  );
}
