import pytest

from app.services.subtitle_service import (
    format_timestamp,
    generate_srt,
    generate_vtt,
)


class MockSegment:
    def __init__(self, start_sec, end_sec, text):
        self.start_sec = start_sec
        self.end_sec = end_sec
        self.text = text


def test_format_timestamp_srt():
    result = format_timestamp(65.5)

    assert result == "00:01:05,500"


def test_format_timestamp_vtt():
    result = format_timestamp(65.5, ".")

    assert result == "00:01:05.500"


def test_format_timestamp_with_hours():
    result = format_timestamp(3661.25)

    assert result == "01:01:01,250"


def test_generate_srt():
    segments = [
        MockSegment(1.0, 3.5, "Hello and welcome."),
        MockSegment(4.0, 6.0, "Welcome to VoiceNote."),
    ]

    result = generate_srt(segments)

    expected = (
        "1\n"
        "00:00:01,000 --> 00:00:03,500\n"
        "Hello and welcome.\n\n"
        "2\n"
        "00:00:04,000 --> 00:00:06,000\n"
        "Welcome to VoiceNote."
    )

    assert result == expected


def test_generate_vtt():
    segments = [
        MockSegment(1.0, 3.5, "Hello and welcome."),
        MockSegment(4.0, 6.0, "Welcome to VoiceNote."),
    ]

    result = generate_vtt(segments)

    expected = (
        "WEBVTT\n\n"
        "00:00:01.000 --> 00:00:03.500\n"
        "Hello and welcome.\n\n"
        "00:00:04.000 --> 00:00:06.000\n"
        "Welcome to VoiceNote."
    )

    assert result == expected


def test_generate_srt_with_empty_segments():
    result = generate_srt([])

    assert result == ""


def test_generate_vtt_with_empty_segments():
    result = generate_vtt([])

    assert result == "WEBVTT"