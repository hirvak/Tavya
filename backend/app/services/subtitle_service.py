def format_timestamp(seconds: float, separator: str = ",") -> str:
    total_milliseconds = round(seconds * 1000)

    hours = total_milliseconds // 3_600_000
    minutes = (total_milliseconds % 3_600_000) // 60_000
    remaining_seconds = (total_milliseconds % 60_000) // 1000
    milliseconds = total_milliseconds % 1000

    return (
        f"{hours:02}:{minutes:02}:"
        f"{remaining_seconds:02}{separator}{milliseconds:03}"
    )



def generate_srt(segments) -> str:
    subtitle_entries = []

    for index, segment in enumerate(segments, start=1):
        start_time = format_timestamp(segment.start_sec, ",")
        end_time = format_timestamp(segment.end_sec, ",")

        entry = (
            f"{index}\n"
            f"{start_time} --> {end_time}\n"
            f"{segment.text.strip()}"
        )

        subtitle_entries.append(entry)

    return "\n\n".join(subtitle_entries)

def generate_vtt(segments) -> str:
    subtitle_entries = ["WEBVTT"]

    for segment in segments:
        start_time = format_timestamp(segment.start_sec, ".")
        end_time = format_timestamp(segment.end_sec, ".")

        entry = (
            f"{start_time} --> {end_time}\n"
            f"{segment.text.strip()}"
        )

        subtitle_entries.append(entry)

    return "\n\n".join(subtitle_entries)