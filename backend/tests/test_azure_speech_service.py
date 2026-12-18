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
        "auto_detect_languages": [],
        "recognizers": [],
        "start_calls": 0,
        "stop_calls": 0,
    }

    class _FakePropertyId:
        SpeechServiceResponse_PostProcessingOption = "PostProcessingOption"
        SpeechServiceConnection_LanguageIdMode = "LanguageIdMode"
        SpeechServiceConnection_AutoDetectSourceLanguageResult = (
            "AutoDetectSourceLanguageResult"
        )

    class _FakeResultReason:
        NoMatch = "NoMatch"
        RecognizedSpeech = "RecognizedSpeech"

    class _FakeCancellationReason:
        EndOfStream = "EndOfStream"
        Error = "Error"

    class _FakeSpeechConfig:
        def __init__(
            self,
            *,
            subscription: str,
            region: str | None = None,
            endpoint: str | None = None,
        ) -> None:
            self.subscription = subscription
            self.region = region
            self.endpoint = endpoint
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
        def __init__(self, languages=None) -> None:
            state["auto_detect_calls"] += 1
            state["auto_detect_languages"].append(languages)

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


def test_auto_detect_language_uses_constrained_continuous_lid_and_extracts_languages(
    monkeypatch,
):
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
    assert speech_cfg.region is None
    assert speech_cfg.endpoint == "wss://centralindia.stt.speech.microsoft.com/speech/universal/v2"
    assert speech_cfg.properties["LanguageIdMode"] == "Continuous"
    assert "PostProcessingOption" not in speech_cfg.properties
    assert state["auto_detect_calls"] == 1
    assert state["auto_detect_languages"] == [["en-IN", "hi-IN", "gu-IN"]]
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


def _build_code_mixed_and_diarization_fake_sdk(
    *,
    actions=None,
    reject_candidate_list: bool = False,
    start_error: Exception | None = None,
    stop_error: Exception | None = None,
):
    """Build fake SDK supporting v2 endpoint SpeechConfig, PropertyId dict extraction, and ConversationTranscriber."""
    import azure.cognitiveservices.speech as real_speechsdk

    fake_sdk, state = _build_fake_speechsdk(
        actions=actions,
        start_error=start_error,
        stop_error=stop_error,
    )
    state["auto_detect_languages"] = []
    state["transcribers"] = []

    class _FakeEndpointAwareSpeechConfig:
        def __init__(
            self,
            *,
            subscription: str | None = None,
            region: str | None = None,
            endpoint: str | None = None,
        ) -> None:
            if endpoint is not None and region is not None:
                raise ValueError(
                    "cannot construct SpeechConfig with both region and endpoint or host information"
                )
            self.subscription = subscription
            self.region = region
            self.endpoint = endpoint
            self.speech_recognition_language = None
            self.properties = {}
            state["speech_configs"].append(self)

        def set_property(self, prop_id, value) -> None:
            self.properties[prop_id] = value

    class _FakePropertyIdWithLid:
        SpeechServiceResponse_PostProcessingOption = (
            real_speechsdk.PropertyId.SpeechServiceResponse_PostProcessingOption
        )
        SpeechServiceConnection_LanguageIdMode = (
            real_speechsdk.PropertyId.SpeechServiceConnection_LanguageIdMode
        )
        SpeechServiceConnection_AutoDetectSourceLanguageResult = (
            real_speechsdk.PropertyId.SpeechServiceConnection_AutoDetectSourceLanguageResult
        )

    class _FakeCandidateAutoDetectConfig:
        def __init__(self, languages=None) -> None:
            if reject_candidate_list and languages is not None:
                raise TypeError("Candidate languages unsupported")
            state["auto_detect_calls"] += 1
            state["auto_detect_languages"].append(languages)

    class _FakeAsyncOp:
        def __init__(self, fn) -> None:
            self._fn = fn

        def get(self):
            return self._fn()

    class _FakeConversationTranscriber:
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
            self.transcribed = _FakeSignal()
            self.canceled = _FakeSignal()
            self.session_stopped = _FakeSignal()
            state["transcribers"].append(self)

        def start_transcribing_async(self):
            def _run_start():
                state["start_calls"] += 1
                if start_error is not None:
                    raise start_error
                if actions:
                    actions(self)

            return _FakeAsyncOp(_run_start)

        def stop_transcribing_async(self):
            def _run_stop():
                state["stop_calls"] += 1
                if stop_error is not None:
                    raise stop_error

            return _FakeAsyncOp(_run_stop)

    fake_sdk.SpeechConfig = _FakeEndpointAwareSpeechConfig
    fake_sdk.PropertyId = _FakePropertyIdWithLid
    fake_sdk.AutoDetectSourceLanguageResult = real_speechsdk.AutoDetectSourceLanguageResult
    fake_sdk.languageconfig.AutoDetectSourceLanguageConfig = _FakeCandidateAutoDetectConfig
    fake_sdk.transcription = SimpleNamespace(
        ConversationTranscriber=_FakeConversationTranscriber,
    )
    return fake_sdk, state


