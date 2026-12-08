"""Unit tests for Azure Speech recognition service using an in-memory fake SDK (Phase 8.1.5 Batch 2)."""

from types import SimpleNamespace

import pytest

from app.core.config import settings
from app.services import azure_speech_service


class _FakeSignal:
    """Minimal stand-in for Azure Speech SDK event signals."""

    def __init__(self) -> None:
        self.callbacks = []

    def connect(self, callback) -> None:
        self.callbacks.append(callback)

    def emit(self, event) -> None:
        for callback in self.callbacks:
            callback(event)


def _build_fake_speechsdk(
    *,
    actions=None,
    start_error: Exception | None = None,
    stop_error: Exception | None = None,
):
    """Build an isolated in-memory replacement for azure.cognitiveservices.speech."""
    state = {
        "speech_configs": [],
        "audio_configs": [],
        "auto_detect_calls": 0,
        "recognizers": [],
        "start_calls": 0,
        "stop_calls": 0,
    }

    class _FakePropertyId:
        SpeechServiceResponse_PostProcessingOption = "PostProcessingOption"

    class _FakeResultReason:
        NoMatch = "NoMatch"
        RecognizedSpeech = "RecognizedSpeech"

    class _FakeCancellationReason:
        EndOfStream = "EndOfStream"
        Error = "Error"

    class _FakeSpeechConfig:
        def __init__(self, *, subscription: str, region: str) -> None:
            self.subscription = subscription
            self.region = region
            self.speech_recognition_language = None
            self.properties = {}
            state["speech_configs"].append(self)

        def set_property(self, prop_id, value) -> None:
            self.properties[prop_id] = value

    class _FakeAudioConfig:
        def __init__(self, *, filename: str) -> None:
            self.filename = filename
            state["audio_configs"].append(self)

    class _FakeAutoDetectConfig:
        def __init__(self) -> None:
            state["auto_detect_calls"] += 1

    class _FakeAsyncOp:
        def __init__(self, fn) -> None:
            self._fn = fn

        def get(self):
            return self._fn()

    class _FakeSpeechRecognizer:
        def __init__(
            self,
            *,
            speech_config,
            audio_config,
            auto_detect_source_language_config=None,
        ) -> None:
            self.speech_config = speech_config
            self.audio_config = audio_config
            self.auto_detect_source_language_config = auto_detect_source_language_config
            self.recognized = _FakeSignal()
            self.canceled = _FakeSignal()
            self.session_stopped = _FakeSignal()
            state["recognizers"].append(self)

        def start_continuous_recognition_async(self):
            def _run_start():
                state["start_calls"] += 1
                if start_error is not None:
                    raise start_error
                if actions:
                    actions(self)

            return _FakeAsyncOp(_run_start)

        def stop_continuous_recognition_async(self):
            def _run_stop():
                state["stop_calls"] += 1
                if stop_error is not None:
                    raise stop_error

            return _FakeAsyncOp(_run_stop)

    fake_sdk = SimpleNamespace(
        PropertyId=_FakePropertyId,
        ResultReason=_FakeResultReason,
        CancellationReason=_FakeCancellationReason,
        SpeechConfig=_FakeSpeechConfig,
        AudioConfig=_FakeAudioConfig,
        SpeechRecognizer=_FakeSpeechRecognizer,
        languageconfig=SimpleNamespace(
            AutoDetectSourceLanguageConfig=_FakeAutoDetectConfig,
        ),
        NoMatchDetails=SimpleNamespace(
            from_result=lambda result: SimpleNamespace(
                reason=getattr(result, "nomatch_reason", "InitialSilenceTimeout"),
            ),
        ),
        AutoDetectSourceLanguageResult=lambda result: SimpleNamespace(
            language=getattr(result, "detected_language", None),
        ),
    )
    return fake_sdk, state


