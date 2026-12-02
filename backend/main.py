import csv
import io
import json
import os
import random
import smtplib
import uuid
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from pathlib import Path
from typing import Any, Dict, List, Optional

import jwt
import numpy as np
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from passlib.context import CryptContext
from PIL import Image, ImageStat
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, create_engine, text
from sqlalchemy.orm import Session, declarative_base, relationship, sessionmaker

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
MODELS_DIR = BASE_DIR / "models"
UPLOADS_DIR = BASE_DIR / "uploads"
MODELS_DIR.mkdir(parents=True, exist_ok=True)
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

APP_NAME = os.getenv("APP_NAME", "Si-Itik")
SECRET_KEY = os.getenv("SECRET_KEY", "").strip()
if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY must be configured before starting the API.")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_HOURS = 24
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{(BASE_DIR / 'si_itik.db').as_posix()}")

SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "").strip()
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "").strip()
SMTP_FROM_NAME = os.getenv("SMTP_FROM_NAME", "Si-Itik Smart Poultry")

ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "").strip().lower()
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "").strip()

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer_scheme = HTTPBearer(auto_error=False)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(160), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), default="peternak", nullable=False)
    is_verified = Column(Boolean, default=False, nullable=False)

    farm_name = Column(String(150), default="Peternakan Bebek & Keluarga", nullable=False)
    flock_type = Column(String(100), default="Bebek & Keluarga (Bebek, Entok, Hibrida)", nullable=False)
    total_population = Column(Integer, default=0, nullable=False)
    quarantine_count = Column(Integer, default=0, nullable=False)
    growth_phase = Column(String(80), default="Pembesaran / Layer", nullable=False)
    cage_blocks_json = Column(Text, default='["Kandang Blok A", "Kandang Blok B", "Karantina"]', nullable=False)

    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)
    scans = relationship("ScanRecord", back_populates="user", cascade="all, delete-orphan")


class OtpCode(Base):
    __tablename__ = "otp_codes"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(160), index=True, nullable=False)
    code = Column(String(6), nullable=False)
    purpose = Column(String(30), default="verify_email", nullable=False)
    expires_at = Column(DateTime, nullable=False)
    used = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)


class ScanRecord(Base):
    __tablename__ = "scan_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), index=True, nullable=False)
    scan_type = Column(String(30), default="feses", nullable=False)
    flock_type = Column(String(100), default="Bebek & Keluarga (Bebek, Entok, Hibrida)", nullable=False)
    symptoms_json = Column(Text, default="[]", nullable=False)
    label = Column(String(20), nullable=False)
    label_name = Column(String(120), nullable=False)
    risk_level = Column(String(40), nullable=False)
    confidence = Column(Float, nullable=False)
    probabilities_json = Column(Text, nullable=False)
    description = Column(Text, nullable=False)
    recommendation = Column(Text, nullable=False)
    cage_location = Column(String(120), default="Kandang Blok A", nullable=False)
    notes = Column(Text, default="", nullable=False)
    image_filename = Column(String(255), default="", nullable=False)
    handled = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    user = relationship("User", back_populates="scans")


Base.metadata.create_all(bind=engine)


def ensure_schema_columns() -> None:
    if not DATABASE_URL.startswith("sqlite"):
        return
    with engine.begin() as conn:
        user_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(users)")).fetchall()}
        if "flock_type" not in user_cols:
            conn.execute(
                text(
                    "ALTER TABLE users ADD COLUMN flock_type VARCHAR(100) "
                    "DEFAULT 'Bebek & Keluarga (Bebek, Entok, Hibrida)' NOT NULL"
                )
            )
        scan_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(scan_records)")).fetchall()}
        if "flock_type" not in scan_cols:
            conn.execute(
                text(
                    "ALTER TABLE scan_records ADD COLUMN flock_type VARCHAR(100) "
                    "DEFAULT 'Bebek & Keluarga (Bebek, Entok, Hibrida)' NOT NULL"
                )
            )


ensure_schema_columns()


