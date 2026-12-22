"""Health, who is calling, and words for what the user wrote."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from ..access import AccessStore, Caller, charge_quota, get_access_store, get_caller, refund_quota
from ..catalog import Catalog
from ..config import Settings, get_settings
from ..deps import get_catalog, get_suggester, get_translation_judge
from ..models import MODEL_FAILURE, MeResponse, SuggestRequest, SuggestResponse
from ..suggest import run_suggest
from ..suggester import Suggester
from ..translation_check import TranslationJudge

router = APIRouter()


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/me", response_model=MeResponse)
async def me(caller: Annotated[Caller, Depends(get_caller)]) -> MeResponse:
    """The same checks as /suggest, without the quota: the web app asks it after sign in,
    so someone who is not invited learns it at once (403) instead of after their first message."""
    return MeResponse(caller=caller.id, daily_limit=caller.daily_limit)


@router.post("/suggest", response_model=SuggestResponse, responses=MODEL_FAILURE)
async def suggest(
    request: SuggestRequest,
    # The caller comes first, so a stranger is refused before anything else runs.
    caller: Annotated[Caller, Depends(get_caller)],
    store: Annotated[AccessStore | None, Depends(get_access_store)],
    settings: Annotated[Settings, Depends(get_settings)],
    catalog: Annotated[Catalog, Depends(get_catalog)],
    suggester: Annotated[Suggester, Depends(get_suggester)],
    judge: Annotated[TranslationJudge, Depends(get_translation_judge)],
) -> SuggestResponse:
    for code in (request.target, request.helper):
        if code not in catalog.languages:
            raise HTTPException(422, f"Unknown language: {code}")
    if request.target == request.helper:
        raise HTTPException(422, "target and helper must differ")
    # Counted only when the request is valid and about to reach the model.
    await charge_quota(caller, store, settings.system_daily_limit)
    try:
        return await run_suggest(request, catalog, suggester, judge)
    except Exception:
        # The model failed after the request was counted: the caller got nothing, so give it back.
        await refund_quota(caller, store)
        raise
