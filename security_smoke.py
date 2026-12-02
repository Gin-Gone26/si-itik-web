import urllib.error
import urllib.request


BASE_URL = "http://127.0.0.1:8000"
PROTECTED_ENDPOINTS = (
    "/api/auth/me",
    "/api/farm/summary",
    "/api/scans",
    "/api/reports/export?format=json",
)


def get_status(path: str, token: str = "") -> int:
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    request = urllib.request.Request(
        f"{BASE_URL}{path}",
        headers=headers,
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=5) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code
    except urllib.error.URLError as error:
        raise SystemExit(f"API lokal tidak dapat dijangkau: {error.reason}") from error


def check(path: str, label: str, expected: int, token: str = "") -> bool:
    actual = get_status(path, token)
    passed = actual == expected
    result = "PASS" if passed else "FAIL"
    print(f"{result} GET {path} ({label}): HTTP {actual}, expected {expected}")
    return passed


def main() -> int:
    failures = 0
    for path in PROTECTED_ENDPOINTS:
        failures += not check(path, "tanpa token", 401)
        failures += not check(path, "token palsu", 401, "invalid.local.smoke")

    failures += not check("/api/scan/symptoms", "endpoint publik", 200)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
