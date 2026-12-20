"""Authenticated encryption helpers for per-user Azure OpenAI credentials."""

import base64
import binascii
import os
import re

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.config import settings

_TOKEN_PREFIX = "v1:"
_NONCE_BYTES = 12
_KEY_BYTES = 32
_HEX_KEY_RE = re.compile(r"^[0-9a-fA-F]{64}$")


class EncryptionConfigError(RuntimeError):
    """Raised when BYOK server encryption key configuration is missing or invalid."""


class CredentialDecryptionError(RuntimeError):
    """Raised when stored BYOK credentials cannot be decrypted or fail authentication."""


def _decode_master_key(raw_key: str | None) -> bytes:
    """Validate and decode the 256-bit BYOK master encryption key (fail-closed)."""
    if not isinstance(raw_key, str) or not raw_key.strip():
        raise EncryptionConfigError(
            "AI_CREDENTIALS_ENCRYPTION_KEY is not configured."
        )

    cleaned = raw_key.strip()

    if _HEX_KEY_RE.fullmatch(cleaned):
        key_bytes = bytes.fromhex(cleaned)
    else:
        try:
            key_bytes = base64.urlsafe_b64decode(cleaned.encode("ascii"))
        except (binascii.Error, UnicodeEncodeError, ValueError) as exc:
            raise EncryptionConfigError(
                "AI_CREDENTIALS_ENCRYPTION_KEY must be a valid 32-byte hex or base64 key."
            ) from exc

    if len(key_bytes) != _KEY_BYTES:
        raise EncryptionConfigError(
            "AI_CREDENTIALS_ENCRYPTION_KEY must decode to exactly 32 bytes."
        )

    return key_bytes


def _build_aad(user_id: int) -> bytes:
    """Bind encrypted credentials to their owning user_id via AEAD associated data."""
    if isinstance(user_id, bool) or not isinstance(user_id, int) or user_id <= 0:
        raise ValueError("user_id must be a positive integer.")
    return f"tavya:user_ai_config:v1:{user_id}".encode("utf-8")


def encrypt_api_key(plaintext_api_key: str, *, user_id: int) -> str:
    """
    Encrypt an Azure OpenAI API key using AES-256-GCM bound to user_id.

    Fails closed if AI_CREDENTIALS_ENCRYPTION_KEY is missing or invalid and never
    returns or stores plaintext.
    """
    if not isinstance(plaintext_api_key, str) or not plaintext_api_key.strip():
        raise ValueError("API key cannot be empty.")

    cleaned_key = plaintext_api_key.strip()
    master_key = _decode_master_key(settings.AI_CREDENTIALS_ENCRYPTION_KEY)
    aad = _build_aad(user_id)
    nonce = os.urandom(_NONCE_BYTES)
    ciphertext = AESGCM(master_key).encrypt(
        nonce,
        cleaned_key.encode("utf-8"),
        aad,
    )
    encoded = base64.urlsafe_b64encode(nonce + ciphertext).decode("ascii")
    return f"{_TOKEN_PREFIX}{encoded}"


def decrypt_api_key(ciphertext_token: str, *, user_id: int) -> str:
    """
    Decrypt an AES-256-GCM encrypted API key token and verify user_id binding.
    """
    if (
        not isinstance(ciphertext_token, str)
        or not ciphertext_token.startswith(_TOKEN_PREFIX)
    ):
        raise CredentialDecryptionError(
            "Stored API credential format is invalid."
        )

    master_key = _decode_master_key(settings.AI_CREDENTIALS_ENCRYPTION_KEY)
    aad = _build_aad(user_id)
    encoded_payload = ciphertext_token[len(_TOKEN_PREFIX) :]

    try:
        raw_payload = base64.urlsafe_b64decode(encoded_payload.encode("ascii"))
    except (binascii.Error, UnicodeEncodeError, ValueError) as exc:
        raise CredentialDecryptionError(
            "Stored API credential payload is corrupted."
        ) from exc

    # Minimum AES-GCM payload = 12-byte nonce + >=1 byte ciphertext + 16-byte tag
    if len(raw_payload) < _NONCE_BYTES + 17:
        raise CredentialDecryptionError(
            "Stored API credential payload is truncated."
        )

    nonce = raw_payload[:_NONCE_BYTES]
    ciphertext = raw_payload[_NONCE_BYTES:]

    try:
        plaintext_bytes = AESGCM(master_key).decrypt(nonce, ciphertext, aad)
    except InvalidTag as exc:
        raise CredentialDecryptionError(
            "Stored API credential failed integrity verification."
        ) from exc

    try:
        plaintext = plaintext_bytes.decode("utf-8").strip()
    except UnicodeDecodeError as exc:
        raise CredentialDecryptionError(
            "Stored API credential contains invalid encoding."
        ) from exc

    if not plaintext:
        raise CredentialDecryptionError("Stored API credential is empty.")

    return plaintext


def extract_api_key_last4(api_key: str) -> str:
    """Return a short non-sensitive trailing suffix for masked UI display."""
    cleaned = api_key.strip()
    if len(cleaned) <= 4:
        return cleaned
    return cleaned[-4:]


def format_masked_api_key(last4: str | None) -> str | None:
    """Render a masked credential string suitable for API responses."""
    if not last4:
        return None
    cleaned = last4.strip()
    if not cleaned:
        return None
    return f"••••••••{cleaned}"