@pytest.mark.parametrize(
    ("requested_lang", "canonical_lang", "expected_candidates", "second_locale", "second_text"),
    [
        ("hi-en", "hi-en", ["hi-IN", "en-IN"], "hi-IN", "Kal meeting rakhte hain."),
        ("en-hi", "hi-en", ["hi-IN", "en-IN"], "hi-IN", "Kal meeting rakhte hain."),
        ("gu-en", "gu-en", ["gu-IN", "en-IN"], "gu-IN", "Aaje review complete karishu."),
        ("en-gu", "gu-en", ["gu-IN", "en-IN"], "gu-IN", "Aaje review complete karishu."),
    ],
)
def test_code_mixed_recognition_sets_continuous_lid_and_preserves_timestamps(
    monkeypatch,
    requested_lang,
    canonical_lang,
    expected_candidates,
    second_locale,
    second_text,
):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")

    def _emit_mixed(recognizer):
        import azure.cognitiveservices.speech as real_speechsdk

        lang_prop = real_speechsdk.PropertyId.SpeechServiceConnection_AutoDetectSourceLanguageResult
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=5_000_000,
                    duration=20_000_000,
                    text="Let's start the standup.",
                    properties={lang_prop: "en-IN"},
                )
            )
        )
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=30_000_000,
                    duration=25_000_000,
                    text=second_text,
                    properties={lang_prop: second_locale},
                )
            )
        )
        # Unknown detected language on a segment must not pollute detected_languages.
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=60_000_000,
                    duration=10_000_000,
                    text="Okay.",
                    properties={lang_prop: "Unknown"},
                )
            )
        )
        recognizer.session_stopped.emit(SimpleNamespace())

    fake_sdk, state = _build_code_mixed_and_diarization_fake_sdk(actions=_emit_mixed)
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)

    result = azure_speech_service.transcribe_audio(
        "C:/virtual/codemix.wav",
        language=requested_lang,
    )

    speech_cfg = state["speech_configs"][0]
    assert speech_cfg.endpoint == "wss://centralindia.stt.speech.microsoft.com/speech/universal/v2"
    assert speech_cfg.subscription == "test-speech-key"
    assert speech_cfg.region is None
    assert fake_sdk.PropertyId.SpeechServiceResponse_PostProcessingOption not in speech_cfg.properties
    assert speech_cfg.properties[fake_sdk.PropertyId.SpeechServiceConnection_LanguageIdMode] == "Continuous"
    assert state["auto_detect_languages"] == [expected_candidates]
    assert result["language"] == canonical_lang
    assert result["detected_languages"] == sorted(["en-IN", second_locale])
    assert result["full_text"] == f"Let's start the standup. {second_text} Okay."
    assert result["segments"] == [
        {
            "start": 0.5,
            "end": 2.5,
            "text": "Let's start the standup.",
            "language": "en-IN",
        },
        {
            "start": 3.0,
            "end": 5.5,
            "text": second_text,
            "language": second_locale,
        },
        {
            "start": 6.0,
            "end": 7.0,
            "text": "Okay.",
            "language": None,
        },
    ]


