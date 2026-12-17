import { useState } from "react";
import { createRoot } from "react-dom/client";
import Caregiver from "./Caregiver.jsx";
import ElderScreen from "./ElderScreen.jsx";
import { LangProvider } from "./i18n.jsx";
import "./styles.css";

const store = {
  get: () => {
    try {
      return localStorage.getItem("screenToken");
    } catch {
      return null;
    }
  },
  set: (value) => {
    try {
      if (value) localStorage.setItem("screenToken", value);
      else localStorage.removeItem("screenToken");
    } catch {
      // private mode: the link in the address bar still works
    }
  },
};

// A phone connected with a code remembers it and only ever shows the elder screen.
// A "#/screen/<token>" link shows it too, without remembering (so family can preview it).
// Anything else is the family app.
function App() {
  const fromLink = location.hash.match(/^#\/screen\/(.+)$/)?.[1];
  const startFresh = new URLSearchParams(location.search).has("start");
  const [screenToken, setScreenToken] = useState(() => {
    if (startFresh) {
      store.set(null);
      return null;
    }
    return fromLink ?? store.get();
  });

  function connect(token) {
    store.set(token);
    setScreenToken(token);
  }

  function disconnect() {
    store.set(null);
    setScreenToken(null);
    location.hash = "";
  }

  if (screenToken) return <ElderScreen screenToken={screenToken} onDisconnected={disconnect} />;
  return (
    <LangProvider>
      <Caregiver onElderPhone={connect} />
    </LangProvider>
  );
}

createRoot(document.getElementById("root")).render(<App />);

// Offline support for the installed app (not in dev, where caching gets in the way).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js");
}
