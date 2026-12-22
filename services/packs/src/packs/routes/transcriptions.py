"""One recording in, its text out. Nothing is saved."""

from typing import Annotated

from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile

from ..access import Caller, get_caller
from ..catalog import Catalog
from ..deps import get_catalog, get_transcriber
from ..models import TranscriptionResponse
from ..transcribe import Recording, Transcriber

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


@router.post("/transcriptions", response_model=TranscriptionResponse)
async def transcribe(
    # The caller comes first, so a stranger is refused before anything is checked.
    caller: Annotated[Caller, Depends(get_caller)],
    recording: Annotated[Recording, Depends(read_recording)],
    target: LanguageField,
    helper: LanguageField,
    catalog: Annotated[Catalog, Depends(get_catalog)],
    transcriber: Annotated[Transcriber, Depends(get_transcriber)],
    locale: Annotated[str, Form(min_length=2, max_length=5)] = "en",
) -> TranscriptionResponse:
    for code in (target, helper):
        if code not in catalog.languages:
            raise HTTPException(422, f"Unknown language: {code}")
    if target == helper:
        raise HTTPException(422, "target and helper must differ")
    return TranscriptionResponse(text=await transcriber.transcribe(recording))
