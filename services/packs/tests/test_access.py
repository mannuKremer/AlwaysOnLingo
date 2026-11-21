"""Sign in, the invite list and the daily quota, without network: a local signing key stands in for
Supabase's, a mock transport serves its public keys, and a fake store keeps the invites and counts."""

import json
import time
from datetime import UTC, datetime, timedelta

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from test_suggest import CATALOG, FailingSuggester, FakeSuggester, word

from packs.access import QuotaResult, SupabaseAccessStore, TokenVerifier, get_access_store, get_token_verifier
from packs.config import Settings, get_settings
from packs.deps import get_catalog, get_suggester
from packs.main import app

SUPABASE_URL = "https://project.supabase.test"
ISSUER = f"{SUPABASE_URL}/auth/v1"
REQUEST = {"text": "new job in Berlin", "target": "ru", "helper": "he"}

SIGNING_KEY = ec.generate_private_key(ec.SECP256R1())
OTHER_KEY = ec.generate_private_key(ec.SECP256R1())


def public_jwk(private_key: ec.EllipticCurvePrivateKey, kid: str) -> dict:
    return json.loads(jwt.algorithms.ECAlgorithm.to_jwk(private_key.public_key())) | {
        "kid": kid,
        "alg": "ES256",
    }


def token(key: ec.EllipticCurvePrivateKey = SIGNING_KEY, kid: str = "key-1", **claims) -> str:
    """A Supabase style access token; a claim set to None is left out."""
    defaults = {
        "sub": "user-1",
        "email": "mannu@example.com",
        "aud": "authenticated",
        "iss": ISSUER,
        "exp": int(time.time()) + 3600,
        "app_metadata": {"provider": "google", "providers": ["google"]},
    }
    payload = {k: v for k, v in (defaults | claims).items() if v is not None}
    return jwt.encode(payload, key, algorithm="ES256", headers={"kid": kid})


def bearer(value: str) -> dict:
    return {"Authorization": f"Bearer {value}"}


class FakeStore:
    def __init__(self, invited: set[str], used: int = 0):
        self.invited = invited
        self.used = used
        self.charged: list[tuple[str, int, int]] = []
        self.refunded: list[str] = []

    async def is_invited(self, email: str) -> bool:
        return email in self.invited

    async def consume_quota(self, caller_id: str, caller_limit: int, system_limit: int) -> QuotaResult:
        self.charged.append((caller_id, caller_limit, system_limit))
        tomorrow = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
        if self.used >= caller_limit:
            return QuotaResult(allowed=False, reason="caller", used=self.used, resets_at=tomorrow)
        self.used += 1
        return QuotaResult(allowed=True, reason=None, used=self.used, resets_at=tomorrow)

    async def refund_quota(self, caller_id: str) -> None:
        self.refunded.append(caller_id)
        self.used -= 1


class JwksServer:
    """Serves the public keys the way Supabase does, and counts how often it is asked."""

    def __init__(self, keys: list[dict]):
        self.keys = keys
        self.requests = 0

    def __call__(self, request: httpx.Request) -> httpx.Response:
        assert request.url == f"{ISSUER}/.well-known/jwks.json"
        self.requests += 1
        return httpx.Response(200, json={"keys": self.keys})


@pytest.fixture
def setup():
    """Makes a client with Supabase configured; returns it with the fakes so tests can look inside."""

    def make(store: FakeStore | None = None, jwks: JwksServer | None = None, **settings):
        store = store or FakeStore(invited={"mannu@example.com"})
        jwks = jwks or JwksServer([public_jwk(SIGNING_KEY, "key-1")])
        fake = FakeSuggester([word("офис", "משרד", "office")])
        verifier = TokenVerifier(SUPABASE_URL, client=httpx.AsyncClient(transport=httpx.MockTransport(jwks)))
        values = {"supabase_url": SUPABASE_URL, "supabase_secret_key": "secret", "packs_api_key": "app-key"}
        app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None, **(values | settings))
        app.dependency_overrides[get_catalog] = lambda: CATALOG
        app.dependency_overrides[get_suggester] = lambda: fake
        app.dependency_overrides[get_access_store] = lambda: store
        app.dependency_overrides[get_token_verifier] = lambda: verifier
        return TestClient(app), store, fake

    yield make
    app.dependency_overrides.clear()


def test_an_invited_user_is_counted_against_the_user_limit(setup):
    client, store, _ = setup()
    response = client.post("/suggest", json=REQUEST, headers=bearer(token()))
    assert response.status_code == 200
    assert store.charged == [("user:user-1", 50, 500)]


def test_the_invite_check_ignores_case(setup):
    client, _, _ = setup()
    response = client.post("/suggest", json=REQUEST, headers=bearer(token(email="Mannu@Example.com")))
    assert response.status_code == 200


