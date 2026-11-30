import { fromUtc } from "../api.js";
import { dayIn, doseTime, LOCALES, localDate, useApp } from "../app-context.js";
import { useT } from "../i18n.jsx";
import { Empty, Icon, Loaded, useLoad, useSubmit, useToast } from "../ui.jsx";
import { fraction } from "../words.js";

const WEEK = 7 * 24 * 3600_000;

export function MedicinePhoto({ medicine, size = "md" }) {
  return medicine?.photo_url ? (
    <img className={`thumb ${size}`} src={medicine.photo_url} alt="" />
  ) : (
    <span className={`thumb ${size} placeholder`} aria-hidden="true">
      <Icon name="pill" size={size === "lg" ? 32 : 20} />
    </span>
  );
}

// Dashboard for the selected elder: today's doses, adherence, refills, visits, SOS.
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

  return (
    <Loaded result={result}>
      {(data) => <Dashboard data={data} reload={result.reload} />}
    </Loaded>
  );
}

function Dashboard({ data, reload }) {
  const { call, elder, lang, go } = useApp();
  const t = useT();
  const base = `/elders/${elder.id}`;
  const toast = useToast();
  const [submit, busy] = useSubmit();
  const today = dayIn(new Date(), elder.timezone);
  const todays = data.doses.filter((d) => dayIn(fromUtc(d.scheduled_at), elder.timezone) === today);
  const count = (status) => todays.filter((d) => d.status === status).length;
  const lastWeek = data.doses.filter(
    (d) => Date.now() - fromUtc(d.scheduled_at) < WEEK && ["taken", "missed"].includes(d.status),
  );
  const adherence = lastWeek.length
    ? Math.round((100 * lastWeek.filter((d) => d.status === "taken").length) / lastWeek.length)
    : null;
  const lowStock = data.medicines.filter((m) => m.refill_threshold > 0 && m.stock_count <= m.refill_threshold);
  const nowLocal = new Date().toLocaleString("sv", { timeZone: elder.timezone }).replace(" ", "T");
  const upcoming = data.appointments.filter((a) => a.starts_at >= nowLocal.slice(0, 16)).slice(0, 3);
  const recentSos = data.sos.filter((s) => Date.now() - fromUtc(s.created_at) < 24 * 3600_000);
  const medicine = (id) => data.medicines.find((m) => m.id === id);

  async function generate() {
    if (await submit(() => call(`${base}/doses/generate?day=${today}`, { method: "POST" }))) reload();
  }

  async function markTaken(dose) {
    const ok = await submit(() => call(`/doses/${dose.id}/take`, { method: "POST" }));
    if (ok) {
      toast(t("markedTaken", { name: medicine(dose.medicine_id)?.name }));
      reload();
    }
  }

  const fmt = (date, options) => date.toLocaleString(LOCALES[lang], options);

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <p className="eyebrow">{fmt(new Date(), { weekday: "long", day: "numeric", month: "long", timeZone: elder.timezone })}</p>
          <h1>{t("todayFor", { name: elder.name })}</h1>
        </div>
      </header>

      {recentSos.length > 0 && (
        <div className="banner danger" role="alert">
          <Icon name="bell" />
          <div>
            <strong>{t("sosPressed", { name: elder.name })}</strong>
            <div>
              {recentSos
                .map((s) => fmt(fromUtc(s.created_at), { hour: "numeric", minute: "2-digit", weekday: "short" }))
                .join(" · ")}
            </div>
          </div>
        </div>
      )}

      <section className="stats" aria-label={t("summary")}>
        <Stat label={t("taken")} value={`${count("taken")}/${todays.length}`} tone="ok" />
        <Stat label={t("missed")} value={count("missed")} tone={count("missed") ? "danger" : ""} />
        <Stat label={t("adherence7")} value={adherence === null ? "–" : `${adherence}%`} tone={adherence !== null && adherence < 80 ? "warn" : "ok"} />
        <Stat label={t("needRefill")} value={lowStock.length} tone={lowStock.length ? "warn" : ""} />
      </section>

      <div className="grid-2">
        <section className="card">
          <h2>{t("todaysDoses")}</h2>
          {todays.length === 0 ? (
            <Empty icon="clock" title={t("noDosesToday")}>
              <p className="muted">{t("noDosesHint")}</p>
              <div className="row">
                <button className="btn" onClick={generate} disabled={busy}>
                  {t("createToday")}
                </button>
                <button className="btn ghost" onClick={() => go("medicines")}>
                  {t("addMedicine")}
                </button>
              </div>
            </Empty>
          ) : (
            <ul className="list">
              {todays.map((d) => (
                <li key={d.id} className="list-row">
                  <span className="time">{doseTime(d, elder.timezone, lang)}</span>
                  <MedicinePhoto medicine={medicine(d.medicine_id)} />
                  <span className="grow">
                    <strong>{medicine(d.medicine_id)?.name}</strong>
                    <span className="muted"> × {fraction(d.quantity)}</span>
                    <span className={`chip block ${d.status}`}>{t(d.status)}</span>
                  </span>
                  {d.status !== "taken" && fromUtc(d.scheduled_at) <= new Date(Date.now() + 3600_000) && (
                    <button className="btn small ghost" onClick={() => markTaken(d)} disabled={busy}>
                      {t("markTaken")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="stack">
          <section className="card">
            <h2>{t("refills")}</h2>
            {lowStock.length === 0 ? (
              <p className="muted">{t("stockOk")}</p>
            ) : (
              <ul className="list">
                {lowStock.map((m) => (
                  <li key={m.id} className="list-row">
                    <MedicinePhoto medicine={m} />
                    <span className="grow">
                      <strong>{m.name}</strong> {m.strength}
                    </span>
                    <span className="chip warn">{t("left", { n: fraction(m.stock_count) })}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <div className="row spread">
              <h2>{t("upcomingVisits")}</h2>
              <button className="btn small ghost" onClick={() => go("appointments")}>
                {t("seeAll")}
              </button>
            </div>
            {upcoming.length === 0 ? (
              <p className="muted">{t("noVisits")}</p>
            ) : (
              <ul className="list">
                {upcoming.map((a) => (
                  <li key={a.id} className="list-row">
                    <Icon name="calendar" />
                    <span className="grow">
                      <strong>{a.title}</strong>
                      {a.doctor && <span className="muted"> · {a.doctor}</span>}
                    </span>
                    <span className="muted">
                      {fmt(localDate(a.starts_at), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, tone = "" }) {
  return (
    <div className={`stat ${tone}`}>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}