CLASS_INFO: Dict[str, Dict[str, str]] = {
    "cocci": {
        "label_name": "Koksidiosis (Coccidiosis)",
        "risk_level": "Tinggi",
        "description": "Indikasi infeksi protozoa Coccidia pada saluran pencernaan bebek, entok, atau keluarganya yang umumnya berkaitan dengan kelembapan tinggi, feses kemerahan/berlendir, atau alas kandang basah.",
        "recommendation": "Pisahkan ternak bergejala ke blok karantina, keringkan/ganti alas kandang, jaga kebersihan air minum, dan konsultasikan pemberian antikoksidia ke dokter hewan atau penyuluh.",
    },
    "healthy": {
        "label_name": "Normal / Sehat",
        "risk_level": "Rendah",
        "description": "Karakteristik visual sampel dan/atau kondisi klinis bebek/entok berada dalam rentang normal tanpa tanda dominan gangguan patogen utama.",
        "recommendation": "Pertahankan sanitasi kandang rutin, sirkulasi udara baik, kualitas pakan/air minum, serta lakukan pemantauan berkala.",
    },
    "ncd": {
        "label_name": "Newcastle Disease / Tetelo (NCD)",
        "risk_level": "Kritis",
        "description": "Pola gejala/sampel mengarah pada potensi infeksi virus NCD (tetelo) yang ditandai gangguan saraf/pernapasan dan menular cepat pada unggas air maupun unggas lain.",
        "recommendation": "Segera isolasi ketat ternak terdampak, batasi keluar-masuk orang/alat antar kandang, lakukan biosekuriti & disinfeksi menyeluruh, dan hubungi dinas/dokter hewan segera.",
    },
    "salmo": {
        "label_name": "Salmonellosis / Kolera Unggas",
        "risk_level": "Tinggi",
        "description": "Indikasi infeksi bakteri Salmonella/Pasteurella pada bebek/entok/keluarganya yang sering disertai diare kehijauan/keputihan, lesu, atau penurunan nafsu makan drastis.",
        "recommendation": "Pindahkan ternak sakit ke zona karantina, bersihkan tempat pakan dan minum secara menyeluruh, perketat biosekuriti, dan lakukan pemeriksaan lanjutan bersama tenaga kesehatan hewan.",
    },
}
CLASS_KEYS = ["cocci", "healthy", "ncd", "salmo"]

SYMPTOM_CATALOG: Dict[str, Dict[str, Any]] = {
    "leher_terpuntir": {
        "label": "Leher terpuntir (tortikolis) / gemetar",
        "weights": {"ncd": 4.5, "salmo": 0.5, "cocci": 0.0, "healthy": 0.0},
    },
    "gangguan_napas": {
        "label": "Sesak napas, ngorok, atau keluar lendir dari hidung/paruh",
        "weights": {"ncd": 3.5, "salmo": 1.2, "cocci": 0.0, "healthy": 0.0},
    },
    "lumpuh_sayap_kaki": {
        "label": "Kelumpuhan sayap/kaki atau sempoyongan",
        "weights": {"ncd": 3.2, "salmo": 1.0, "cocci": 0.2, "healthy": 0.0},
    },
    "kematian_mendadak": {
        "label": "Kematian mendadak lebih dari 1 ekor dalam 24 jam",
        "weights": {"ncd": 3.0, "salmo": 2.5, "cocci": 0.5, "healthy": 0.0},
    },
    "diare_hijau_putih": {
        "label": "Diare encer kehijauan atau keputihan menempel di kloaka",
        "weights": {"salmo": 3.5, "ncd": 1.5, "cocci": 0.5, "healthy": 0.0},
    },
    "feses_darah_lendir": {
        "label": "Feses bercampur darah segar/kecokelatan atau lendir pekat",
        "weights": {"cocci": 4.2, "salmo": 0.8, "ncd": 0.0, "healthy": 0.0},
    },
    "lesu_bulu_kusam": {
        "label": "Ternak lesu, menyendiri, sayap terkulai, dan bulu kusam",
        "weights": {"salmo": 2.2, "cocci": 2.0, "ncd": 1.5, "healthy": 0.0},
    },
    "nafsu_makan_turun": {
        "label": "Nafsu makan turun drastis namun minum berlebihan",
        "weights": {"salmo": 2.3, "cocci": 1.8, "ncd": 1.0, "healthy": 0.0},
    },
    "kandang_basah_lembap": {
        "label": "Alas kandang basah/lembap berlebih",
        "weights": {"cocci": 2.4, "salmo": 1.0, "ncd": 0.2, "healthy": 0.0},
    },
    "aktif_normal": {
        "label": "Ternak aktif bergerak, responsif, dan nafsu makan normal",
        "weights": {"healthy": 4.5, "cocci": 0.0, "ncd": 0.0, "salmo": 0.0},
    },
}


def evaluate_symptoms(symptom_keys: List[str]) -> Dict[str, float]:
    scores = {k: 0.2 for k in CLASS_KEYS}
    for key in symptom_keys:
        item = SYMPTOM_CATALOG.get(key)
        if not item:
            continue
        for cls_key, w in item["weights"].items():
            scores[cls_key] += float(w)

    total = sum(scores.values())
    if total <= 0:
        return {"cocci": 25.0, "healthy": 25.0, "ncd": 25.0, "salmo": 25.0}
    return {k: round((scores[k] / total) * 100.0, 2) for k in CLASS_KEYS}