def test_a_user_who_is_not_invited_gets_403(setup):
    client, store, fake = setup()
    response = client.post("/suggest", json=REQUEST, headers=bearer(token(email="stranger@example.com")))
    assert response.status_code == 403
    assert store.charged == [] and fake.prompts == []


@pytest.mark.parametrize(
    "bad_token",
    [
        token(exp=int(time.time()) - 60),
        token(aud="anon"),
        token(iss="https://other.supabase.test/auth/v1"),
        token(sub=None),
        token(key=OTHER_KEY),
        token(key=OTHER_KEY, kid="key-2"),
        "not-a-token",
    ],
    ids=["expired", "wrong audience", "other project", "no subject", "forged", "unknown key", "garbage"],
)
def test_a_bad_token_gets_401(setup, bad_token):
    client, store, fake = setup()
    response = client.post("/suggest", json=REQUEST, headers=bearer(bad_token))
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"
    assert store.charged == [] and fake.prompts == []


def test_a_small_clock_difference_is_tolerated(setup):
    client, _, _ = setup()
    issued_in_the_future = token(iat=int(time.time()) + 10)
    assert client.post("/suggest", json=REQUEST, headers=bearer(issued_in_the_future)).status_code == 200


@pytest.mark.parametrize(
    "app_metadata",
    [{"provider": "email"}, {"provider": "phone"}, None],
    ids=["password", "phone", "no provider"],
)
def test_only_trusted_sign_in_methods_count_for_the_invite_list(setup, app_metadata):
    # Someone signs up with a password as an invited email they do not own.
    client, store, _ = setup()
    response = client.post("/suggest", json=REQUEST, headers=bearer(token(app_metadata=app_metadata)))
    assert response.status_code == 403
    assert response.json()["detail"] == "Sign in with Google"
    assert store.charged == []


def test_password_sign_in_can_be_allowed_for_local_development(setup):
    client, _, _ = setup(sign_in_providers=["google", "email"])
    password_user = token(app_metadata={"provider": "email"})
    assert client.post("/suggest", json=REQUEST, headers=bearer(password_user)).status_code == 200


def test_only_a_bearer_token_is_accepted(setup):
    client, _, _ = setup()
    assert client.post("/suggest", json=REQUEST, headers={"Authorization": "Basic abc"}).status_code == 401


def test_the_app_key_is_counted_against_the_app_limit(setup):
    client, store, _ = setup()
    response = client.post("/suggest", json=REQUEST, headers={"X-API-Key": "app-key"})
    assert response.status_code == 200
    assert store.charged == [("app:ios", 100, 500)]


def test_nobody_gets_in_without_a_token_or_the_key(setup):
    client, _, _ = setup()
    assert client.post("/suggest", json=REQUEST).status_code == 401
    assert client.post("/suggest", json=REQUEST, headers={"X-API-Key": "wrong"}).status_code == 401


def test_an_empty_app_key_does_not_open_the_service_when_supabase_is_set(setup):
    client, _, _ = setup(packs_api_key="")
    assert client.post("/suggest", json=REQUEST).status_code == 401
    assert client.post("/suggest", json=REQUEST, headers={"X-API-Key": ""}).status_code == 401


def test_over_the_limit_is_429_with_retry_after_and_no_model_call(setup):
    client, _, fake = setup(store=FakeStore(invited={"mannu@example.com"}, used=50))
    response = client.post("/suggest", json=REQUEST, headers=bearer(token()))
    assert response.status_code == 429
    assert "Your daily limit" in response.json()["detail"]
    assert 0 < int(response.headers["Retry-After"]) <= 24 * 3600
    assert fake.prompts == []


def test_an_invalid_request_is_not_counted(setup):
    client, store, _ = setup()
    response = client.post("/suggest", json=REQUEST | {"target": "xx"}, headers=bearer(token()))
    assert response.status_code == 422
    assert store.charged == []


def test_keys_are_fetched_once_and_again_after_a_rotation(setup, monkeypatch):
    jwks = JwksServer([public_jwk(SIGNING_KEY, "key-1")])
    client, _, _ = setup(jwks=jwks)
    for _ in range(3):
        assert client.post("/suggest", json=REQUEST, headers=bearer(token())).status_code == 200
    assert jwks.requests == 1

    # Supabase rotates to a new key; once the cached keys are a minute old they are fetched again.
    jwks.keys = [public_jwk(OTHER_KEY, "key-2")]
    rotated = bearer(token(key=OTHER_KEY, kid="key-2"))
    assert client.post("/suggest", json=REQUEST, headers=rotated).status_code == 401
    monkeypatch.setattr(TokenVerifier, "refetch_seconds", -1)
    assert client.post("/suggest", json=REQUEST, headers=rotated).status_code == 200
    assert jwks.requests == 2


