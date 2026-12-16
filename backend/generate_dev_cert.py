"""
Local HTTPS self-signed certificate generator for SENTINEL AI.
Smartphones require HTTPS (secure context) to grant MediaDevices camera access
over a local Wi-Fi network.

Run:
    python3 backend/generate_dev_cert.py
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import ipaddress
from pathlib import Path
import socket


def get_lan_ip() -> str:
    """Detect primary LAN IP address without sending external traffic."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("10.255.255.255", 1))
        return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        sock.close()


def generate_self_signed_cert(out_dir: Path | None = None) -> tuple[Path, Path]:
    """Generate cert.pem and key.pem covering localhost and current LAN IP."""
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID

    cert_dir = out_dir or (Path(__file__).parent / "certs")
    cert_dir.mkdir(parents=True, exist_ok=True)
    cert_path = cert_dir / "cert.pem"
    key_path = cert_dir / "key.pem"

    lan_ip = get_lan_ip()
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    subject = issuer = x509.Name(
        [
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, "SENTINEL AI Local Dev"),
            x509.NameAttribute(NameOID.COMMON_NAME, lan_ip),
        ]
    )

    san_entries: list[x509.GeneralName] = [
        x509.DNSName("localhost"),
        x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
    ]
    try:
        ip_obj = ipaddress.ip_address(lan_ip)
        if lan_ip != "127.0.0.1":
            san_entries.append(x509.IPAddress(ip_obj))
    except ValueError:
        pass

    now = datetime.now(timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(days=30))
        .add_extension(x509.SubjectAlternativeName(san_entries), critical=False)
        .sign(key, hashes.SHA256())
    )

    key_path.write_bytes(
        key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.TraditionalOpenSSL,
            encryption_algorithm=serialization.NoEncryption(),
        )
    )
    cert_path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    return cert_path, key_path


if __name__ == "__main__":
    cert_file, key_file = generate_self_signed_cert()
    print(f"HTTPS сертификат үүслээ: {cert_file} ба {key_file}")
    print(f"Утаснаас хандах дотоод IP: https://{get_lan_ip()}:8000")
