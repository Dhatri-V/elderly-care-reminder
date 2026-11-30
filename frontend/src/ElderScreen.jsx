import { useEffect, useRef, useState } from "react";
import { api, fromUtc } from "./api.js";
import { fraction, reminderText, VOICE_LANG, WORDS } from "./words.js";

function findVoice(lang) {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang.replace("_", "-") === VOICE_LANG[lang]) ??
    voices.find((v) => v.lang.startsWith(lang));
}

// Speak `textFor(lang)` in the elder's language. If the phone has no voice for it, speak
// English rather than letting another voice mangle Kannada or Hindi.
function say(textFor, lang) {
  if (!window.speechSynthesis) return;
  let voice = findVoice(lang);
  if (!voice) {
    lang = "en";
    voice = findVoice("en");
  }
  const utterance = new SpeechSynthesisUtterance(textFor(lang));
  utterance.lang = VOICE_LANG[lang];
  if (voice) utterance.voice = voice;
  utterance.rate = 0.85;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

const speak = (name, dose, lang) => say((l) => reminderText(name, dose, l), lang);

// Show a phone notification too, so the reminder is seen when the screen is in the background.
async function notify(name, dose, lang) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const options = {
    body: reminderText(name, dose, lang),
    tag: `dose-${dose.dose_id}`,
    icon: "/icon-192.png",
    data: { url: location.href },
  };
  const registration = await navigator.serviceWorker?.getRegistration();
  if (registration) registration.showNotification(dose.medicine_name, options);
  else new Notification(dose.medicine_name, options);
}

// Notifications need permission, and browsers only ask after a tap. Ask on the first tap
// anywhere, which is usually the caregiver setting up the phone.
function askForNotificationsOnFirstTap() {
  if (!("Notification" in window) || Notification.permission !== "default") return;
  window.addEventListener("pointerdown", () => Notification.requestPermission(), { once: true });
}

const timeText = (date, lang) =>
  date.toLocaleTimeString(VOICE_LANG[lang], { hour: "numeric", minute: "2-digit" });

// The ONE screen the elder sees.
export default function ElderScreen({ screenToken }) {
  const [screen, setScreen] = useState(null);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [sosSent, setSosSent] = useState(false);
  const [done, setDone] = useState(false);
  const spokenFor = useRef(null);

  async function load() {
    try {
      setScreen(await api("/screen", { screenToken }));
      setError("");
      setOffline(false);
    } catch (e) {
      if (e.status) setError(e.message);
      else setOffline(true); // no network: keep showing what we have
    }
  }

  useEffect(() => {
    load();
    askForNotificationsOnFirstTap();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [screenToken]);

  const dose = screen?.next_dose;
  const lang = screen?.language ?? "en";
  const words = WORDS[lang];
  const dueAt = dose && fromUtc(dose.scheduled_at);
  const due = dose && dueAt <= new Date();
  // Buttons appear 30 minutes early, so a dose many hours away can't be tapped by mistake.
  const canTake = dose && dueAt - 30 * 60_000 <= Date.now();

  useEffect(() => {
    if (screen) document.documentElement.lang = lang;
  }, [lang, screen]);

  // Speak once when a dose becomes due.
  useEffect(() => {
    if (due && spokenFor.current !== dose.dose_id) {
      spokenFor.current = dose.dose_id;
      speak(screen.elder_name, dose, lang);
      notify(screen.elder_name, dose, lang);
    }
  }, [due, dose?.dose_id]);

  async function act(action) {
    try {
      await api(`/screen/doses/${dose.dose_id}/${action}`, { method: "POST", screenToken });
      if (action === "take") {
        setDone(true);
        say((l) => WORDS[l].done, lang);
        setTimeout(() => setDone(false), 5000);
      }
      load();
    } catch {
      setOffline(true);
    }
  }

  async function sos() {
    try {
      await api("/screen/sos", { method: "POST", screenToken });
      setSosSent(true);
      setTimeout(() => setSosSent(false), 10_000);
    } catch {
      setOffline(true);
    }
  }

  if (error) {
    return (
      <main className="elder">
        <div className="elder-card center">
          <p className="elder-big">⚠️</p>
          <p className="elder-msg">{error}</p>
        </div>
      </main>
    );
  }
  if (!screen) return <main className="elder" aria-busy="true" />;

  return (
    <main className="elder">
      <h1 className="elder-name">{screen.elder_name}</h1>
      {offline && <p className="elder-offline">{words.offline}</p>}

      {done ? (
        <section className="elder-card center done" aria-live="assertive">
          <span className="elder-check" aria-hidden="true">✔</span>
          <p className="elder-msg">{words.done}</p>
        </section>
      ) : dose ? (
        <section className={`elder-card ${canTake ? "due" : ""}`}>
          {!canTake && <p className="elder-next">{words.next}</p>}
          {dose.photo_url ? (
            <img className="elder-photo" src={dose.photo_url} alt="" />
          ) : (
            <span className="elder-photo placeholder" aria-hidden="true">💊</span>
          )}
          <p className="elder-medicine">
            {dose.medicine_name} <span>{dose.strength}</span>
          </p>
          <p className="elder-qty" aria-label={`${dose.quantity}`}>
            × {fraction(dose.quantity)}
          </p>
          {words.food[dose.food_timing] && <p className="elder-food">{words.food[dose.food_timing]}</p>}
          <p className="elder-when">
            🕒 {timeText(fromUtc(dose.scheduled_at), lang)}
            <button className="elder-speak" aria-label={words.again} onClick={() => speak(screen.elder_name, dose, lang)}>
              🔊
            </button>
          </p>
          {canTake && (
            <div className="elder-actions">
              <button className="elder-took" onClick={() => act("take")}>
                ✔ {words.took}
              </button>
              <button className="elder-later" onClick={() => act("snooze")}>
                ⏰ {words.later}
              </button>
            </div>
          )}
        </section>
      ) : (
        <section className="elder-card center">
          <span className="elder-check" aria-hidden="true">✔</span>
          <p className="elder-msg">{words.nothing}</p>
        </section>
      )}

      {screen.next_appointment && !done && (
        <p className="elder-visit">
          🩺 {words.appointment}: {screen.next_appointment.title},{" "}
          {new Date(screen.next_appointment.starts_at).toLocaleString(VOICE_LANG[lang], {
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "numeric",
            minute: "2-digit",
          })}
        </p>
      )}

      <button className={`elder-sos ${sosSent ? "sent" : ""}`} onClick={sos}>
        {sosSent ? `✔ ${words.sosSent}` : words.sos}
      </button>
    </main>
  );
}
