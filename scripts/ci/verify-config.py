#!/usr/bin/env python3
"""Check tracked credential filenames and statically validate the worker example."""

import json
import os
from pathlib import Path, PurePosixPath
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[2]
ENV_EXAMPLES = {"backend/.env.example", "mobile/.env.example"}
KEY_SUFFIXES = (".pem", ".key", ".p8", ".p12", ".pfx", ".jks", ".mobileprovision")
CREDENTIAL_NAMES = {".netrc", ".npmrc", "id_rsa", "id_dsa", "id_ecdsa", "id_ed25519", "settings.ini"}


def prohibited(path):
    file = PurePosixPath(path)
    name = file.name.lower()
    is_env = name == ".env" or name.endswith(".env") or name.startswith(".env.")
    return (
        (is_env and path not in ENV_EXAMPLES)
        or name.endswith(KEY_SUFFIXES)
        or name in CREDENTIAL_NAMES
        or any(component.lower() in {".aws", ".ssh"} for component in file.parts)
        or file.parts[:2] == (".vscode", "evidence")
    )


def verify_paths():
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).split(b"\0")
    matches = sorted({os.fsdecode(path) for path in tracked if path and prohibited(os.fsdecode(path))})
    if matches:
        # JSON escapes unusual filename characters rather than emitting workflow commands.
        for path in matches:
            print(f"Prohibited tracked credential filename {json.dumps(path)}", file=sys.stderr)
        raise SystemExit(1)

    samples = {
        b".env", b"backend/.env", b"mobile/.env", b"nested/.env.production",
        b".env.local", b"backend/.env.local", b"mobile/.env.production",
        b"backend/credentials.env", b"mobile/example.jks", b"mobile/example.pem",
        b".vscode/evidence/CB-OPS-001/synthetic-probe.json",
    }
    names = samples | {path.encode("ascii") for path in ENV_EXAMPLES}
    ignored = subprocess.check_output(
        ["git", "check-ignore", "--no-index", "-z", "--stdin"],
        input=b"\0".join(sorted(names)) + b"\0", cwd=ROOT,
    ).split(b"\0")
    if set(ignored) - {b""} != samples:
        raise SystemExit("Credential filename ignore rules or environment example exceptions changed.")
    print("Verified tracked credential filename policy and synthetic ignore-rule probes.")


def verify_worker(filename, probe):
    try:
        model = json.loads(filename.read_bytes())
    except (ValueError, OSError):
        raise SystemExit("The isolated worker renderer did not return a valid JSON model.") from None
    image = f"registry.example.invalid/chaadbaad-backend@sha256:{'a' * 64}"
    services = model.get("services", {})
    if set(services) != {"reset-email-worker"} or model.get("volumes"):
        raise SystemExit("The reset-email worker example must reuse existing infrastructure.")
    worker = services["reset-email-worker"]
    expected = {
        "image": image,
        "command": ["python", "manage.py", "dispatch_reset_email", "--watch"],
        "restart": "unless-stopped",
        "user": "10001:10001",
        "init": True,
        "read_only": True,
        "cap_drop": ["ALL"],
        "security_opt": ["no-new-privileges:true"],
        "tmpfs": ["/tmp:rw,nosuid,nodev,noexec,mode=1777"],
        "environment": {
            "DEBUG": "false",
            "ISOLATED_DEMO": "false",
            "PYTHONDONTWRITEBYTECODE": "1",
            "CB_CI_WORKER_PROBE": probe,
        },
    }
    for key, value in expected.items():
        if worker.get(key) != value:
            raise SystemExit(f"Unexpected reset-email worker {key} setting.")
    for key in ("ports", "privileged", "volumes", "volumes_from", "devices", "cap_add",
                "network_mode", "pid", "ipc", "use_api_socket", "build", "depends_on",
                "secrets", "configs", "entrypoint", "develop", "provider", "env_file"):
        if worker.get(key):
            raise SystemExit(f"Prohibited reset-email worker {key} setting.")
    if set(worker.get("networks", {})) != {"backend-existing"}:
        raise SystemExit("The reset-email worker must join only the existing backend network.")
    networks = model.get("networks", {})
    network = networks.get("backend-existing", {})
    if (set(networks) != {"backend-existing"} or network.get("name") != "synthetic-ci-backend"
            or network.get("external") is not True or network.get("driver") or network.get("ipam")):
        raise SystemExit("The reset-email worker must reuse the supplied backend network.")
    print("Verified reset-email worker Compose configuration with synthetic inputs.")


if __name__ == "__main__":
    if sys.argv[1:] == ["--paths-only"]:
        verify_paths()
    elif len(sys.argv) == 4 and sys.argv[1] == "--worker-model":
        verify_worker(Path(sys.argv[2]), sys.argv[3])
    else:
        raise SystemExit("Expected --paths-only or --worker-model FILE SYNTHETIC_MARKER.")
