import { fromUtc } from "../api.js";
import { dayIn, doseTime, LOCALES, localDate, useApp } from "../app-context.js";
import { useT } from "../i18n.jsx";
import { Icon, Loaded, useLoad, useSubmit, useToast } from "../ui.jsx";
import { fraction } from "../words.js";

export function MedicinePhoto({ medicine, size = "md" }) {
  return medicine?.photo_url ? (
    <img className={`thumb ${size}`} src={medicine.photo_url} alt="" />
  ) : (
    <span className={`thumb ${size} placeholder`} aria-hidden="true">
      <Icon name="pill" size={size === "lg" ? 32 : 20} />
    </span>
  );
}

// "½ tablet", "2 tablets"
export function useTablets() {
  const t = useT();
  return (q) => t(q > 1 ? "tabletsN" : "tabletN", { n: fraction(q) });
}

// What happened today, in plain sentences.
export default function Today() {
  const { call, elder } = useApp();
  const base = `/elders/${elder.id}`;
  const result = useLoad(async () => {
    const [doses, medicines, appointments, sos] = await Promise.all([
      call(`${base}/doses`),
      call(`${base}/medicines`),
      call(`${base}/appointments`),
      call(`${base}/sos`),
    ]);
    return { doses, medicines, appointments, sos };
  }, [elder.id]);

  return <Loaded result={result}>{(data) => <Day data={data} reload={result.reload} />}</Loaded>;
}

function Day({ data, reload }) {
  const { call, elder, lang, go } = useApp();
  const t = useT();
  const tablets = useTablets();
  const toast = useToast();
  const [submit, busy] = useSubmit();
  const fmt = (date, options) => date.toLocaleString(LOCALES[lang], { timeZone: elder.timezone, ...options });

  const today = dayIn(new Date(), elder.timezone);
  const doses = data.doses.filter((d) => dayIn(fromUtc(d.scheduled_at), elder.timezone) === today);
  const taken = doses.filter((d) => d.status === "taken").length;
  const missed = doses.filter((d) => d.status === "missed");
  const medicine = (id) => data.medicines.find((m) => m.id === id);
  const lowStock = data.medicines.filter((m) => m.refill_threshold > 0 && m.stock_count <= m.refill_threshold);
  const nowLocal = new Date().toLocaleString("sv", { timeZone: elder.timezone }).replace(" ", "T").slice(0, 16);
  const nextVisit = data.appointments.find((a) => a.starts_at.slice(0, 16) >= nowLocal);
  const recentSos = data.sos.filter((s) => Date.now() - fromUtc(s.created_at) < 24 * 3600_000);

  async function markTaken(dose) {
    if (await submit(() => call(`/doses/${dose.id}/take`, { method: "POST" }))) {
      toast(t("markedTaken", { name: medicine(dose.medicine_id)?.name }));
      reload();
    }
  }

  // Nothing set up yet: show the two things to do.
  if (data.medicines.length === 0) {
    return (
      <div className="stack narrow">
        <h1>{t("setUpTitle", { name: elder.name })}</h1>
        <ol className="setup">
          <li>
            <span className="setup-num">1</span>
            <div className="grow">
              <strong>{t("setUp1")}</strong>
              <p className="muted">{t("setUp1Hint")}</p>
            </div>
            <button className="btn" onClick={() => go("medicines/new")}>
              {t("addMedicine")}
            </button>
          </li>
          <li>
            <span className="setup-num">2</span>
            <div className="grow">
              <strong>{t("setUp2", { name: elder.name })}</strong>
              <p className="muted">{t("setUp2Hint")}</p>
            </div>
            <button className="btn ghost" onClick={() => go("more/phone")}>
              {t("connectPhoneShort")}
            </button>
          </li>
        </ol>
      </div>
    );
  }

  let summary;
  if (doses.length === 0) summary = { tone: "", text: t("noneToday", { name: elder.name }) };
  else if (missed.length) summary = { tone: "danger", text: t("missedToday", { name: elder.name, n: missed.length }) };
  else if (taken === doses.length) summary = { tone: "ok", text: t("allTaken", { name: elder.name }) };
  else summary = { tone: "", text: t("takenSoFar", { name: elder.name, taken, total: doses.length }) };

  return (
    <div className="stack narrow">
      <header>
        <p className="eyebrow">{fmt(new Date(), { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1>{t("todayFor", { name: elder.name })}</h1>
      </header>

      {recentSos.length > 0 && (
        <div className="banner danger big" role="alert">
          <Icon name="bell" />
          <div>
            <strong>{t("sosPressed", { name: elder.name })}</strong>
            <div>{fmt(fromUtc(recentSos[0].created_at), { hour: "numeric", minute: "2-digit", weekday: "short" })}</div>
          </div>
        </div>
      )}

      <p className={`summary-line ${summary.tone}`}>{summary.text}</p>

      {doses.length > 0 && (
        <ul className="list card">
          {doses.map((d) => {
            const m = medicine(d.medicine_id);
            const overdue = d.status !== "taken" && fromUtc(d.scheduled_at) <= new Date();
            return (
              <li key={d.id} className={`dose-row ${d.status}`}>
                <span className="time">{doseTime(d, elder.timezone, lang)}</span>
                <MedicinePhoto medicine={m} />
                <span className="grow">
                  <strong>{m?.name}</strong>
                  <span className="muted block">{tablets(d.quantity)}</span>
                </span>
                <span className={`status-word ${d.status}`}>
                  {d.status === "taken" && "✔ "}
                  {d.status === "missed" && "✗ "}
                  {t(`status_${d.status}`)}
                </span>
                {overdue && (
                  <button className="btn small ghost" onClick={() => markTaken(d)} disabled={busy}>
                    {t("sheTookIt")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {lowStock.map((m) => (
        <p key={m.id} className="banner warn">
          <Icon name="alert" />
          <span>{t("runningLow", { name: m.name, n: fraction(m.stock_count) })}</span>
        </p>
      ))}

      {nextVisit && (
        <p className="banner info">
          <Icon name="calendar" />
          <span>
            {t("nextVisitLine", {
              title: nextVisit.title,
              when: localDate(nextVisit.starts_at).toLocaleString(LOCALES[lang], {
                weekday: "long",
                day: "numeric",
                month: "short",
                hour: "numeric",
                minute: "2-digit",
              }),
            })}
            {nextVisit.doctor && ` · ${nextVisit.doctor}`}
          </span>
        </p>
      )}
    </div>
  );
}
