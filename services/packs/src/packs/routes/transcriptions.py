"""One recording in, its text out. Nothing is saved."""

from typing import Annotated

from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile

from ..access import AccessStore, Caller, charge_quota, get_access_store, get_caller, refund_quota
from ..catalog import Catalog
from ..config import Settings, get_settings
from ..deps import get_catalog, get_transcriber
from ..models import MODEL_FAILURE, TranscriptionResponse
from ..transcribe import Recording, Transcriber, run_transcription, write_hint

router = APIRouter()

MAX_RECORDING_BYTES = 4 * 1024 * 1024
# The types a browser records in, and how the speech model calls them. audio/x-m4a is what a browser
# calls an .m4a file picked from the disk: the same format as audio/mp4.
AUDIO_FORMATS = {"audio/webm": "webm", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/ogg": "ogg"}

LanguageField = Annotated[str, Form(min_length=2, max_length=3)]


async def read_recording(audio: UploadFile) -> Recording:
    """The uploaded file as a recording, or the reason it is refused."""
    # A browser adds the codec: "audio/webm;codecs=opus".
    media_type = (audio.content_type or "").partition(";")[0].strip().lower()
    if media_type not in AUDIO_FORMATS:
        raise HTTPException(415, f"Not a type of audio we take: {media_type or 'unknown'}")
    if not audio.size:
        raise HTTPException(422, "The recording is empty")
    if audio.size > MAX_RECORDING_BYTES:
        raise HTTPException(413, "The recording is too large")
    return Recording(audio=await audio.read(), format=AUDIO_FORMATS[media_type])


@router.post("/transcriptions", response_model=TranscriptionResponse, responses=MODEL_FAILURE)
async def transcribe(
    # The caller comes first, so a stranger is refused before anything is checked.
    caller: Annotated[Caller, Depends(get_caller)],
    recording: Annotated[Recording, Depends(read_recording)],
    target: LanguageField,
    helper: LanguageField,
    catalog: Annotated[Catalog, Depends(get_catalog)],
    transcriber: Annotated[Transcriber, Depends(get_transcriber)],
    store: Annotated[AccessStore | None, Depends(get_access_store)],
    settings: Annotated[Settings, Depends(get_settings)],
    locale: Annotated[str, Form(min_length=2, max_length=5)] = "en",
) -> TranscriptionResponse:
    """What was said in the recording, in the languages it was said in. An empty text means that nothing was
    heard. It counts against the same daily quota as /suggest, unless it failed or nothing was heard."""
    for code in (target, helper):
        if code not in catalog.languages:
            raise HTTPException(422, f"Unknown language: {code}")
    if target == helper:
        raise HTTPException(422, "target and helper must differ")
    hint = write_hint(catalog, target, helper, locale)
    await charge_quota(caller, store, settings.system_daily_limit)
    try:
        text = await run_transcription(recording, hint, transcriber)
    except Exception:
        await refund_quota(caller, store)
        raise
    if not text:
        await refund_quota(caller, store)
    return TranscriptionResponse(text=text)