def test_missing_azure_key_and_region_raise_value_error(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")
    with pytest.raises(ValueError, match="Azure Speech key is not configured."):
        azure_speech_service.transcribe_audio("dummy.wav", language="en-IN")

    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", None)
    with pytest.raises(ValueError, match="Azure Speech region is not configured."):
        azure_speech_service.transcribe_audio("dummy.wav", language="en-IN")


def test_unsupported_manual_language_raises_value_error(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")
    fake_sdk, state = _build_fake_speechsdk()
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)

    with pytest.raises(ValueError, match="Unsupported language: fr-FR"):
        azure_speech_service.transcribe_audio("sample.wav", language="fr-FR")

    assert state["start_calls"] == 0
    assert state["stop_calls"] == 0


def test_manual_language_recognition_success_ticks_nomatch_and_end_of_stream(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")

    def _emit_events(recognizer):
        # NoMatch must be ignored without creating a segment
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="NoMatch",
                    nomatch_reason="InitialSilenceTimeout",
                )
            )
        )
        # Other ResultReason values must also be ignored
        recognizer.recognized.emit(
            SimpleNamespace(result=SimpleNamespace(reason="RecognizingSpeech"))
        )
        # Two recognized segments with exact tick offsets/durations
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=12_345_000,   # 1.2345s -> round(..., 3) == 1.234
                    duration=20_000_000, # 2.0s -> 3.2345s -> round(..., 3) == 3.234
                    text="Hello team.",
                )
            )
        )
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=50_000_000,   # 5.0s
                    duration=15_500_000, # 1.55s -> end == 6.55
                    text="Sprint update.",
                )
            )
        )
        # EndOfStream cancellation is expected and must not record an error
        recognizer.canceled.emit(
            SimpleNamespace(
                cancellation_details=SimpleNamespace(
                    reason="EndOfStream",
                    error_details="",
                )
            )
        )
        recognizer.session_stopped.emit(SimpleNamespace())

    fake_sdk, state = _build_fake_speechsdk(actions=_emit_events)
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)

    result = azure_speech_service.transcribe_audio("C:/virtual/clip.wav", language="en-IN")

    assert len(state["speech_configs"]) == 1
    assert state["speech_configs"][0].subscription == "test-speech-key"
    assert state["speech_configs"][0].region == "centralindia"
    assert state["speech_configs"][0].speech_recognition_language == "en-IN"
    assert state["audio_configs"][0].filename == "C:/virtual/clip.wav"
    assert state["auto_detect_calls"] == 0
    assert state["recognizers"][0].auto_detect_source_language_config is None
    assert state["start_calls"] == 1
    assert state["stop_calls"] == 1

    assert result == {
        "language": "en-IN",
        "detected_languages": ["en-IN"],
        "full_text": "Hello team. Sprint update.",
        "segments": [
            {
                "start": 1.234,
                "end": 3.234,
                "text": "Hello team.",
                "language": "en-IN",
            },
            {
                "start": 5.0,
                "end": 6.55,
                "text": "Sprint update.",
                "language": "en-IN",
            },
        ],
    }


def test_auto_detect_language_sets_post_refinement_and_extracts_languages(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")

    def _emit_multilingual(recognizer):
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=0,
                    duration=15_000_000,
                    text="Namaste.",
                    detected_language="hi-IN",
                )
            )
        )
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=20_000_000,
                    duration=10_000_000,
                    text="Kem cho.",
                    detected_language="gu-IN",
                )
            )
        )
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=35_000_000,
                    duration=10_000_000,
                    text="All set.",
                    detected_language="en-IN",
                )
            )
        )
        recognizer.session_stopped.emit(SimpleNamespace())

    fake_sdk, state = _build_fake_speechsdk(actions=_emit_multilingual)
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)

    result = azure_speech_service.transcribe_audio("C:/virtual/multi.wav", language=None)

    speech_cfg = state["speech_configs"][0]
    assert speech_cfg.speech_recognition_language is None
    assert speech_cfg.properties["PostProcessingOption"] == "PostRefinement"
    assert state["auto_detect_calls"] == 1
    assert state["recognizers"][0].auto_detect_source_language_config is not None
    assert state["start_calls"] == 1
    assert state["stop_calls"] == 1

    assert result["detected_languages"] == ["en-IN", "gu-IN", "hi-IN"]
    assert result["language"] == "hi-IN"
    assert result["full_text"] == "Namaste. Kem cho. All set."
    assert [seg["language"] for seg in result["segments"]] == ["hi-IN", "gu-IN", "en-IN"]


def test_cancellation_error_raises_runtime_error_and_stops_recognizer(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")

    def _emit_cancel_error(recognizer):
        recognizer.canceled.emit(
            SimpleNamespace(
                cancellation_details=SimpleNamespace(
                    reason="Error",
                    error_details="Authentication failed (401)",
                )
            )
        )

    fake_sdk, state = _build_fake_speechsdk(actions=_emit_cancel_error)
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)

    with pytest.raises(RuntimeError, match="Authentication failed \\(401\\)"):
        azure_speech_service.transcribe_audio("C:/virtual/bad_auth.wav", language="en-IN")

    assert state["start_calls"] == 1
    assert state["stop_calls"] == 1


def test_recognition_timeout_raises_timeout_error_and_stops_recognizer(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")

    wait_calls = []

    class _FakeTimeoutEvent:
        def set(self) -> None:
            pass

        def wait(self, timeout=None) -> bool:
            wait_calls.append(timeout)
            return False

    fake_sdk, state = _build_fake_speechsdk(actions=None)
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)
    monkeypatch.setattr(azure_speech_service.threading, "Event", _FakeTimeoutEvent)

    with pytest.raises(TimeoutError, match="Azure Speech recognition timed out."):
        azure_speech_service.transcribe_audio("C:/virtual/hang.wav", language="en-IN")

    assert wait_calls == [300]
    assert state["start_calls"] == 1
    assert state["stop_calls"] == 1


