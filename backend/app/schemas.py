from datetime import date, datetime, time
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.pattern import parse_pattern

Language = Literal["kn", "hi", "en"]
FoodTiming = Literal["before", "after", "with", "any"]


class Login(BaseModel):
    email: str = Field(pattern=r"^\S+@\S+\.\S+$")
    password: str = Field(min_length=8, max_length=72)  # bcrypt limit is 72 bytes


class PasswordChangeIn(BaseModel):
    current_password: str = Field(min_length=8, max_length=72)
    new_password: str = Field(min_length=8, max_length=72)


class ForgotPasswordIn(BaseModel):
    email: str = Field(pattern=r"^\S+@\S+\.\S+$")


class ResetPasswordIn(BaseModel):
    token: str = Field(min_length=20, max_length=128)
    new_password: str = Field(min_length=8, max_length=72)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    telegram_chat_id: str | None = None


class TelegramIn(BaseModel):
    chat_id: str = Field(min_length=1, max_length=64)


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class ElderIn(BaseModel):
    name: str = Field(min_length=1)
    language: Language = "en"
    timezone: str = "Asia/Kolkata"

    @field_validator("timezone")
    @classmethod
    def valid_timezone(cls, v: str) -> str:
        try:
            ZoneInfo(v)
        except Exception:
            raise ValueError(f"unknown timezone: {v}") from None
        return v


class ElderOut(ElderIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    screen_token: str


class MedicineIn(BaseModel):
    name: str = Field(min_length=1)
    strength: str | None = None
    photo_url: str | None = Field(None, max_length=300_000)  # link or small data: image
    food_timing: FoodTiming = "any"
    stock_count: float = Field(0, ge=0)
    refill_threshold: float = Field(0, ge=0)


class MedicineOut(MedicineIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    elder_id: int


class ScheduleIn(BaseModel):
    pattern: str
    morning_time: time = time(8, 0)
    afternoon_time: time = time(13, 0)
    night_time: time = time(20, 0)
    start_date: date
    end_date: date | None = None

    @field_validator("pattern")
    @classmethod
    def valid_pattern(cls, v: str) -> str:
        parse_pattern(v)  # raises ValueError -> 422
        return v


class ScheduleOut(ScheduleIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    medicine_id: int


class DoseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    elder_id: int
    medicine_id: int
    scheduled_at: datetime
    quantity: float
    status: str
    taken_at: datetime | None
    snooze_until: datetime | None


class NextDose(BaseModel):
    dose_id: int
    medicine_name: str
    strength: str | None
    photo_url: str | None
    quantity: float
    food_timing: str
    scheduled_at: datetime

    @classmethod
    def from_dose(cls, dose) -> "NextDose":
        return cls(
            dose_id=dose.id,
            medicine_name=dose.medicine.name,
            strength=dose.medicine.strength,
            photo_url=dose.medicine.photo_url,
            quantity=dose.quantity,
            food_timing=dose.medicine.food_timing,
            scheduled_at=dose.scheduled_at,
        )


class AppointmentIn(BaseModel):
    title: str = Field(min_length=1)
    doctor: str | None = None
    location: str | None = None
    starts_at: datetime  # elder's local time


class AppointmentOut(AppointmentIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    elder_id: int


class Screen(BaseModel):
    """Everything the elder's one screen shows."""

    elder_name: str
    language: str
    next_dose: NextDose | None
    next_appointment: AppointmentOut | None


# AI


class ScanIn(BaseModel):
    image: str = Field(description="Photo as a data URL: data:image/jpeg;base64,...")


class PrescriptionItem(BaseModel):
    """A medicine read from a prescription. Nothing is saved until the caregiver confirms."""

    name: str | None = None
    strength: str | None = None
    pattern: str | None = None
    food_timing: FoodTiming = "any"
    problem: str | None = None  # why the caregiver must fix this one before saving


class ConfirmItem(MedicineIn):
    pattern: str

    @field_validator("pattern")
    @classmethod
    def valid_pattern(cls, v: str) -> str:
        parse_pattern(v)
        return v


class ConfirmIn(BaseModel):
    start_date: date
    medicines: list[ConfirmItem]


class DocumentIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1)


class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


class SosOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    created_at: datetime


class PairCodeOut(BaseModel):
    code: str
    expires_at: datetime


class PairIn(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")


class PairOut(BaseModel):
    screen_token: str
    elder_name: str
