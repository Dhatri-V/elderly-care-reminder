from collections import Counter
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app import ai, notify
from app.config import settings
from app.db import utcnow
from app.models import (
    CaregiverElder,
    DoseEvent,
    Elder,
    Medicine,
    Schedule,
    User,
    WeeklySummaryDelivery,
)
from app.pattern import parse_pattern


def local_time(elder: Elder, utc_time: datetime) -> str:
    return utc_time.replace(tzinfo=UTC).astimezone(ZoneInfo(elder.timezone)).strftime("%H:%M")


def generate_doses(db: Session, elder: Elder, day: date, after: datetime | None = None) -> int:
    """Create the day's DoseEvents from active schedules. Safe to run more than once.

    With `after` (UTC), only doses due after that time are created.
    Returns how many new doses were created.
    """
    schedules = (
        db.query(Schedule)
        .join(Medicine)
        .filter(Medicine.elder_id == elder.id, Schedule.start_date <= day)
        .filter((Schedule.end_date.is_(None)) | (Schedule.end_date >= day))
        .all()
    )
    tz = ZoneInfo(elder.timezone)
    created = 0
    for s in schedules:
        doses = parse_pattern(s.pattern)
        times = (s.morning_time, s.afternoon_time, s.night_time)
        for quantity, slot_time in zip(doses, times, strict=True):
            if quantity == 0:
                continue
            local = datetime.combine(day, slot_time, tzinfo=tz)
            scheduled_at = local.astimezone(UTC).replace(tzinfo=None)
            if after and scheduled_at < after:
                continue
            exists = db.query(DoseEvent).filter_by(schedule_id=s.id, scheduled_at=scheduled_at)
            if exists.first():
                continue
            db.add(
                DoseEvent(
                    elder_id=elder.id,
                    medicine_id=s.medicine_id,
                    schedule_id=s.id,
                    scheduled_at=scheduled_at,
                    quantity=quantity,
                )
            )
            created += 1
    db.commit()
    return created


def generate_today_for_all(db: Session) -> None:
    """Generate today's doses for every elder, using each elder's own timezone."""
    for elder in db.query(Elder).all():
        generate_doses(db, elder, datetime.now(ZoneInfo(elder.timezone)).date())


def refresh_upcoming(db: Session, elder: Elder, schedule: Schedule | None = None) -> None:
    """After medicines change: replace the schedule's upcoming reminders and create the rest
    of today's. Times that already passed today are skipped, so nothing shows as missed."""
    now = utcnow()
    if schedule is not None:
        db.query(DoseEvent).filter(
            DoseEvent.schedule_id == schedule.id,
            DoseEvent.status == "pending",
            DoseEvent.scheduled_at >= now,
        ).delete()
    generate_doses(db, elder, datetime.now(ZoneInfo(elder.timezone)).date(), after=now)


def mark_missed(db: Session) -> int:
    """Mark doses missed once they are overdue, and alert the caregivers."""
    cutoff = utcnow() - timedelta(minutes=settings.missed_after_minutes)
    overdue = (
        db.query(DoseEvent)
        .filter(
            ((DoseEvent.status == "pending") & (DoseEvent.scheduled_at <= cutoff))
            | ((DoseEvent.status == "snoozed") & (DoseEvent.snooze_until <= cutoff))
        )
        .all()
    )
    for dose in overdue:
        dose.status = "missed"
        notify.alert_caregivers(
            db,
            dose.elder_id,
            f"{dose.elder.name} missed {dose.quantity:g} x {dose.medicine.name} "
            f"(due {local_time(dose.elder, dose.scheduled_at)}).",
        )
    db.commit()
    return len(overdue)


def weekly_stats(db: Session, elder_id: int, now: datetime | None = None) -> list[dict]:
    now = now or utcnow()
    doses = (
        db.query(DoseEvent)
        .filter(DoseEvent.elder_id == elder_id)
        .filter(DoseEvent.scheduled_at >= now - timedelta(days=7), DoseEvent.scheduled_at <= now)
        .all()
    )
    counts: dict[str, Counter] = {}
    for dose in doses:
        counts.setdefault(dose.medicine.name, Counter())[dose.status] += 1
    return [
        {"medicine": name, "taken": c["taken"], "missed": c["missed"], "total": c.total()}
        for name, c in counts.items()
    ]


def plain_weekly_summary(elder: Elder, stats: list[dict]) -> str:
    if not stats:
        return f"Weekly medicine summary for {elder.name}: no doses were due in the last 7 days."
    lines = [f"Weekly medicine summary for {elder.name}:"]
    lines.extend(f"- {s['medicine']}: {s['taken']} taken, {s['missed']} missed." for s in stats)
    return "\n".join(lines)


def send_weekly_summaries(db: Session, now: datetime | None = None) -> int:
    """Send each opted-in caregiver one Sunday-evening report per elder."""
    now = now or utcnow()
    sent = 0
    for elder in db.query(Elder).all():
        local_now = (
            now.replace(tzinfo=UTC).astimezone(ZoneInfo(elder.timezone)).replace(tzinfo=None)
        )
        if local_now.weekday() != 6 or local_now.time() < time(19):
            continue
        week_start = local_now.date() - timedelta(days=6)
        caregivers = (
            db.query(User)
            .join(CaregiverElder, CaregiverElder.user_id == User.id)
            .filter(
                CaregiverElder.elder_id == elder.id,
                User.weekly_summary_enabled.is_(True),
                User.telegram_chat_id.is_not(None),
            )
            .all()
        )
        if not caregivers:
            continue
        stats = weekly_stats(db, elder.id, now)
        try:
            summary = (
                ai.weekly_summary(elder.name, stats)
                if stats
                else plain_weekly_summary(elder, stats)
            )
        except (ai.AIError, TimeoutError):
            summary = plain_weekly_summary(elder, stats)
        for caregiver in caregivers:
            already_sent = (
                db.query(WeeklySummaryDelivery)
                .filter_by(user_id=caregiver.id, elder_id=elder.id, week_start=week_start)
                .first()
            )
            if already_sent is None:
                notify.send_telegram(caregiver.telegram_chat_id, summary)
                db.add(
                    WeeklySummaryDelivery(
                        user_id=caregiver.id, elder_id=elder.id, week_start=week_start
                    )
                )
                sent += 1
    db.commit()
    return sent


def next_dose(db: Session, elder: Elder) -> DoseEvent | None:
    """Earliest dose that is pending, or snoozed with the snooze time passed."""
    now = utcnow()
    return (
        db.query(DoseEvent)
        .filter(DoseEvent.elder_id == elder.id)
        .filter(
            (DoseEvent.status == "pending")
            | ((DoseEvent.status == "snoozed") & (DoseEvent.snooze_until <= now))
        )
        .order_by(DoseEvent.scheduled_at)
        .first()
    )


def take_dose(db: Session, dose: DoseEvent) -> None:
    dose.status = "taken"
    dose.taken_at = utcnow()
    medicine = dose.medicine
    medicine.stock_count = max(0, medicine.stock_count - dose.quantity)
    if medicine.stock_count <= medicine.refill_threshold and not medicine.refill_alert_sent:
        medicine.refill_alert_sent = True
        notify.alert_caregivers(
            db,
            dose.elder_id,
            f"Refill needed: {medicine.name} for {dose.elder.name}, {medicine.stock_count:g} left.",
        )
    db.commit()


def snooze_dose(db: Session, dose: DoseEvent, minutes: int = 10) -> None:
    dose.status = "snoozed"
    dose.snooze_until = utcnow() + timedelta(minutes=minutes)
    db.commit()
