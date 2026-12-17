import pytest

from app.database import DEMO_PASSWORD
from app.security import hash_password, verify_password


def test_passwords_are_stored_as_scrypt_hashes() -> None:
    password_hash = hash_password(DEMO_PASSWORD)

    assert password_hash.startswith("scrypt$")
    assert password_hash != DEMO_PASSWORD
    assert verify_password(DEMO_PASSWORD, password_hash)
    assert not verify_password("incorrecta", password_hash)


@pytest.mark.parametrize(
    "password_hash",
    ["", "scrypt", "scrypt$abc", "scrypt$zz$00", "scrypt$00$zz", "scrypt$00$"],
)
def test_malformed_password_hash_is_rejected_without_error(password_hash: str) -> None:
    assert not verify_password(DEMO_PASSWORD, password_hash)


