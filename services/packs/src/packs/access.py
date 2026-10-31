"""Who is calling, whether they may, and how much.

Two ways in, resolved by one dependency:
- A signed in user (the web app) sends `Authorization: Bearer <Supabase access token>`. The signature is
  checked against Supabase's public keys, then the email must be on the invite list.
- The iPhone app, until it has accounts, sends the shared `X-API-Key`.

An allowed request then goes through the daily quota, which Supabase checks and counts in one step
(`consume_quota`). Without SUPABASE_URL there is no sign in and no quota: only the API key, as before.
"""

import contextlib
import secrets
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated, Protocol

import httpx
import jwt
from fastapi import Depends, Header, HTTPException

from .config import Settings, get_settings


@dataclass(frozen=True)
class Caller:
    id: str  # what the quota counts: 'user:<uuid>', 'app:ios', or 'local'
    daily_limit: int | None  # None: not counted (local development without Supabase)


@dataclass(frozen=True)
class QuotaResult:
    allowed: bool
    reason: str | None  # 'caller' or 'system' when refused
    used: int
    resets_at: datetime


class AccessStore(Protocol):
    async def is_invited(self, email: str) -> bool: ...

    async def consume_quota(self, caller_id: str, caller_limit: int, system_limit: int) -> QuotaResult: ...

    async def refund_quota(self, caller_id: str) -> None: ...


class SupabaseAccessStore:
    """The invite list and the usage counts, through Supabase's REST API with the secret key."""

    def __init__(self, supabase_url: str, secret_key: str, client: httpx.AsyncClient | None = None):
        self._client = client or httpx.AsyncClient(timeout=10)
        self._rest = f"{supabase_url.rstrip('/')}/rest/v1"
        self._headers = {"apikey": secret_key}

    async def is_invited(self, email: str) -> bool:
        response = await self._client.get(
            f"{self._rest}/invites",
            params={"select": "email", "email": f"eq.{email}"},
            headers=self._headers,
        )
        return len(response.raise_for_status().json()) > 0

    async def consume_quota(self, caller_id: str, caller_limit: int, system_limit: int) -> QuotaResult:
        response = await self._client.post(
            f"{self._rest}/rpc/consume_quota",
            json={"caller_id": caller_id, "caller_limit": caller_limit, "system_limit": system_limit},
            headers=self._headers,
        )
        row = response.raise_for_status().json()[0]
        return QuotaResult(
            allowed=row["allowed"],
            reason=row["reason"],
            used=row["used"],
            resets_at=datetime.fromisoformat(row["resets_at"]),
        )

    async def refund_quota(self, caller_id: str) -> None:
        response = await self._client.post(
            f"{self._rest}/rpc/refund_quota", json={"caller_id": caller_id}, headers=self._headers
        )
        response.raise_for_status()


class InvalidToken(Exception):
    pass


class KeysUnavailable(Exception):
    """The public keys could not be fetched or read: a problem on our side, not the caller's."""


class TokenVerifier:
    """Checks Supabase access tokens against the project's public keys (JWKS), fetched once and cached.

    An unknown key id fetches the keys again (Supabase rotated them), at most once a minute.
    """

    refetch_seconds = 60
    # Tolerates small clock differences between Supabase and this server (iat a second in the future).
    leeway_seconds = 30

    def __init__(self, supabase_url: str, client: httpx.AsyncClient | None = None):
        self.issuer = f"{supabase_url.rstrip('/')}/auth/v1"
        self._client = client or httpx.AsyncClient(timeout=10)
        self._keys: dict[str, jwt.PyJWK] = {}
        self._fetched_at: float | None = None

    async def verify(self, token: str) -> dict:
        """Returns the token's claims, or raises InvalidToken (or KeysUnavailable)."""
        try:
            key = await self._key(jwt.get_unverified_header(token).get("kid"))
            # Only the key's own algorithm, so a token cannot choose a weaker one.
            return jwt.decode(
                token,
                key,
                algorithms=[key.algorithm_name],
                audience="authenticated",
                issuer=self.issuer,
                leeway=self.leeway_seconds,
                options={"require": ["exp", "sub"]},
            )
        except jwt.PyJWTError as error:
            raise InvalidToken(str(error)) from error

    async def _key(self, kid: str | None) -> jwt.PyJWK:
        stale = self._fetched_at is None or time.monotonic() - self._fetched_at > self.refetch_seconds
        if kid not in self._keys and stale:
            self._keys = await self._fetch_keys()
            self._fetched_at = time.monotonic()
        if kid not in self._keys:
            raise jwt.InvalidTokenError("Token signed with an unknown key")
        return self._keys[kid]

    async def _fetch_keys(self) -> dict[str, jwt.PyJWK]:
        try:
            response = await self._client.get(f"{self.issuer}/.well-known/jwks.json")
            entries = response.raise_for_status().json()["keys"]
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
            raise KeysUnavailable(f"{type(error).__name__}: {error}") from error
        keys: dict[str, jwt.PyJWK] = {}
        for entry in entries:
            # A key we cannot use (no id, a type this library does not know) must not block the others.
            try:
                keys[entry["kid"]] = jwt.PyJWK(entry)
            except (KeyError, TypeError, jwt.PyJWTError):
                continue
        return keys


