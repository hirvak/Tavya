"""Secure CLI utility to create or manage an initial VoiceNote ADMIN user.

Options and behavior:
  --email          Required target email address (trimmed and lowercased).
  --name           Display name (2-100 chars). Required when creating a new user;
                   ignored when updating an existing user.
  --promote        Grant the ADMIN role to an existing active user. Fails if the
                   user does not exist or is deactivated (unless --reactivate is
                   also specified). Never modifies the account's password.
  --reactivate     Explicitly reactivate an existing deactivated account. May be
                   combined with --promote, or used alone on an existing user.
  --reset-password Explicitly allow resetting an existing user's password
                   (provided via --password-env or interactive hidden prompt).
  --password-env   Read the password from an environment variable instead of
                   prompting interactively via getpass. Plaintext passwords are
                   never accepted as command-line arguments.

Usage examples (run from ``voicenote/backend``):
  python -m scripts.create_admin --email admin@example.com --name "Admin User"
  python -m scripts.create_admin --email admin@example.com --name "Admin User" --password-env ADMIN_BOOTSTRAP_PASSWORD
  python -m scripts.create_admin --email existing@example.com --promote
  python -m scripts.create_admin --email suspended@example.com --promote --reactivate
  python -m scripts.create_admin --email existing@example.com --promote --reset-password --password-env ADMIN_NEW_PASSWORD
"""

import argparse
import getpass
import os
import sys
from pathlib import Path

from pydantic import BaseModel, EmailStr, ValidationError
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.constants import ROLE_ADMIN  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db import SessionLocal  # noqa: E402
from app.models import User  # noqa: E402


class _EmailCheck(BaseModel):
    email: EmailStr


def _validate_email(raw_email: str) -> str:
    cleaned = raw_email.strip().lower()
    try:
        validated = _EmailCheck(email=cleaned)
    except ValidationError as exc:
        raise ValueError(f"Invalid email address: {raw_email}") from exc
    return str(validated.email).strip().lower()


def _validate_password(password: str) -> str:
    if len(password) < 8 or len(password) > 128:
        raise ValueError("Password must be between 8 and 128 characters.")
    return password


def _validate_name(name: str | None) -> str:
    cleaned = (name or "").strip()
    if len(cleaned) < 2 or len(cleaned) > 100:
        raise ValueError("Name must be between 2 and 100 characters.")
    return cleaned


def bootstrap_admin(
    db: Session,
    *,
    email: str,
    name: str | None = None,
    password: str | None = None,
    promote: bool = False,
    reactivate: bool = False,
    reset_password: bool = False,
) -> tuple[User, str]:
    """Create a new active ADMIN or safely update an existing user's admin access."""
    normalized_email = _validate_email(email)

    try:
        existing = (
            db.query(User)
            .filter(User.email == normalized_email)
            .populate_existing()
            .with_for_update()
            .first()
        )
    except SQLAlchemyError as exc:
        db.rollback()
        raise RuntimeError(
            "Database error while querying user account."
        ) from exc

    if existing is not None:
        if not (promote or reactivate or reset_password):
            db.rollback()
            raise ValueError(
                f"User '{normalized_email}' already exists. "
                "Re-run with --promote to grant ADMIN role."
            )

        if password is not None and not reset_password:
            db.rollback()
            raise ValueError(
                "Refusing to reset an existing user's password without --reset-password."
            )

        if not existing.is_active and not reactivate:
            db.rollback()
            raise ValueError(
                f"User '{normalized_email}' is deactivated. "
                "Re-run with --reactivate to reactivate this account."
            )

        actions: list[str] = []

        if reactivate and not existing.is_active:
            existing.is_active = True
            actions.append("reactivated")

        if promote and existing.role != ROLE_ADMIN:
            existing.role = ROLE_ADMIN
            actions.append("promoted")

        if reset_password:
            if password is None:
                db.rollback()
                raise ValueError(
                    "A password is required when --reset-password is specified."
                )
            existing.password_hash = hash_password(_validate_password(password))
            actions.append("password_reset")

        try:
            db.commit()
            db.refresh(existing)
        except SQLAlchemyError as exc:
            db.rollback()
            raise RuntimeError(
                "Database error while updating admin account."
            ) from exc

        action_label = "+".join(actions) if actions else "unchanged"
        return existing, action_label

    if promote or reactivate or reset_password:
        db.rollback()
        raise ValueError(
            f"User '{normalized_email}' does not exist; "
            "--promote, --reactivate, and --reset-password apply only to existing accounts."
        )

    if password is None:
        db.rollback()
        raise ValueError("A password is required when creating a new admin user.")

    validated_name = _validate_name(name)
    validated_password = _validate_password(password)

    new_admin = User(
        name=validated_name,
        email=normalized_email,
        password_hash=hash_password(validated_password),
        role=ROLE_ADMIN,
        is_active=True,
    )
    db.add(new_admin)

    try:
        db.commit()
        db.refresh(new_admin)
    except IntegrityError as exc:
        db.rollback()
        raise ValueError(
            f"User '{normalized_email}' already exists. "
            "Re-run with --promote to grant ADMIN role."
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise RuntimeError(
            "Database error while creating admin account."
        ) from exc

    return new_admin, "created"


def _read_password_from_args(args: argparse.Namespace) -> str | None:
    if args.password_env:
        env_value = os.environ.get(args.password_env)
        if not env_value:
            raise ValueError(
                f"Environment variable '{args.password_env}' is empty or not set."
            )
        return env_value

    modifying_existing = args.promote or args.reactivate
    if args.reset_password or not modifying_existing:
        first = getpass.getpass("Admin password (8-128 chars): ")
        confirm = getpass.getpass("Confirm admin password: ")
        if first != confirm:
            raise ValueError("Passwords do not match.")
        return first

    return None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Create or manage an initial VoiceNote ADMIN user.",
    )
    parser.add_argument(
        "--email",
        required=True,
        help="Target user email address.",
    )
    parser.add_argument(
        "--name",
        default=None,
        help="Display name (2-100 chars; required when creating a new admin user).",
    )
    parser.add_argument(
        "--promote",
        action="store_true",
        help="Promote an existing active user to ADMIN (does not reactivate or reset password).",
    )
    parser.add_argument(
        "--reactivate",
        action="store_true",
        help="Explicitly reactivate an existing deactivated account.",
    )
    parser.add_argument(
        "--reset-password",
        action="store_true",
        help="Explicitly reset an existing user's password (via --password-env or hidden prompt).",
    )
    parser.add_argument(
        "--password-env",
        default=None,
        help="Read password from the named environment variable instead of interactive prompt.",
    )

    args = parser.parse_args(argv)

    db = SessionLocal()
    try:
        password = _read_password_from_args(args)
        user, action = bootstrap_admin(
            db,
            email=args.email,
            name=args.name,
            password=password,
            promote=args.promote,
            reactivate=args.reactivate,
            reset_password=args.reset_password,
        )
        print(
            f"Admin account {action}: id={user.id}, "
            f"email={user.email}, role={user.role}, is_active={user.is_active}"
        )
        return 0
    except (ValueError, RuntimeError, SQLAlchemyError) as exc:
        db.rollback()
        message = (
            "Database operation failed while updating admin account."
            if isinstance(exc, SQLAlchemyError)
            else str(exc)
        )
        print(f"Error: {message}", file=sys.stderr)
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