def test_start_failure_skips_stop_and_propagates_original_error(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")

    fake_sdk, state = _build_fake_speechsdk(
        start_error=RuntimeError("SDK start failure"),
        stop_error=RuntimeError("Stop should never be called"),
    )
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)

    with pytest.raises(RuntimeError, match="SDK start failure"):
        azure_speech_service.transcribe_audio("C:/virtual/start_fail.wav", language="en-IN")

    assert state["start_calls"] == 1
    assert state["stop_calls"] == 0


def test_stop_failure_does_not_mask_successful_result(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")

    def _emit_ok(recognizer):
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=0,
                    duration=10_000_000,
                    text="Completed cleanly.",
                )
            )
        )
        recognizer.session_stopped.emit(SimpleNamespace())

    fake_sdk, state = _build_fake_speechsdk(
        actions=_emit_ok,
        stop_error=RuntimeError("Transient stop teardown error"),
    )
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)

    result = azure_speech_service.transcribe_audio("C:/virtual/ok_stop_fail.wav", language="en-IN")

    assert state["start_calls"] == 1
    assert state["stop_calls"] == 1
    assert result["full_text"] == "Completed cleanly."
    assert result["language"] == "en-IN"


def test_stop_failure_does_not_mask_timeout(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")

    class _FakeTimeoutEvent:
        def set(self) -> None:
            pass

        def wait(self, timeout=None) -> bool:
            return False

    fake_sdk, state = _build_fake_speechsdk(
        stop_error=RuntimeError("Stop failure after timeout"),
    )
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)
    monkeypatch.setattr(azure_speech_service.threading, "Event", _FakeTimeoutEvent)

    with pytest.raises(TimeoutError, match="Azure Speech recognition timed out."):
        azure_speech_service.transcribe_audio("C:/virtual/timeout_stop_fail.wav", language="en-IN")

    assert state["start_calls"] == 1
    assert state["stop_calls"] == 1


def test_stop_failure_does_not_mask_cancellation_error(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")

    def _emit_cancel(recognizer):
        recognizer.canceled.emit(
            SimpleNamespace(
                cancellation_details=SimpleNamespace(
                    reason="Error",
                    error_details="Primary Azure error",
                )
            )
        )

    fake_sdk, state = _build_fake_speechsdk(
        actions=_emit_cancel,
        stop_error=RuntimeError("Secondary stop failure"),
    )
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)

    with pytest.raises(RuntimeError, match="Primary Azure error"):
        azure_speech_service.transcribe_audio("C:/virtual/cancel_stop_fail.wav", language="en-IN")

    assert state["start_calls"] == 1
    assert state["stop_calls"] == 1


def test_transcribe_audio_does_not_print_or_log_transcript_plaintext(
    monkeypatch,
    capsys,
    caplog,
):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")
    secret_phrase = "Private medical and banking transcript phrase"

    def _emit_secret(recognizer):
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="NoMatch",
                    nomatch_reason="InitialSilenceTimeout",
                )
            )
        )
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=0,
                    duration=10_000_000,
                    text=secret_phrase,
                    detected_language="en-IN",
                )
            )
        )
        recognizer.session_stopped.emit(SimpleNamespace())

    fake_sdk, _ = _build_fake_speechsdk(actions=_emit_secret)
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)

    with caplog.at_level("DEBUG"):
        result = azure_speech_service.transcribe_audio("C:/virtual/private.wav", language=None)

    captured = capsys.readouterr()
    assert captured.out == ""
    assert captured.err == ""
    assert secret_phrase not in caplog.text
    assert result["full_text"] == secret_phrase


def test_auto_detect_language_prefers_first_recognized_segment_and_fallbacks(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")

    def _emit_reversed(recognizer):
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=0,
                    duration=10_000_000,
                    text="Kem cho.",
                    detected_language="gu-IN",
                )
            )
        )
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=15_000_000,
                    duration=10_000_000,
                    text="Namaste.",
                    detected_language="hi-IN",
                )
            )
        )
        recognizer.session_stopped.emit(SimpleNamespace())

    fake_sdk, _ = _build_fake_speechsdk(actions=_emit_reversed)
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)

    result_multi = azure_speech_service.transcribe_audio("C:/virtual/rev.wav", language=None)
    assert result_multi["language"] == "gu-IN"
    assert result_multi["detected_languages"] == ["gu-IN", "hi-IN"]

    # Fallback when no segment language is detected
    def _emit_empty(recognizer):
        recognizer.session_stopped.emit(SimpleNamespace())

    fake_empty_sdk, _ = _build_fake_speechsdk(actions=_emit_empty)
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_empty_sdk)

    result_none = azure_speech_service.transcribe_audio("C:/virtual/silent.wav", language=None)
    assert result_none["language"] is None
    assert result_none["detected_languages"] == []

    result_manual = azure_speech_service.transcribe_audio("C:/virtual/silent.wav", language="hi-IN")
    assert result_manual["language"] == "hi-IN"