def test_code_mixed_single_language_detected_honest_reporting_and_errors(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")

    def _emit_only_english(recognizer):
        import azure.cognitiveservices.speech as real_speechsdk

        lang_prop = real_speechsdk.PropertyId.SpeechServiceConnection_AutoDetectSourceLanguageResult
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=0,
                    duration=10_000_000,
                    text="English only segment.",
                    properties={lang_prop: "en-IN"},
                )
            )
        )
        recognizer.session_stopped.emit(SimpleNamespace())

    fake_sdk, state = _build_code_mixed_and_diarization_fake_sdk(actions=_emit_only_english)
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)

    single_result = azure_speech_service.transcribe_audio("C:/virtual/en_only.wav", language="hi-en")
    assert single_result["language"] == "en-IN"
    assert single_result["detected_languages"] == ["en-IN"]
    assert state["speech_configs"][0].endpoint == (
        "wss://centralindia.stt.speech.microsoft.com/speech/universal/v2"
    )

    # Automatic detection (language=None) constrains candidates to SUPPORTED_LANGUAGES
    # via Universal v2 Continuous LID instead of unconstrained open-range detection.
    def _emit_auto_detected(recognizer):
        import azure.cognitiveservices.speech as real_speechsdk

        lang_prop = real_speechsdk.PropertyId.SpeechServiceConnection_AutoDetectSourceLanguageResult
        recognizer.recognized.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=0,
                    duration=10_000_000,
                    text="Namaste.",
                    properties={lang_prop: "hi-IN"},
                )
            )
        )
        recognizer.session_stopped.emit(SimpleNamespace())

    auto_sdk, auto_state = _build_code_mixed_and_diarization_fake_sdk(actions=_emit_auto_detected)
    monkeypatch.setattr(azure_speech_service, "speechsdk", auto_sdk)
    auto_result = azure_speech_service.transcribe_audio("C:/virtual/auto.wav", language=None)
    assert auto_result["language"] == "hi-IN"
    assert auto_state["speech_configs"][0].region is None
    assert auto_state["speech_configs"][0].endpoint == (
        "wss://centralindia.stt.speech.microsoft.com/speech/universal/v2"
    )
    assert (
        auto_sdk.PropertyId.SpeechServiceResponse_PostProcessingOption
        not in auto_state["speech_configs"][0].properties
    )
    assert (
        auto_state["speech_configs"][0].properties[
            auto_sdk.PropertyId.SpeechServiceConnection_LanguageIdMode
        ]
        == "Continuous"
    )
    assert auto_state["auto_detect_languages"] == [["en-IN", "hi-IN", "gu-IN"]]

    unsupported_sdk, _ = _build_code_mixed_and_diarization_fake_sdk(reject_candidate_list=True)
    monkeypatch.setattr(azure_speech_service, "speechsdk", unsupported_sdk)
    with pytest.raises(RuntimeError, match="candidate-list language detection"):
        azure_speech_service.transcribe_audio("C:/virtual/bad.wav", language="hi-en")
    with pytest.raises(RuntimeError, match="candidate-list language detection"):
        azure_speech_service.transcribe_audio("C:/virtual/bad.wav", language=None)


