from pprint import pprint

from app.services.azure_speech_service import transcribe_audio


if __name__ == "__main__":

    result = transcribe_audio(
        audio_file_path="gujarati_audio.wav",
        language=None,
    )

    print("\nFULL TRANSCRIPT:")
    print(result["full_text"])

    print("\nLANGUAGE:")
    print(result["language"])

    print("\nDETECTED LANGUAGES:")
    print(result["detected_languages"])

    print("\nTIMESTAMPED SEGMENTS:")
    pprint(result["segments"])