"""Strict validation and SSRF protection for user-supplied Azure OpenAI endpoints."""

import ipaddress
import socket
from urllib.parse import urlsplit

_ALLOWED_AZURE_HOST_SUFFIXES = (
    ".openai.azure.com",
    ".cognitiveservices.azure.com",
    ".services.ai.azure.com",
    ".openai.azure.us",
    ".cognitiveservices.azure.us",
)

# Azure resource names are single-label DNS prefixes (letters, digits, hyphens).
_RESOURCE_LABEL_ALLOWED_CHARS = frozenset(
    "abcdefghijklmnopqrstuvwxyz0123456789-"
)


class EndpointValidationError(ValueError):
    """Raised when a user-supplied Azure OpenAI endpoint is invalid or unsafe."""


def _is_valid_azure_resource_hostname(hostname: str) -> bool:
    """Require a valid single-label resource name directly under an Azure OpenAI suffix."""
    lowered = hostname.rstrip(".").lower()
    if not lowered:
        return False

    # Reject IPv4/IPv6 literals outright.
    try:
        ipaddress.ip_address(lowered)
        return False
    except ValueError:
        pass

    for suffix in _ALLOWED_AZURE_HOST_SUFFIXES:
        if lowered.endswith(suffix):
            prefix = lowered[: -len(suffix)]
            if (
                not prefix
                or len(prefix) > 63
                or "." in prefix
                or prefix.startswith("-")
                or prefix.endswith("-")
            ):
                return False
            return all(ch in _RESOURCE_LABEL_ALLOWED_CHARS for ch in prefix)

    return False


def validate_azure_openai_endpoint(raw_endpoint: str) -> str:
    """
    Validate and normalize a user-supplied Azure OpenAI base endpoint.

    Allows only HTTPS URLs targeting legitimate Azure OpenAI / AI Services hosts
    without credentials, custom ports, query parameters, fragments, or arbitrary paths.
    """
    if not isinstance(raw_endpoint, str) or not raw_endpoint.strip():
        raise EndpointValidationError("Azure OpenAI endpoint is required.")

    candidate = raw_endpoint.strip()
    if any(ch.isspace() for ch in candidate):
        raise EndpointValidationError(
            "Azure OpenAI endpoint cannot contain whitespace."
        )

    try:
        parsed = urlsplit(candidate)
    except ValueError as exc:
        raise EndpointValidationError(
            "Azure OpenAI endpoint is not a valid URL."
        ) from exc

    if parsed.scheme.lower() != "https":
        raise EndpointValidationError(
            "Azure OpenAI endpoint must use HTTPS."
        )

    if parsed.username is not None or parsed.password is not None:
        raise EndpointValidationError(
            "Azure OpenAI endpoint must not contain embedded credentials."
        )

    if parsed.query or parsed.fragment:
        raise EndpointValidationError(
            "Azure OpenAI endpoint must not include query parameters or fragments."
        )

    try:
        port = parsed.port
    except ValueError as exc:
        raise EndpointValidationError(
            "Azure OpenAI endpoint has an invalid port."
        ) from exc

    if port is not None and port != 443:
        raise EndpointValidationError(
            "Azure OpenAI endpoint must use the default HTTPS port (443)."
        )

    hostname = (parsed.hostname or "").strip().lower()
    if not _is_valid_azure_resource_hostname(hostname):
        raise EndpointValidationError(
            "Endpoint must be a valid Azure OpenAI host "
            "(e.g. https://<resource-name>.openai.azure.com)."
        )

    normalized_path = (parsed.path or "").rstrip("/")
    if normalized_path not in {"", "/openai", "/openai/v1"}:
        raise EndpointValidationError(
            "Provide the base Azure OpenAI resource URL "
            "(e.g. https://<resource-name>.openai.azure.com) without subpaths."
        )

    return f"https://{hostname}"


def _is_public_routable_ip(raw_ip: str) -> bool:
    """Return True only when raw_ip is a globally routable public IP address."""
    cleaned_ip = raw_ip.split("%", 1)[0]
    try:
        ip_obj = ipaddress.ip_address(cleaned_ip)
    except ValueError:
        return False

    if (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
        or not ip_obj.is_global
    ):
        return False

    return True


def verify_endpoint_public_dns(
    endpoint: str,
    *,
    require_resolution: bool = False,
) -> str:
    """
    Validate endpoint syntax/host allowlist and ensure DNS does not resolve to
    private, loopback, link-local (IMDS), or non-public IP addresses.
    """
    normalized = validate_azure_openai_endpoint(endpoint)
    hostname = urlsplit(normalized).hostname
    assert hostname is not None

    try:
        addr_infos = socket.getaddrinfo(hostname, 443, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        if require_resolution:
            raise EndpointValidationError(
                "Could not resolve the Azure OpenAI endpoint hostname."
            ) from exc
        return normalized

    if not addr_infos:
        if require_resolution:
            raise EndpointValidationError(
                "Could not resolve the Azure OpenAI endpoint hostname."
            )
        return normalized

    for info in addr_infos:
        sockaddr = info[4]
        ip_str = sockaddr[0] if sockaddr else ""
        if not _is_public_routable_ip(ip_str):
            raise EndpointValidationError(
                "Azure OpenAI endpoint resolves to a blocked internal or private IP address."
            )

    return normalized