def test_conversation_transcriber_diarization_collects_speakers_and_guards_network(
    monkeypatch,
    capsys,
    caplog,
):
    # Without mocking, autouse guard must block ConversationTranscriber.
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")
    with pytest.raises(RuntimeError, match="Real Azure Speech SDK calls are disabled"):
        azure_speech_service.transcribe_audio_with_diarization("dummy.wav", language="en-IN")

    secret_text = "Confidential salary discussion"

    def _emit_diarized(transcriber):
        import azure.cognitiveservices.speech as real_speechsdk

        lang_prop = real_speechsdk.PropertyId.SpeechServiceConnection_AutoDetectSourceLanguageResult
        transcriber.transcribed.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=0,
                    duration=15_000_000,
                    text="Welcome everyone.",
                    speaker_id="Guest-1",
                    properties={lang_prop: "en-IN"},
                )
            )
        )
        transcriber.transcribed.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=20_000_000,
                    duration=20_000_000,
                    text=secret_text,
                    speaker_id="Guest-2",
                    properties={lang_prop: "hi-IN"},
                )
            )
        )
        transcriber.transcribed.emit(
            SimpleNamespace(
                result=SimpleNamespace(
                    reason="RecognizedSpeech",
                    offset=45_000_000,
                    duration=10_000_000,
                    text="Sounds good.",
                    speaker_id="Unknown",
                    properties={lang_prop: "en-IN"},
                )
            )
        )
        transcriber.session_stopped.emit(SimpleNamespace())

    fake_sdk, state = _build_code_mixed_and_diarization_fake_sdk(actions=_emit_diarized)
    monkeypatch.setattr(azure_speech_service, "speechsdk", fake_sdk)

    with caplog.at_level("DEBUG"):
        diarized = azure_speech_service.transcribe_audio_with_diarization(
            "C:/virtual/meeting.wav",
            language="hi-en",
        )

    assert state["start_calls"] == 1
    assert state["stop_calls"] == 1
    assert len(state["transcribers"]) == 1
    assert diarized["language"] == "hi-en"
    assert diarized["speakers"] == ["Guest-1", "Guest-2"]
    assert diarized["detected_languages"] == ["en-IN", "hi-IN"]
    assert diarized["segments"] == [
        {
            "start": 0.0,
            "end": 1.5,
            "text": "Welcome everyone.",
            "language": "en-IN",
            "speaker_id": "Guest-1",
        },
        {
            "start": 2.0,
            "end": 4.0,
            "text": secret_text,
            "language": "hi-IN",
            "speaker_id": "Guest-2",
        },
        {
            "start": 4.5,
            "end": 5.5,
            "text": "Sounds good.",
            "language": "en-IN",
            "speaker_id": None,
        },
    ]
    captured = capsys.readouterr()
    assert captured.out == ""
    assert secret_text not in caplog.text


def test_extract_detected_language_supports_real_sdk_properties_and_fallbacks(monkeypatch):
    import azure.cognitiveservices.speech as real_speechsdk

    lang_prop = real_speechsdk.PropertyId.SpeechServiceConnection_AutoDetectSourceLanguageResult
    monkeypatch.setattr(azure_speech_service, "speechsdk", real_speechsdk)

    # 1. Real RecognitionResult-style dict properties + real AutoDetectSourceLanguageResult
    dict_result = SimpleNamespace(properties={lang_prop: "gu-IN"})
    assert real_speechsdk.AutoDetectSourceLanguageResult(dict_result).language == "gu-IN"
    assert azure_speech_service._extract_detected_language(dict_result) == "gu-IN"

    # 2. Empty/Unknown values normalize cleanly to None without crashing
    assert azure_speech_service._extract_detected_language(SimpleNamespace(properties={lang_prop: "Unknown"})) is None
    assert azure_speech_service._extract_detected_language(SimpleNamespace(properties={})) is None

    # 3. PropertyCollection-style get_property() fallback
    class _PropBag:
        def get_property(self, prop_id):
            return "hi-IN" if prop_id == lang_prop else ""

    assert azure_speech_service._extract_detected_language(SimpleNamespace(properties=_PropBag())) == "hi-IN"


