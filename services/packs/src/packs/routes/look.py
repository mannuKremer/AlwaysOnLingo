"""A look for the web app from what the user wrote."""

from typing import Annotated

from fastapi import APIRouter, Depends

from ..access import AccessStore, Caller, charge_quota, get_access_store, get_caller, refund_quota
from ..config import Settings, get_settings
from ..deps import get_designer
from ..look import LookDesigner, run_look
from ..models import MODEL_FAILURE, LookRequest, LookResponse

router = APIRouter()


@router.post("/look", response_model=LookResponse, responses=MODEL_FAILURE)
async def look(
    request: LookRequest,
    caller: Annotated[Caller, Depends(get_caller)],
    store: Annotated[AccessStore | None, Depends(get_access_store)],
    settings: Annotated[Settings, Depends(get_settings)],
    designer: Annotated[LookDesigner, Depends(get_designer)],
) -> LookResponse:
    """A look for the web app from what the user wrote: never a refusal, always readable. When the text
    describes nothing to design (a name, a greeting), look is null and the message asks a question.
    It counts against the same daily quota as /suggest."""
    await charge_quota(caller, store, settings.system_daily_limit)
    try:
        return await run_look(request, designer)
    except Exception:
        await refund_quota(caller, store)
        raise
