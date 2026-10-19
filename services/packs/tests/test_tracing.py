import os

from packs.config import Settings
from packs.tracing import configure_tracing


def test_no_key_means_no_tracing(monkeypatch):
    monkeypatch.delenv("LANGSMITH_TRACING", raising=False)
    assert configure_tracing(Settings(langsmith_api_key="")) is False


def test_explicit_false_wins_over_a_key(monkeypatch):
    monkeypatch.setenv("LANGSMITH_TRACING", "false")
    assert configure_tracing(Settings(langsmith_api_key="lsv2_test")) is False


def test_key_turns_tracing_on_with_the_project(monkeypatch):
    for name in ("LANGSMITH_TRACING", "LANGSMITH_API_KEY", "LANGSMITH_PROJECT"):
        monkeypatch.delenv(name, raising=False)
    assert configure_tracing(Settings(langsmith_api_key="lsv2_test", langsmith_project="p")) is True
    assert os.environ["LANGSMITH_TRACING"] == "true"
    assert os.environ["LANGSMITH_API_KEY"] == "lsv2_test"
    assert os.environ["LANGSMITH_PROJECT"] == "p"