def test_an_unusable_key_does_not_block_the_others(setup):
    odd_keys = [
        {"kty": "oct", "kid": "symmetric", "k": "c2VjcmV0"},
        {"kty": "EC", "crv": "P-256"},  # no kid
        {"kty": "unknown", "kid": "future"},
        public_jwk(SIGNING_KEY, "key-1"),
    ]
    client, _, _ = setup(jwks=JwksServer(odd_keys))
    assert client.post("/suggest", json=REQUEST, headers=bearer(token())).status_code == 200


@pytest.mark.parametrize(
    "answer",
    [httpx.Response(200, text="<html>"), httpx.Response(200, json={"no": "keys"}), httpx.Response(500)],
    ids=["not json", "no keys", "server error"],
)
def test_a_broken_key_set_is_503_not_401(setup, answer):
    client, _, _ = setup()
    app.dependency_overrides[get_token_verifier] = lambda: TokenVerifier(
        SUPABASE_URL, client=httpx.AsyncClient(transport=httpx.MockTransport(lambda _: answer))
    )
    assert client.post("/suggest", json=REQUEST, headers=bearer(token())).status_code == 503


def test_a_model_failure_gives_the_request_back(setup):
    client, store, _ = setup()
    app.dependency_overrides[get_suggester] = lambda: FailingSuggester()
    response = client.post("/suggest", json=REQUEST, headers=bearer(token()))
    assert response.status_code == 503
    assert store.charged == [("user:user-1", 50, 500)]
    assert store.refunded == ["user:user-1"]
    assert store.used == 0


def test_supabase_down_is_503(setup):
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down")

    client, _, _ = setup()
    app.dependency_overrides[get_token_verifier] = lambda: TokenVerifier(
        SUPABASE_URL, client=httpx.AsyncClient(transport=httpx.MockTransport(down))
    )
    assert client.post("/suggest", json=REQUEST, headers=bearer(token())).status_code == 503


def test_without_supabase_and_without_a_key_nothing_is_checked(setup):
    client, store, _ = setup(supabase_url="", packs_api_key="")
    app.dependency_overrides.pop(get_access_store)
    app.dependency_overrides.pop(get_token_verifier)
    assert client.post("/suggest", json=REQUEST).status_code == 200
    assert store.charged == []


@pytest.mark.anyio
async def test_the_store_talks_to_postgrest():
    seen: list[httpx.Request] = []

    def postgrest(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.url.path == "/rest/v1/invites":
            return httpx.Response(200, json=[{"email": "mannu@example.com"}])
        if request.url.path == "/rest/v1/rpc/refund_quota":
            return httpx.Response(204)
        row = {"allowed": False, "reason": "system", "used": 3, "resets_at": "2026-11-01T00:00:00+00:00"}
        return httpx.Response(200, json=[row])

    store = SupabaseAccessStore(
        SUPABASE_URL + "/", "sb_secret_x", client=httpx.AsyncClient(transport=httpx.MockTransport(postgrest))
    )
    assert await store.is_invited("mannu@example.com")
    result = await store.consume_quota("user:1", 50, 500)
    await store.refund_quota("user:1")

    assert result == QuotaResult(False, "system", 3, datetime(2026, 11, 1, tzinfo=UTC))
    invites, rpc, refund = seen
    assert invites.url.params["email"] == "eq.mannu@example.com"
    assert rpc.url.path == "/rest/v1/rpc/consume_quota"
    assert json.loads(rpc.content) == {"caller_id": "user:1", "caller_limit": 50, "system_limit": 500}
    assert json.loads(refund.content) == {"caller_id": "user:1"}
    assert all(r.headers["apikey"] == "sb_secret_x" for r in seen)


def test_me_names_an_invited_user_without_counting(setup):
    client, store, _ = setup()
    response = client.get("/me", headers=bearer(token()))
    assert response.status_code == 200
    assert response.json() == {"caller": "user:user-1", "daily_limit": 50}
    assert store.charged == []


def test_me_refuses_like_suggest(setup):
    client, _, _ = setup()
    assert client.get("/me").status_code == 401
    assert client.get("/me", headers=bearer(token(email="stranger@example.com"))).status_code == 403


def test_the_same_routes_answer_under_api(setup):
    # Firebase Hosting forwards /api/... to the service with the prefix kept.
    client, _, _ = setup()
    assert client.get("/api/me", headers=bearer(token())).json()["caller"] == "user:user-1"
    assert client.post("/api/suggest", json=REQUEST, headers=bearer(token())).status_code == 200
    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/apiary").status_code == 404