class AIModelManager:
    def __init__(self) -> None:
        self.feses_model = None
        self.feses_input_size = (224, 224)
        self.feses_status = "belum dimuat"
        self.guard_model = None
        self.guard_status = "belum dimuat"

    def load_models(self) -> None:
        model_path = MODELS_DIR / "mobilenet_feses.h5"
        try:
            import tensorflow as tf

            if model_path.exists():
                self.feses_model = tf.keras.models.load_model(str(model_path), compile=False)
                shape = self.feses_model.input_shape
                if isinstance(shape, (list, tuple)):
                    target_shape = shape[0] if isinstance(shape[0], (list, tuple)) else shape
                    if len(target_shape) >= 3 and target_shape[1] and target_shape[2]:
                        self.feses_input_size = (int(target_shape[1]), int(target_shape[2]))
                self.feses_status = f"aktif ({model_path.name}, input {self.feses_input_size[0]}x{self.feses_input_size[1]})"
            else:
                self.feses_status = "file mobilenet_feses.h5 belum ditemukan di backend/models/"
        except Exception as exc:
            self.feses_status = f"gagal memuat model: {exc}"

        try:
            import tensorflow as tf

            self.guard_model = tf.keras.applications.MobileNetV2(
                weights="imagenet",
                include_top=True,
                input_shape=(224, 224, 3),
            )
            self.guard_status = "aktif (MobileNetV2 ImageNet)"
        except Exception as exc:
            self.guard_status = f"nonaktif/fallback ({exc})"

    def predict_feses_image(self, image_bytes: bytes) -> Dict[str, float]:
        try:
            pil_img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File gambar tidak valid atau rusak. Unggah format JPG, PNG, atau WEBP yang jelas.",
            )

        width, height = pil_img.size
        if width < 64 or height < 64:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Resolusi gambar terlalu kecil (minimal 64x64 piksel). Gunakan foto yang lebih jelas.",
            )

        stat = ImageStat.Stat(pil_img.resize((128, 128)))
        mean_brightness = sum(stat.mean) / 3.0
        mean_stddev = sum(stat.stddev) / 3.0
        if mean_brightness < 14.0 or mean_stddev < 8.0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Gambar terlalu gelap atau kurang memiliki detail visual yang jelas untuk dianalisis. Ambil foto ulang dengan pencahayaan cukup.",
            )

        if self.guard_model is not None:
            try:
                import tensorflow as tf

                guard_img = pil_img.resize((224, 224))
                guard_arr = tf.keras.applications.mobilenet_v2.preprocess_input(
                    np.expand_dims(np.asarray(guard_img, dtype=np.float32), axis=0)
                )
                guard_preds = self.guard_model.predict(guard_arr, verbose=0)[0]
                top_idx = int(np.argmax(guard_preds))
                top_prob = float(guard_preds[top_idx])
                decoded = tf.keras.applications.mobilenet_v2.decode_predictions(
                    np.expand_dims(guard_preds, axis=0), top=1
                )[0][0]
                imagenet_label = str(decoded[1]).lower()

                blocked_keywords = [
                    "web_site",
                    "menu",
                    "comic_book",
                    "packet",
                    "envelope",
                    "cellular_telephone",
                    "monitor",
                    "screen",
                    "notebook",
                    "keyboard",
                    "car",
                    "motorcycle",
                    "bicycle",
                    "shoe",
                    "sunglasses",
                    "watch",
                ]
                if top_prob >= 0.65 and any(k in imagenet_label for k in blocked_keywords):
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=f"Gambar terdeteksi sebagai objek non-sampel ({imagenet_label.replace('_', ' ')}). Unggah foto sampel feses/kondisi ternak yang sesuai.",
                    )
            except HTTPException:
                raise
            except Exception:
                pass

        if self.feses_model is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Model mobilenet_feses.h5 belum tersedia di folder backend/models/. Tempatkan file model atau gunakan mode Pemeriksaan Gejala Klinis.",
            )

        resized = pil_img.resize(self.feses_input_size)
        arr = np.asarray(resized, dtype=np.float32) / 255.0
        batch = np.expand_dims(arr, axis=0)

        raw_preds = self.feses_model.predict(batch, verbose=0)[0]
        probs_arr = np.asarray(raw_preds, dtype=np.float32).flatten()

        if probs_arr.min() < 0.0 or probs_arr.max() > 1.0 or abs(float(probs_arr.sum()) - 1.0) > 0.08:
            exp_x = np.exp(probs_arr - np.max(probs_arr))
            probs_arr = exp_x / np.sum(exp_x)

        if len(probs_arr) != len(CLASS_KEYS):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Jumlah kelas output model ({len(probs_arr)}) tidak sesuai dengan 4 kelas Si-Itik.",
            )

        probs_map = {k: round(float(probs_arr[i]) * 100.0, 2) for i, k in enumerate(CLASS_KEYS)}
        best_conf = max(probs_map.values())
        if best_conf < 40.0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Tingkat keyakinan prediksi gambar terlalu rendah ({best_conf}%). Pastikan sampel fokus, tidak buram, dan pencahayaan memadai.",
            )
        return probs_map


ai_manager = AIModelManager()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    return pwd_context.verify(plain_password, password_hash)


