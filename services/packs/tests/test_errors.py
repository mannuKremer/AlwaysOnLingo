import httpx
from pydantic import BaseModel, ValidationError

from packs.errors import ModelUnavailable, ProviderBusy, model_problem


class StatusError(Exception):
    """Like the OpenAI client's APIStatusError: the HTTP status as status_code."""

    def __init__(self, status_code: int):
        super().__init__(f"status {status_code}")
        self.status_code = status_code


class CodeError(Exception):
    """Like Google's APIError: the HTTP status as code."""

    def __init__(self, code: int):
        super().__init__(f"code {code}")
        self.code = code


class APITimeoutError(Exception):
    pass


class Shape(BaseModel):
    words: list[str]


def an_httpx_error(status_code: int) -> httpx.HTTPStatusError:
    """httpx keeps the status on the response, not on the error."""
    request = httpx.Request("POST", "https://provider.example")
    return httpx.HTTPStatusError("no", request=request, response=httpx.Response(status_code))


def a_validation_error() -> ValidationError:
    try:
        Shape.model_validate_json('{"words": 3}')
    except ValidationError as error:
        return error
    raise AssertionError("expected a ValidationError")


def test_rate_limits_and_overloads_are_busy():
    for error in (StatusError(429), StatusError(503), CodeError(529), an_httpx_error(429), ProviderBusy()):
        assert model_problem(error) == "busy", error


def test_a_model_out_of_time_is_a_timeout():
    for error in (TimeoutError(), APITimeoutError(), httpx.ReadTimeout("slow")):
        assert model_problem(error) == "timeout", error


def test_an_answer_we_could_not_read_is_an_unusable_answer():
    for error in (a_validation_error(), ValueError("The reply was in an unexpected alphabet")):
        assert model_problem(error) == "unusable_answer", error


def test_anything_else_is_a_plain_failure():
    errors = (
        StatusError(401),
        StatusError(500),
        CodeError(404),
        an_httpx_error(402),
        RuntimeError("refused"),
    )
    for error in errors:
        assert model_problem(error) == "failed", error


def test_a_wrapped_cause_is_looked_at():
    try:
        try:
            raise StatusError(429)
        except StatusError as cause:
            raise RuntimeError("wrapped") from cause
    except RuntimeError as error:
        assert model_problem(error) == "busy"


def test_the_error_carries_its_problem():
    assert ModelUnavailable("m", StatusError(503)).problem == "busy"
