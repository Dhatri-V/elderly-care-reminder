import { useEffect, useRef, useState } from "react";
import { api, fromUtc } from "./api.js";
import { reminderText, VOICE_LANG, WORDS } from "./words.js";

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
// anywhere, which is usually the family member setting up the phone.
function askForNotificationsOnFirstTap() {
  if (!("Notification" in window) || Notification.permission !== "default") return;
  window.addEventListener("pointerdown", () => Notification.requestPermission(), { once: true });
}

const timeText = (date, lang) =>
  date.toLocaleTimeString(VOICE_LANG[lang], { hour: "numeric", minute: "2-digit" });

// The ONE screen the elder sees: the tablet, what to do, one big button, and SOS.
export default function ElderScreen({ screenToken, onDisconnected }) {
  const [screen, setScreen] = useState(null);
  const [lost, setLost] = useState(false);
  const [offline, setOffline] = useState(false);
  const [sosSent, setSosSent] = useState(false);
  const [done, setDone] = useState(false);
  const spokenFor = useRef(null);

  async function load() {
    try {
      setScreen(await api("/screen", { screenToken }));
      setOffline(false);
    } catch (e) {
      if (e.status === 401) setLost(true);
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
  const appointment = screen?.next_appointment;
  const appointmentAt = appointment && new Date(appointment.starts_at);
  // Show the medicine from 30 minutes before it's due; until then, just "no medicine now".
  const showDose = dose && dueAt - 30 * 60_000 <= Date.now();
  const due = dose && dueAt <= new Date();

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

  if (lost) {
    return (
      <main className="elder">
        <section className="elder-card center">
          <p className="elder-msg">{WORDS[lang].notConnected}</p>
          <button className="elder-took" onClick={onDisconnected}>
            {WORDS[lang].connectAgain}
          </button>
        </section>
      </main>
    );
  }
  if (!screen) return <main className="elder" aria-busy="true" />;

  let card;
  if (done) {
    card = (
      <section className="elder-card center done" aria-live="assertive">
        <span className="elder-check" aria-hidden="true">✔</span>
        <p className="elder-msg">{words.done}</p>
      </section>
    );
  } else if (showDose) {
    card = (
      <section className="elder-card due">
        {/* Tapping the medicine says the reminder again. */}
        <button className="elder-repeat" onClick={() => speak(screen.elder_name, dose, lang)} aria-label={words.again}>
          {dose.photo_url ? (
            <img className="elder-photo" src={dose.photo_url} alt="" />
          ) : (
            <span className="elder-photo placeholder" aria-hidden="true">💊</span>
          )}
          <span className="elder-medicine">{dose.medicine_name}</span>
        </button>
        <p className="elder-take">{words.take(dose.quantity)}</p>
        {words.food[dose.food_timing] && <p className="elder-food">{words.food[dose.food_timing]}</p>}
        <div className="elder-actions">
          <button className="elder-took" onClick={() => act("take")}>
            ✔ {words.took}
          </button>
          <button className="elder-later" onClick={() => act("snooze")}>
            {words.later}
          </button>
        </div>
      </section>
    );
  } else {
    card = (
      <section className="elder-card center">
        <span className="elder-check" aria-hidden="true">✔</span>
        <p className="elder-msg">{words.nothing}</p>
        {dose && (
          <p className="elder-next">
            {words.next} {timeText(dueAt, lang)}
          </p>
        )}
      </section>
    );
  }

  return (
    <main className="elder">
      <header className="elder-hero">
        <span className="elder-avatar" aria-hidden="true">
          {screen.elder_name.slice(0, 1)}
        </span>
        <div>
          <p className="elder-name">{screen.elder_name}</p>
          <p className="elder-date">{new Date().toLocaleDateString(VOICE_LANG[lang], { weekday: "long", day: "numeric", month: "long" })}</p>
        </div>
      </header>
      {offline && <p className="elder-offline">{words.offline}</p>}
      {dose && (
        <section className="elder-summary" aria-label={words.next}>
          <div className="elder-summary-item">
            <span aria-hidden="true">💊</span>
            <p>{words.next}</p>
            <strong>{dose.medicine_name}</strong>
            {dose.strength && <small>{dose.strength}</small>}
          </div>
          <div className="elder-summary-item">
            <span aria-hidden="true">🕒</span>
            <p>{words.at}</p>
            <strong>{timeText(dueAt, lang)}</strong>
            {words.food[dose.food_timing] && <small>{words.food[dose.food_timing]}</small>}
          </div>
        </section>
      )}
      {card}
      {appointment && (
        <section className="elder-appointment" aria-label={words.appointment}>
          <span className="elder-appointment-icon" aria-hidden="true">📅</span>
          <div>
            <p className="elder-appointment-label">{words.appointment}</p>
            <strong>{appointment.title}</strong>
            <p>{appointmentAt.toLocaleDateString(VOICE_LANG[lang], { weekday: "short", day: "numeric", month: "short" })} · {timeText(appointmentAt, lang)}</p>
            {(appointment.doctor || appointment.location) && <p className="elder-appointment-meta">{[appointment.doctor, appointment.location].filter(Boolean).join(" · ")}</p>}
          </div>
        </section>
      )}
      <button className={`elder-sos ${sosSent ? "sent" : ""}`} onClick={sos}>
        {sosSent ? `✔ ${words.sosSent}` : words.sos}
      </button>
    </main>
  );
}