def create_access_token(user: User) -> str:
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "exp": datetime.now(timezone.utc) + timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token autentikasi tidak ditemukan.")
    try:
        payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = int(payload.get("sub", "0"))
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token tidak valid atau sudah kedaluwarsa.")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Pengguna tidak ditemukan.")
    return user


def send_otp_email(to_email: str, code: str, purpose: str) -> str:
    subject_label = "Verifikasi Akun Si-Itik" if purpose == "verify_email" else "Reset Password Akun Si-Itik"
    body = (
        f"Halo,\n\n"
        f"Kode OTP 6 digit Anda untuk {subject_label} adalah: {code}\n"
        f"Kode berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun.\n\n"
        f"Salam,\n{SMTP_FROM_NAME}"
    )

    if SMTP_USER and SMTP_PASSWORD:
        try:
            msg = EmailMessage()
            msg["Subject"] = f"{subject_label} - Kode OTP: {code}"
            msg["From"] = f"{SMTP_FROM_NAME} <{SMTP_USER}>"
            msg["To"] = to_email
            msg.set_content(body)

            with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as server:
                server.starttls()
                server.login(SMTP_USER, SMTP_PASSWORD)
                server.send_message(msg)
            return "email_smtp"
        except Exception as exc:
            print(f"\n[OTP FALLBACK - SMTP ERROR: {exc}] Tujuan: {to_email} | Purpose: {purpose} | OTP: {code}\n")
            return "console_fallback"

    print(f"\n==========================================")
    print(f"[SIMULASI OTP SI-ITIK] Email: {to_email}")
    print(f"Keperluan: {purpose} | Kode OTP: {code} (10 menit)")
    print(f"==========================================\n")
    return "console_simulasi"


def parse_cage_blocks(user: User) -> List[str]:
    try:
        data = json.loads(user.cage_blocks_json or "[]")
        if isinstance(data, list) and len(data) > 0:
            return [str(x).strip() for x in data if str(x).strip()]
    except Exception:
        pass
    return ["Kandang Blok A", "Kandang Blok B", "Karantina"]


def serialize_user(user: User) -> Dict[str, Any]:
    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "is_verified": user.is_verified,
        "farm_name": user.farm_name,
        "flock_type": user.flock_type or "Bebek & Keluarga (Bebek, Entok, Hibrida)",
        "total_population": user.total_population,
        "quarantine_count": user.quarantine_count,
        "growth_phase": user.growth_phase,
        "cage_blocks": parse_cage_blocks(user),
    }


def serialize_scan(scan: ScanRecord, owner: Optional[User] = None) -> Dict[str, Any]:
    try:
        probs = json.loads(scan.probabilities_json)
    except Exception:
        probs = {}
    try:
        symptom_keys = json.loads(scan.symptoms_json or "[]")
    except Exception:
        symptom_keys = []
    symptom_labels = [SYMPTOM_CATALOG[k]["label"] for k in symptom_keys if k in SYMPTOM_CATALOG]

    return {
        "id": scan.id,
        "user_id": scan.user_id,
        "owner_name": owner.full_name if owner else None,
        "farm_name": owner.farm_name if owner else None,
        "flock_type": scan.flock_type or (owner.flock_type if owner else "Bebek & Keluarga (Bebek, Entok, Hibrida)"),
        "scan_type": scan.scan_type,
        "symptoms": symptom_keys,
        "symptom_labels": symptom_labels,
        "label": scan.label,
        "label_name": scan.label_name,
        "risk_level": scan.risk_level,
        "confidence": scan.confidence,
        "probabilities": probs,
        "description": scan.description,
        "recommendation": scan.recommendation,
        "cage_location": scan.cage_location,
        "notes": scan.notes,
        "image_filename": scan.image_filename,
        "image_url": f"/uploads/{scan.image_filename}" if scan.image_filename else None,
        "handled": scan.handled,
        "created_at": scan.created_at.isoformat(),
    }


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    farm_name: Optional[str] = Field(default="Peternakan Bebek & Keluarga", max_length=150)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class OtpRequest(BaseModel):
    email: EmailStr
    purpose: str = Field(default="verify_email")


class VerifyOtpRequest(BaseModel):
    email: EmailStr
    code: Optional[str] = Field(default=None, min_length=6, max_length=6)
    otp_code: Optional[str] = Field(default=None, min_length=6, max_length=6)
    purpose: str = Field(default="verify_email")


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    code: str = Field(..., min_length=6, max_length=6)
    new_password: str = Field(..., min_length=6, max_length=128)


class ProfileNameUpdate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)


class AccountUpdate(BaseModel):
    email: EmailStr
    current_password: Optional[str] = Field(default=None)
    new_password: Optional[str] = Field(default=None, min_length=6, max_length=128)