_store: SupabaseAccessStore | None = None
_verifier: TokenVerifier | None = None


def get_access_store(settings: Annotated[Settings, Depends(get_settings)]) -> AccessStore | None:
    global _store
    if not settings.supabase_url:
        return None
    if not settings.supabase_secret_key:
        raise HTTPException(503, "SUPABASE_SECRET_KEY is not set")
    if _store is None:
        _store = SupabaseAccessStore(settings.supabase_url, settings.supabase_secret_key)
    return _store


def get_token_verifier(settings: Annotated[Settings, Depends(get_settings)]) -> TokenVerifier | None:
    global _verifier
    if not settings.supabase_url:
        return None
    if _verifier is None:
        _verifier = TokenVerifier(settings.supabase_url)
    return _verifier


async def get_caller(
    settings: Annotated[Settings, Depends(get_settings)],
    verifier: Annotated[TokenVerifier | None, Depends(get_token_verifier)],
    store: Annotated[AccessStore | None, Depends(get_access_store)],
    authorization: Annotated[str | None, Header()] = None,
    x_api_key: Annotated[str | None, Header()] = None,
) -> Caller:
    """401 when nobody is signed in, 403 when the account is not invited. Cheapest check first."""
    if authorization:
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token or verifier is None or store is None:
            raise HTTPException(401, "Sign in is required", headers={"WWW-Authenticate": "Bearer"})
        try:
            claims = await verifier.verify(token)
            # app_metadata is set by Supabase, never by the user, so the sign in method can be trusted;
            # the email is checked only for methods that prove the person owns it (Google in production).
            provider = (claims.get("app_metadata") or {}).get("provider")
            if provider not in settings.sign_in_providers:
                raise HTTPException(403, f"Sign in with {settings.sign_in_providers[0].capitalize()}")
            email = (claims.get("email") or "").lower()
            invited = bool(email) and await store.is_invited(email)
        except InvalidToken as error:
            raise HTTPException(401, "Sign in again", headers={"WWW-Authenticate": "Bearer"}) from error
        except (httpx.HTTPError, KeysUnavailable) as error:
            raise HTTPException(503, f"Sign in service unavailable: {type(error).__name__}") from error
        if not invited:
            raise HTTPException(403, "This account is not invited")
        return Caller(f"user:{claims['sub']}", settings.user_daily_limit)

    if settings.packs_api_key and secrets.compare_digest(x_api_key or "", settings.packs_api_key):
        return Caller("app:ios", settings.app_daily_limit)
    if not settings.packs_api_key and verifier is None:
        return Caller("local", None)
    raise HTTPException(401, "Sign in or a valid X-API-Key is required")


async def charge_quota(caller: Caller, store: AccessStore | None, system_limit: int) -> None:
    """Counts one request, or answers 429 with Retry-After when a daily limit is reached."""
    if caller.daily_limit is None or store is None:
        return
    try:
        result = await store.consume_quota(caller.id, caller.daily_limit, system_limit)
    except httpx.HTTPError as error:
        raise HTTPException(503, f"Usage store unavailable: {type(error).__name__}") from error
    if not result.allowed:
        whose = "Your" if result.reason == "caller" else "The service's"
        retry_after = max(1, int((result.resets_at - datetime.now(UTC)).total_seconds()))
        raise HTTPException(
            429,
            f"{whose} daily limit is reached. It renews at {result.resets_at.isoformat()}.",
            headers={"Retry-After": str(retry_after)},
        )


async def refund_quota(caller: Caller, store: AccessStore | None) -> None:
    """Gives the request back when the service could not answer it. Best effort: the original error matters
    more than a lost refund."""
    if caller.daily_limit is None or store is None:
        return
    with contextlib.suppress(httpx.HTTPError):
        await store.refund_quota(caller.id)
