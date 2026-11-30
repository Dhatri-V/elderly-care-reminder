# Elderly Care & Medicine Reminder

Caregivers set up medicines, schedules and appointments; the elder sees one simple screen that speaks each reminder.

## Run the whole app

Needs Python 3.11+ and Node 20+. Three terminals:

```bash
# 1. API (http://127.0.0.1:8000/docs)
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev,analytics]"
cp .env.example .env            # then fill in the keys you have (all optional)
uvicorn app.main:app --reload
```

```bash
# 2. App (http://localhost:5173)
cd frontend
npm install
npm run dev
```

```bash
# 3. Analytics dashboard (http://localhost:8501)
cd backend && source .venv/bin/activate
streamlit run analytics.py
```

Then open http://localhost:5173, register as a caregiver, add an elder, a medicine and a schedule, and open the elder's "Elder screen link" on their phone.

If port 8000 is taken, run the API with `--port 8010` and start the app with `API_PORT=8010 npm run dev`.

Without any keys the app still works: reminders, the elder screen, SOS, appointments and analytics need none. `TELEGRAM_BOT_TOKEN` turns on caregiver alerts, and `GEMINI_API_KEY` turns on the AI helpers.

## Backend

FastAPI + SQLAlchemy API in `backend/`. Uses SQLite by default; set `DATABASE_URL` (see `backend/.env.example`) for MySQL, e.g. `mysql+pymysql://user:pass@host:3306/elderly_care`.

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --reload   # API docs at http://127.0.0.1:8000/docs
pytest                          # run tests
ruff check . && ruff format --check .
```

### Reminders and alerts

While the server runs, a background job creates each elder's doses for today (every 30 min) and marks doses **missed** 30 minutes after they're due (or after a snooze ends).
Caregivers get a Telegram message for missed doses and when a medicine's stock reaches its refill threshold.

1. Create a bot with [@BotFather](https://t.me/BotFather) and put its token in `TELEGRAM_BOT_TOKEN`.
2. Each caregiver messages the bot, then saves their chat id with `PUT /auth/me/telegram`.

### Elder screen, SOS and appointments

Each elder has a `screen_token` (shown in `GET /elders/{id}`). The elder's device sends it as the `X-Screen-Token` header to `GET /screen` (next dose and next appointment), `POST /screen/doses/{id}/take`, `POST /screen/doses/{id}/snooze` and `POST /screen/sos`. SOS sends a Telegram alert to every caregiver. If a phone is lost, `POST /elders/{id}/screen-token` makes a new token.

### AI helpers

Set `GEMINI_API_KEY` (free at https://aistudio.google.com/apikey). Models are tried in the order of `LLM_MODELS`, and each gets up to `AI_TIMEOUT_SECONDS`. The default list uses only free models: Gemini Flash, then Gemini Flash-Lite, then a free Nemotron model on OpenRouter (needs `OPENROUTER_API_KEY`). Models without a key are skipped. To use Qwen, add e.g. `openrouter/qwen/qwen3.7-flash` to `LLM_MODELS` (a paid OpenRouter model).

- `POST /elders/{id}/prescriptions/scan`: reads a prescription photo into draft medicines. **Nothing is saved** until the caregiver checks them and calls `POST /elders/{id}/prescriptions/confirm`.
- `POST /elders/{id}/documents` and `POST /elders/{id}/ask`: answers questions only from that elder's documents (stored in ChromaDB in `CHROMA_DIR`), with numbered sources. Dosage questions are refused.
- `GET /elders/{id}/summary/weekly`: last 7 days taken/missed per medicine, plus a short AI summary.

The first time documents are added, ChromaDB downloads its small local embedding model. Tests never call a real AI service.

No database migrations yet: after pulling new model changes, delete `elderly_care.db` and `chroma_data/` so both are recreated together.

### Adherence analytics

A Streamlit dashboard for the app owner: adherence %, taken/missed per day (in each elder's own timezone), per medicine, and medicines that need a refill. It reads the database directly, so don't expose it publicly.

```bash
cd backend
pip install -e ".[analytics]"
streamlit run analytics.py
```

## App (PWA)

React + Vite app in `frontend/`. Run the backend first, then:

```bash
cd frontend
npm install
npm run dev     # http://localhost:5173 (calls the backend through /api)
npm test
npm run build   # production build in dist/
```

The app works on phones and desktops (sidebar on desktop, bottom tabs on phones), in light and dark mode, and in English, Hindi or Kannada (Settings → App language). It can be installed to the home screen and opens without network.

**Caregivers** sign up, add the people they care for, and switch between them at the top:

- **Today**: today's doses (taken / due / missed, with "Mark taken"), adherence over 7 days, medicines that need a refill, upcoming visits, and SOS alerts from the last day.
- **Medicines**: each medicine with a tablet photo, food timing, stock and schedules. Doses are typed as morning-afternoon-night (`1-0-1`, `½-0-1`) with a live preview. "Daily plan" shows what to take in the morning, afternoon and night.
- **Visits**: upcoming and past doctor visits.
- **Assistant**: scan a prescription (check every line before saving), ask questions about the elder's documents (answers cite their sources, no dose advice), and a weekly report.
- **Settings**: people, the elder screen link, Telegram alerts, app language, log out.

**Elders** use the screen link from Settings (`/#/screen/<token>`), opened once on their phone and added to the home screen. It shows one big card with the tablet photo, name, dose and food timing, a huge **I TOOK IT** button, **Remind me later**, and an **SOS** button that is always on screen. Reminders are spoken in Kannada, Hindi or English and shown as a phone notification (the first tap on the screen asks for permission). If the phone has no voice for the elder's language, the reminder is spoken in English. Medicine and elder names typed in Kannada or Hindi script sound best.

Screenshots are in [`docs/screenshots`](docs/screenshots).