class FarmProfileUpdate(BaseModel):
    farm_name: str = Field(..., min_length=2, max_length=150)
    flock_type: Optional[str] = Field(default="Bebek & Keluarga (Bebek, Entok, Hibrida)", max_length=100)
    total_population: int = Field(..., ge=0)
    quarantine_count: int = Field(..., ge=0)
    growth_phase: str = Field(..., min_length=2, max_length=80)
    cage_blocks: Optional[List[str]] = None


class CageBlockAddRequest(BaseModel):
    block_name: str = Field(..., min_length=2, max_length=80)


class ScanUpdateRequest(BaseModel):
    cage_location: Optional[str] = Field(default=None, min_length=1, max_length=120)
    notes: Optional[str] = Field(default=None, max_length=1000)
    handled: Optional[bool] = None


app = FastAPI(title=f"{APP_NAME} Backend API", version="1.3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://si-itik-web.vercel.app",
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")


@app.on_event("startup")
def on_startup() -> None:
    ai_manager.load_models()
    if ADMIN_EMAIL and ADMIN_PASSWORD:
        db = SessionLocal()
        try:
            existing_admin = db.query(User).filter(User.email == ADMIN_EMAIL).first()
            if not existing_admin:
                admin_user = User(
                    full_name="Admin / Penyuluh Si-Itik",
                    email=ADMIN_EMAIL,
                    password_hash=hash_password(ADMIN_PASSWORD),
                    role="admin",
                    is_verified=True,
                    farm_name="Pusat Pemantauan & Penyuluhan",
                )
                db.add(admin_user)
                db.commit()
        finally:
            db.close()


@app.get("/")
def health_check() -> Dict[str, Any]:
    return {
        "app": APP_NAME,
        "status": "running",
        "feses_model": ai_manager.feses_status,
        "guard_model": ai_manager.guard_status,
        "smtp_configured": bool(SMTP_USER and SMTP_PASSWORD),
    }


@app.get("/api/scan/symptoms")
def list_symptom_catalog() -> Dict[str, Any]:
    return {
        "symptoms": [
            {"key": k, "label": v["label"]}
            for k, v in SYMPTOM_CATALOG.items()
        ]
    }


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register_user(payload: RegisterRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    email_norm = payload.email.lower().strip()
    existing = db.query(User).filter(User.email == email_norm).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email sudah terdaftar.")

    user = User(
        full_name=payload.full_name.strip(),
        email=email_norm,
        password_hash=hash_password(payload.password),
        role="peternak",
        is_verified=False,
        farm_name=(payload.farm_name or "Peternakan Bebek & Keluarga").strip(),
    )
    db.add(user)

    otp_code = f"{random.randint(100000, 999999)}"
    otp_row = OtpCode(
        email=email_norm,
        code=otp_code,
        purpose="verify_email",
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        used=False,
    )
    db.add(otp_row)
    db.commit()
    db.refresh(user)

    delivery_mode = send_otp_email(email_norm, otp_code, "verify_email")
    resp: Dict[str, Any] = {
        "message": "Registrasi berhasil. Kode OTP 6 digit telah dikirim.",
        "email": email_norm,
        "delivery_mode": delivery_mode,
        "user": serialize_user(user),
    }
    if delivery_mode != "email_smtp":
        resp["demo_otp"] = otp_code
    return resp


@app.post("/api/auth/send-otp")
@app.post("/api/auth/resend-otp")
def send_otp(payload: OtpRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    email_norm = payload.email.lower().strip()
    purpose_norm = payload.purpose if payload.purpose in ("verify_email", "reset_password") else "verify_email"

    user = db.query(User).filter(User.email == email_norm).first()
    if not user:
        raise HTTPException(status_code=404, detail="Akun dengan email tersebut tidak ditemukan.")

    otp_code = f"{random.randint(100000, 999999)}"
    otp_row = OtpCode(
        email=email_norm,
        code=otp_code,
        purpose=purpose_norm,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        used=False,
    )
    db.add(otp_row)
    db.commit()

    delivery_mode = send_otp_email(email_norm, otp_code, purpose_norm)
    resp: Dict[str, Any] = {
        "message": "Kode OTP 6 digit baru telah dikirim.",
        "email": email_norm,
        "purpose": purpose_norm,
        "delivery_mode": delivery_mode,
    }
    if delivery_mode != "email_smtp":
        resp["demo_otp"] = otp_code
    return resp
@app.post("/api/auth/verify-otp")
def verify_otp(payload: VerifyOtpRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    email_norm = payload.email.lower().strip()
    purpose_norm = payload.purpose if payload.purpose in ("verify_email", "reset_password") else "verify_email"
    otp_value = (payload.code or payload.otp_code or "").strip()
    if len(otp_value) != 6:
        raise HTTPException(status_code=422, detail="Kode OTP harus 6 digit.")
    now = datetime.now(timezone.utc)

    otp_row = (
        db.query(OtpCode)
        .filter(
            OtpCode.email == email_norm,
            OtpCode.code == otp_value,
            OtpCode.purpose == purpose_norm,
            OtpCode.used == False,  # noqa: E712
        )
        .order_by(OtpCode.id.desc())
        .first()
    )
    if not otp_row:
        raise HTTPException(status_code=400, detail="Kode OTP tidak valid.")

    exp = otp_row.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if now > exp:
        raise HTTPException(status_code=400, detail="Kode OTP sudah kedaluwarsa. Minta kode baru.")

    user = db.query(User).filter(User.email == email_norm).first()
    if not user:
        raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan.")

    if purpose_norm == "verify_email":
        otp_row.used = True
        user.is_verified = True
        db.commit()
        db.refresh(user)
        token = create_access_token(user)
        return {
            "message": "Email berhasil diverifikasi.",
            "access_token": token,
            "token_type": "bearer",
            "user": serialize_user(user),
        }

    return {
        "message": "Kode OTP valid untuk reset password.",
        "email": email_norm,
        "verified": True,
    }

@app.post("/api/auth/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    email_norm = payload.email.lower().strip()
    now = datetime.now(timezone.utc)

    otp_row = (
        db.query(OtpCode)
        .filter(
            OtpCode.email == email_norm,
            OtpCode.code == payload.code.strip(),
            OtpCode.purpose == "reset_password",
            OtpCode.used == False,  # noqa: E712
        )
        .order_by(OtpCode.id.desc())
        .first()
    )
    if not otp_row:
        raise HTTPException(status_code=400, detail="Kode OTP reset password tidak valid.")

    exp = otp_row.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if now > exp:
        raise HTTPException(status_code=400, detail="Kode OTP reset password sudah kedaluwarsa.")

    user = db.query(User).filter(User.email == email_norm).first()
    if not user:
        raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan.")

    user.password_hash = hash_password(payload.new_password)
    user.is_verified = True
    otp_row.used = True
    db.commit()

    return {"message": "Password berhasil diperbarui. Silakan login kembali."}


@app.post("/api/auth/login")
def login_user(payload: LoginRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    email_norm = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email_norm).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email atau password salah.")

    token = create_access_token(user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": serialize_user(user),
    }


@app.get("/api/auth/me")
def get_me(current_user: User = Depends(get_current_user)) -> Dict[str, Any]:
    return {"user": serialize_user(current_user)}


@app.put("/api/auth/profile")
def update_user_profile_name(
    payload: ProfileNameUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    current_user.full_name = payload.full_name.strip()
    db.commit()
    db.refresh(current_user)
    return {"message": "Nama profil berhasil diperbarui.", "user": serialize_user(current_user)}


@app.put("/api/auth/account")
def update_user_account(
    payload: AccountUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    email_norm = payload.email.lower().strip()
    if email_norm != current_user.email:
        taken = db.query(User).filter(User.email == email_norm, User.id != current_user.id).first()
        if taken:
            raise HTTPException(status_code=400, detail="Email tersebut sudah digunakan akun lain.")
        current_user.email = email_norm
        current_user.is_verified = False

    if payload.new_password:
        if not payload.current_password or not verify_password(payload.current_password, current_user.password_hash):
            raise HTTPException(status_code=400, detail="Password saat ini tidak sesuai.")
        current_user.password_hash = hash_password(payload.new_password)

    db.commit()
    db.refresh(current_user)
    token = create_access_token(current_user)
    return {
        "message": "Pengaturan akun berhasil diperbarui.",
        "access_token": token,
        "user": serialize_user(current_user),
    }


@app.get("/api/farm/summary")
def get_farm_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    if current_user.role == "admin":
        scans = db.query(ScanRecord).all()
        all_users = db.query(User).filter(User.role == "peternak").all()
        total_pop = sum(u.total_population for u in all_users)
        total_quarantine = sum(u.quarantine_count for u in all_users)
    else:
        scans = db.query(ScanRecord).filter(ScanRecord.user_id == current_user.id).all()
        total_pop = current_user.total_population
        total_quarantine = current_user.quarantine_count

    class_counts = {k: 0 for k in CLASS_KEYS}
    unhandled_alerts = 0
    for s in scans:
        if s.label in class_counts:
            class_counts[s.label] += 1
        if s.label != "healthy" and not s.handled:
            unhandled_alerts += 1

    return {
        "user": serialize_user(current_user),
        "stats": {
            "total_population": total_pop,
            "quarantine_count": total_quarantine,
            "total_scans": len(scans),
            "unhandled_alerts": unhandled_alerts,
            "class_counts": class_counts,
        },
    }


@app.put("/api/farm/profile")
def update_farm_profile(
    payload: FarmProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    current_user.farm_name = payload.farm_name.strip()
    if payload.flock_type and payload.flock_type.strip():
        current_user.flock_type = payload.flock_type.strip()
    current_user.total_population = payload.total_population
    current_user.quarantine_count = payload.quarantine_count
    current_user.growth_phase = payload.growth_phase.strip()

    if payload.cage_blocks is not None:
        cleaned: List[str] = []
        for b in payload.cage_blocks:
            name = str(b or "").strip()
            if name and name not in cleaned:
                cleaned.append(name)
        if not cleaned:
            raise HTTPException(status_code=400, detail="Minimal harus ada 1 lokasi/blok kandang.")
        current_user.cage_blocks_json = json.dumps(cleaned)

    db.commit()
    db.refresh(current_user)
    return {"message": "Data peternakan & blok kandang tersimpan.", "user": serialize_user(current_user)}


@app.post("/api/farm/cage-blocks")
def add_cage_block(
    payload: CageBlockAddRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    blocks = parse_cage_blocks(current_user)
    new_block = payload.block_name.strip()
    if new_block not in blocks:
        blocks.append(new_block)
        current_user.cage_blocks_json = json.dumps(blocks)
        db.commit()
        db.refresh(current_user)
    return {"message": "Lokasi/blok kandang ditambahkan.", "cage_blocks": parse_cage_blocks(current_user)}


@app.post("/api/scan/predict", status_code=status.HTTP_201_CREATED)
async def predict_scan(
    scan_type: str = Form("feses"),
    flock_type: str = Form(""),
    symptoms: str = Form("[]"),
    image: Optional[UploadFile] = File(default=None),
    cage_location: str = Form("Kandang Blok A"),
    notes: str = Form(""),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    if current_user.role != "admin" and int(current_user.total_population or 0) <= 0:
        raise HTTPException(
            status_code=400,
            detail="Populasi ternak masih 0 ekor. Isi data populasi bebek/keluarganya terlebih dahulu sebelum melakukan pemeriksaan.",
        )

    mode = scan_type.strip().lower()
    if mode not in ("feses", "gejala", "gabungan"):
        mode = "feses"

    chosen_flock = (flock_type or "").strip() or (current_user.flock_type or "Bebek & Keluarga (Bebek, Entok, Hibrida)")

    try:
        parsed_symptoms = json.loads(symptoms or "[]")
        if not isinstance(parsed_symptoms, list):
            parsed_symptoms = []
    except Exception:
        parsed_symptoms = []
    valid_symptoms = [str(s) for s in parsed_symptoms if str(s) in SYMPTOM_CATALOG]

    has_image = image is not None and bool(image.filename)

    if mode in ("feses", "gabungan") and not has_image:
        raise HTTPException(
            status_code=400,
            detail="Mode ini memerlukan foto sampel feses. Unggah foto atau pilih mode Pemeriksaan Gejala Klinis.",
        )

    if mode in ("gejala", "gabungan") and len(valid_symptoms) == 0:
        raise HTTPException(
            status_code=400,
            detail="Pilih minimal satu gejala klinis atau kondisi kandang.",
        )

    saved_name = ""
    img_probs: Optional[Dict[str, float]] = None

    if has_image and image is not None:
        if image.content_type and not image.content_type.startswith("image/"):
            raise HTTPException(status_code=400, detail="Tipe file harus berupa gambar (image/*).")
        content = await image.read()
        if not content:
            raise HTTPException(status_code=400, detail="File gambar kosong.")
        if len(content) > 10 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Ukuran gambar melebihi batas 10 MB.")

        img_probs = ai_manager.predict_feses_image(content)

        ext = Path(image.filename or "scan.jpg").suffix.lower()
        if ext not in (".jpg", ".jpeg", ".png", ".webp"):
            ext = ".jpg"
        saved_name = f"{uuid.uuid4().hex}{ext}"
        (UPLOADS_DIR / saved_name).write_bytes(content)

    if mode == "feses" and img_probs is not None:
        final_probs = img_probs
    elif mode == "gejala":
        final_probs = evaluate_symptoms(valid_symptoms)
    else:
        sym_probs = evaluate_symptoms(valid_symptoms)
        assert img_probs is not None
        final_probs = {
            k: round((img_probs[k] * 0.65) + (sym_probs[k] * 0.35), 2)
            for k in CLASS_KEYS
        }

    best_key = max(CLASS_KEYS, key=lambda k: final_probs[k])
    best_conf = round(float(final_probs[best_key]), 2)
    info = CLASS_INFO[best_key]

    loc_clean = cage_location.strip() or "Kandang Blok A"
    blocks = parse_cage_blocks(current_user)
    if loc_clean not in blocks:
        blocks.append(loc_clean)
        current_user.cage_blocks_json = json.dumps(blocks)

    record = ScanRecord(
        user_id=current_user.id,
        scan_type=mode,
        flock_type=chosen_flock,
        symptoms_json=json.dumps(valid_symptoms),
        label=best_key,
        label_name=info["label_name"],
        risk_level=info["risk_level"],
        confidence=best_conf,
        probabilities_json=json.dumps(final_probs),
        description=info["description"],
        recommendation=info["recommendation"],
        cage_location=loc_clean,
        notes=notes.strip(),
        image_filename=saved_name,
        handled=(best_key == "healthy"),
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return {
        "message": "Analisis pemeriksaan selesai dan tersimpan ke riwayat.",
        "scan": serialize_scan(record, current_user),
    }


@app.get("/api/scans")
def list_scans(
    label: Optional[str] = Query(default=None),
    handled: Optional[bool] = Query(default=None),
    q: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    query = db.query(ScanRecord)
    if current_user.role != "admin":
        query = query.filter(ScanRecord.user_id == current_user.id)

    if label and label in CLASS_KEYS:
        query = query.filter(ScanRecord.label == label)
    if handled is not None:
        query = query.filter(ScanRecord.handled == handled)

    records = query.order_by(ScanRecord.created_at.desc()).all()
    users_map = {u.id: u for u in db.query(User).all()}

    items = []
    search_term = (q or "").strip().lower()
    for r in records:
        owner = users_map.get(r.user_id)
        if search_term:
            haystack = (
                f"{r.cage_location} {r.label_name} {r.notes} {r.scan_type} "
                f"{r.flock_type or ''} {owner.farm_name if owner else ''}"
            ).lower()
            if search_term not in haystack:
                continue
        items.append(serialize_scan(r, owner))

    return {"total": len(items), "scans": items}


@app.patch("/api/scans/{scan_id}")
def update_scan(
    scan_id: int,
    payload: ScanUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    record = db.query(ScanRecord).filter(ScanRecord.id == scan_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Data riwayat scan tidak ditemukan.")
    if current_user.role != "admin" and record.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Tidak memiliki akses mengubah data ini.")

    if payload.cage_location is not None:
        loc_clean = payload.cage_location.strip()
        if loc_clean:
            record.cage_location = loc_clean
            blocks = parse_cage_blocks(current_user)
            if loc_clean not in blocks:
                blocks.append(loc_clean)
                current_user.cage_blocks_json = json.dumps(blocks)

    if payload.notes is not None:
        record.notes = payload.notes.strip()

    if payload.handled is not None:
        record.handled = payload.handled

    db.commit()
    db.refresh(record)
    owner = db.query(User).filter(User.id == record.user_id).first()
    return {"message": "Data riwayat diperbarui.", "scan": serialize_scan(record, owner)}


@app.delete("/api/scans/{scan_id}")
def delete_scan(
    scan_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    record = db.query(ScanRecord).filter(ScanRecord.id == scan_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Data riwayat scan tidak ditemukan.")
    if current_user.role != "admin" and record.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Tidak memiliki akses menghapus data ini.")

    if record.image_filename:
        img_path = UPLOADS_DIR / record.image_filename
        if img_path.exists():
            try:
                img_path.unlink()
            except Exception:
                pass

    db.delete(record)
    db.commit()
    return {"message": "Data riwayat berhasil dihapus."}


@app.get("/api/reports/export")
def export_report(
    format: str = Query(default="csv"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(ScanRecord)
    if current_user.role != "admin":
        query = query.filter(ScanRecord.user_id == current_user.id)
    records = query.order_by(ScanRecord.created_at.desc()).all()
    users_map = {u.id: u for u in db.query(User).all()}

    if format.lower() == "json":
        return {
            "app": APP_NAME,
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "exported_by": current_user.email,
            "total_records": len(records),
            "records": [serialize_scan(r, users_map.get(r.user_id)) for r in records],
        }

    def safe_csv_cell(value: Any) -> Any:
        if not isinstance(value, str):
            return value
        if value.lstrip("\ufeff").lstrip().startswith(("=", "+", "-", "@")):
            return f"'{value}"
        return value

    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(
        [
            "id",
            "tanggal_utc",
            "metode_periksa",
            "jenis_ternak",
            "peternakan",
            "lokasi_kandang",
            "kode_kelas",
            "diagnosis",
            "risiko",
            "keyakinan_persen",
            "status_penanganan",
            "catatan",
        ]
    )
    for r in records:
        owner = users_map.get(r.user_id)
        flock = r.flock_type or (owner.flock_type if owner else "")
        farm = owner.farm_name if owner else ""
        loc = r.cage_location or ""
        diag = r.label_name or ""
        notes = (r.notes or "").replace("\r", " ").replace("\n", " ")
        status_str = "Sudah Ditangani" if r.handled else "Belum Ditangani"
        writer.writerow(
            safe_csv_cell(value)
            for value in (
                r.id,
                r.created_at.isoformat(),
                r.scan_type,
                flock,
                farm,
                loc,
                r.label,
                diag,
                r.risk_level,
                r.confidence,
                status_str,
                notes,
            )
        )

    csv_content = output.getvalue().removesuffix("\n")
    return PlainTextResponse(
        content=csv_content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="a2g-si-itik-rekap-riwayat.csv"'},
    )
