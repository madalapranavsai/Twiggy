from __future__ import annotations

import ipaddress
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

_LOCAL_DB_HOSTS = {"localhost", "127.0.0.1", "::1", "postgres", "db"}
_SSL_ENABLED_MODES = {"require", "verify-ca", "verify-full"}
_SSL_TRUTHY = {"require", "true", "1"}
_MANAGED_PG_SUFFIXES = (".neon.tech", ".supabase.co", ".supabase.com", ".render.com")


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
    eval_chat_rate_limit_per_min: int = 20
    seed_demo_user: bool | None = None
    demo_user_password: str = ""
    enable_demo_endpoints: bool | None = None
    trusted_proxies: str = "127.0.0.1/32,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"
    mcp_allowed_hosts: str = ""
    data_dir: str = str(DEFAULT_DATA_DIR)

    @property
    def is_production_db(self) -> bool:
        raw = (self.database_url or "").strip().lower()
        return bool(raw) and not raw.startswith("sqlite")

    @property
    def should_seed_demo_user(self) -> bool:
        if self.seed_demo_user is not None:
            return self.seed_demo_user
        return not self.is_production_db

    @property
    def demo_endpoints_enabled(self) -> bool:
        if self.enable_demo_endpoints is not None:
            return self.enable_demo_endpoints
        return not self.is_production_db

    @property
    def trusted_proxy_networks(self) -> list[ipaddress.IPv4Network | ipaddress.IPv6Network]:
        nets: list[ipaddress.IPv4Network | ipaddress.IPv6Network] = []
        for entry in (self.trusted_proxies or "").split(","):
            item = entry.strip()
            if not item:
                continue
            try:
                nets.append(ipaddress.ip_network(item, strict=False))
            except ValueError:
                continue
        return nets

    @property
    def mcp_allowed_host_list(self) -> list[str]:
        return [h.strip() for h in (self.mcp_allowed_hosts or "").split(",") if h.strip()]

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
        raw = (self.database_url or "").strip()
        if not raw or raw.lower().startswith("sqlite"):
            return False
        parsed = urlparse(raw)
        host = (parsed.hostname or "").lower()
        params = {k.lower(): v.strip().lower() for k, v in parse_qsl(parsed.query)}
        sslmode = params.get("sslmode", "")
        ssl_param = params.get("ssl", "")
        if sslmode == "disable" or ssl_param in {"false", "0", "disable"}:
            return False
        if sslmode in _SSL_ENABLED_MODES or ssl_param in _SSL_TRUTHY:
            return True
        if not host or host in _LOCAL_DB_HOSTS:
            return False
        if any(host.endswith(suffix) for suffix in _MANAGED_PG_SUFFIXES):
            return True
        # Default to TLS for non-local Postgres hosts unless explicitly disabled
        return True

    @property
    def database_ssl_verify(self) -> bool:
        """
        Follow PostgreSQL libpq semantics: verify-full/verify-ca strictly verify
        CA + hostname; explicit sslmode=require (and Supabase Supavisor poolers
        which present Supabase's internal CA) encrypt TLS without rejecting
        Supabase's pooler CA chain.
        """
        raw = (self.database_url or "").strip()
        if not raw:
            return True
        parsed = urlparse(raw)
        host = (parsed.hostname or "").lower()
        params = {k.lower(): v.strip().lower() for k, v in parse_qsl(parsed.query)}
        sslmode = params.get("sslmode", "")
        if sslmode in {"verify-full", "verify-ca"}:
            return True
        if sslmode == "require" or host.endswith(".pooler.supabase.com"):
            return False
        return True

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
