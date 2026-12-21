from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from pydantic_settings import BaseSettings, SettingsConfigDict


APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent
ROOT_DIR = BACKEND_DIR.parent
BUNDLED_DATA_DIR = APP_DIR / "data" / "twiggy_genie_v1"
ROOT_DATA_DIR = ROOT_DIR / "data" / "twiggy_genie_v1"
DEFAULT_DATA_DIR = BUNDLED_DATA_DIR if BUNDLED_DATA_DIR.exists() else ROOT_DATA_DIR
DEFAULT_SQLITE_PATH = BACKEND_DIR / "twiggy.db"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=[str(ROOT_DIR / ".env"), str(BACKEND_DIR / ".env")],
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = ""
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    simulator_stage_seconds: float = 12.0
    preview_ttl_seconds: int = 300
    high_value_threshold_inr: int = 2000
    avg_delivery_speed_kmph: float = 25.0
    pickup_buffer_minutes: int = 3
    eval_token_rate_limit_per_min: int = 120
    data_dir: str = str(DEFAULT_DATA_DIR)

    @property
    def async_database_url(self) -> str:
        url = (self.database_url or "").strip()
        if not url:
            return f"sqlite+aiosqlite:///{DEFAULT_SQLITE_PATH}"
        if url.startswith("postgres://"):
            url = "postgresql+asyncpg://" + url[len("postgres://"):]
        elif url.startswith("postgresql://") and "+asyncpg" not in url:
            url = "postgresql+asyncpg://" + url[len("postgresql://"):]

        # Strip libpq-specific query params unsupported by asyncpg (SSL is configured via connect_args)
        if url.startswith("postgresql+asyncpg://"):
            parsed = urlparse(url)
            strip_keys = {"sslmode", "ssl", "channel_binding", "pgbouncer"}
            qs = [(k, v) for k, v in parse_qsl(parsed.query) if k.lower() not in strip_keys]
            url = urlunparse(parsed._replace(query=urlencode(qs)))
        return url

    @property
    def database_requires_ssl(self) -> bool:
        raw = (self.database_url or "").lower()
        if not raw or raw.startswith("sqlite"):
            return False
        if "sslmode=disable" in raw or "localhost" in raw or "127.0.0.1" in raw or "@postgres:" in raw or "@db:" in raw:
            return False
        return (
            "sslmode=require" in raw
            or "ssl=require" in raw
            or "neon.tech" in raw
            or "supabase.co" in raw
            or "supabase.com" in raw
            or "render.com" in raw
        )

    @property
    def cors_origin_list(self) -> list[str]:
        raw = self.cors_origins.strip()
        if raw == "*":
            return ["*"]
        return [o.strip() for o in raw.split(",") if o.strip()]


settings = Settings()

# Realistic central coordinates & default addresses for the 6 dataset cities
CITY_DEFAULTS: dict[str, dict[str, object]] = {
    "Bengaluru": {
        "lat": 12.9716,
        "lng": 77.5946,
        "address": "12th Main, Indiranagar, Bengaluru 560038",
    },
    "Mumbai": {
        "lat": 19.0607,
        "lng": 72.8362,
        "address": "16th Road, Bandra West, Mumbai 400050",
    },
    "Delhi": {
        "lat": 28.6139,
        "lng": 77.2090,
        "address": "Block B, Connaught Place, New Delhi 110001",
    },
    "Hyderabad": {
        "lat": 17.3850,
        "lng": 78.4867,
        "address": "Road No. 12, Banjara Hills, Hyderabad 500034",
    },
    "Chennai": {
        "lat": 13.0604,
        "lng": 80.2496,
        "address": "Khader Nawaz Khan Rd, Nungambakkam, Chennai 600006",
    },
    "Pune": {
        "lat": 18.5204,
        "lng": 73.8567,
        "address": "Lane 6, Koregaon Park, Pune 411001",
    },
}


def get_city_defaults(city: str | None) -> tuple[str, float, float, str]:
    if city:
        for key, val in CITY_DEFAULTS.items():
            if key.lower() == city.strip().lower():
                return key, float(val["lat"]), float(val["lng"]), str(val["address"])
    default = CITY_DEFAULTS["Bengaluru"]
    return "Bengaluru", float(default["lat"]), float(default["lng"]), str(default["address"])