def test_diarization_single_language_en_in_alternating_same_speaker_and_logging(
    monkeypatch,
    capsys,
    caplog,
):
    monkeypatch.setattr(settings, "AZURE_SPEECH_KEY", "test-speech-key")
    monkeypatch.setattr(settings, "AZURE_SPEECH_REGION", "centralindia")

    secret_alt = "Private alternating conversation text"

    def _emit_alternating(transcriber):
        events = [
            (0, 10_000_000, "Hello Sejal here.", "Guest-1"),
            (15_000_000, 12_000_000, secret_alt, "Guest-2"),
            (30_000_000, 10_000_000, "Nice to meet you.", "Guest-1"),
            (45_000_000, 8_000_000, "Brief interjection.", "Unknown"),
            (55_000_000, 10_000_000, "Likewise.", "Guest-2"),
        ]
        for offset, duration, text, speaker_id in events:
            transcriber.transcribed.emit(
                SimpleNamespace(
                    result=SimpleNamespace(
                        reason="RecognizedSpeech",
                        offset=offset,
                        duration=duration,
                        text=text,
                        speaker_id=speaker_id,
                    )
                )
            )
        transcriber.session_stopped.emit(SimpleNamespace())

    alt_sdk, alt_state = _build_code_mixed_and_diarization_fake_sdk(actions=_emit_alternating)
    monkeypatch.setattr(azure_speech_service, "speechsdk", alt_sdk)

    caplog.clear()
    with caplog.at_level("INFO"):
        alt_res = azure_speech_service.transcribe_audio_with_diarization(
            "C:/virtual/alternating.wav",
            language="en-IN",
        )

    speech_cfg = alt_state["speech_configs"][0]
    transcriber = alt_state["transcribers"][0]
    assert speech_cfg.subscription == "test-speech-key"
    assert speech_cfg.region == "centralindia"
    assert speech_cfg.endpoint is None
    assert speech_cfg.speech_recognition_language == "en-IN"
    assert transcriber.auto_detect_source_language_config is None
    assert alt_res["language"] == "en-IN"
    assert alt_res["speakers"] == ["Guest-1", "Guest-2"]
    assert [(s["text"], s["speaker_id"]) for s in alt_res["segments"]] == [
        ("Hello Sejal here.", "Guest-1"),
        (secret_alt, "Guest-2"),
        ("Nice to meet you.", "Guest-1"),
        ("Brief interjection.", None),
        ("Likewise.", "Guest-2"),
    ]
    assert "5 segments, 2 distinct speakers ['Guest-1', 'Guest-2']" in caplog.text
    assert secret_alt not in caplog.text
    assert "Hello Sejal here." not in caplog.text
    assert "test-speech-key" not in caplog.text

    # Verify same-speaker events preserve Guest-1 -> Guest-1 cleanly.
    secret_same = "Same speaker sensitive line"

    def _emit_same_speaker(transcriber):
        for offset, text in [(0, "First sentence."), (20_000_000, secret_same)]:
            transcriber.transcribed.emit(
                SimpleNamespace(
                    result=SimpleNamespace(
                        reason="RecognizedSpeech",
                        offset=offset,
                        duration=10_000_000,
                        text=text,
                        speaker_id="Guest-1",
                    )
                )
            )
        transcriber.session_stopped.emit(SimpleNamespace())

    same_sdk, _ = _build_code_mixed_and_diarization_fake_sdk(actions=_emit_same_speaker)
    monkeypatch.setattr(azure_speech_service, "speechsdk", same_sdk)

    caplog.clear()
    with caplog.at_level("INFO"):
        same_res = azure_speech_service.transcribe_audio_with_diarization(
            "C:/virtual/same_speaker.wav",
            language="en-IN",
        )

    assert same_res["speakers"] == ["Guest-1"]
    assert [(s["text"], s["speaker_id"]) for s in same_res["segments"]] == [
        ("First sentence.", "Guest-1"),
        (secret_same, "Guest-1"),
    ]
    assert "2 segments, 1 distinct speakers ['Guest-1']" in caplog.text
    assert secret_same not in caplog.text
    assert capsys.readouterr().out == ""
