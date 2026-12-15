"""Small load test for the read endpoints, using only the standard library.

Run it against a local or staging copy, never against production:

    LOAD_USERNAME=<admin> LOAD_PASSWORD=<password> python loadtest/run.py \
        --base-url http://127.0.0.1:8000 --users 20 --seconds 15

It signs in once, then every simulated user repeatedly requests a rotating list of
administrator read endpoints. The report shows requests per second and latency
percentiles per endpoint; the exit code is 1 if any request failed or the p95
latency is above --max-p95-ms.
"""

import argparse
import json
import os
import statistics
import sys
import threading
import time
import urllib.error
import urllib.request
from collections import defaultdict

ENDPOINTS = [
    "/lockers?limit=50",
    "/students?limit=50",
    "/assignments?limit=50",
    "/repairs",
    "/notifications",
    "/admin/reports/summary",
    "/admin/reports/locations",
    "/admin/reports/trends",
]


def sign_in(base: str, username: str, password: str) -> str:
    request = urllib.request.Request(
        base + "/auth/login",
        data=json.dumps({"username": username, "password": password}).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.load(response)["access_token"]


def worker(base, token, deadline, offset, results, lock):
    index = offset
    while time.monotonic() < deadline:
        path = ENDPOINTS[index % len(ENDPOINTS)]
        index += 1
        request = urllib.request.Request(base + path, headers={"Authorization": f"Bearer {token}"})
        started = time.perf_counter()
        status = 0
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                response.read()
                status = response.status
        except urllib.error.HTTPError as error:
            status = error.code
        except OSError:
            status = 0
        elapsed = (time.perf_counter() - started) * 1000
        with lock:
            results[path].append((status, elapsed))


def percentile(values, share):
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(len(ordered) * share))]


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--base-url", required=True, help="for example http://127.0.0.1:8000")
    parser.add_argument("--api-prefix", default="/api/v1")
    parser.add_argument("--users", type=int, default=20)
    parser.add_argument("--seconds", type=int, default=15)
    parser.add_argument("--max-p95-ms", type=float, default=1000)
    args = parser.parse_args()
    username, password = os.getenv("LOAD_USERNAME"), os.getenv("LOAD_PASSWORD")
    if not username or not password:
        print("Set LOAD_USERNAME and LOAD_PASSWORD (an administrator account).", file=sys.stderr)
        return 2

    base = args.base_url.rstrip("/") + args.api_prefix
    token = sign_in(base, username, password)
    results, lock = defaultdict(list), threading.Lock()
    deadline = time.monotonic() + args.seconds
    threads = [
        threading.Thread(target=worker, args=(base, token, deadline, number, results, lock))
        for number in range(args.users)
    ]
    started = time.monotonic()
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    duration = time.monotonic() - started

    print(f"{args.users} users, {duration:.1f} s\n")
    print(
        f"{'endpoint':32} {'requests':>8} {'errors':>6} {'p50 ms':>8} {'p95 ms':>8} {'max ms':>8}"
    )
    total = errors = 0
    worst = 0.0
    for path in ENDPOINTS:
        rows = results.get(path, [])
        if not rows:
            continue
        times = [elapsed for _, elapsed in rows]
        failed = sum(1 for status, _ in rows if status != 200)
        total, errors = total + len(rows), errors + failed
        worst = max(worst, percentile(times, 0.95))
        print(
            f"{path:32} {len(rows):8} {failed:6} {statistics.median(times):8.1f} "
            f"{percentile(times, 0.95):8.1f} {max(times):8.1f}"
        )
    print(f"\ntotal {total} requests, {total / duration:.1f} req/s, {errors} errors")
    return 1 if errors or worst > args.max_p95_ms else 0


if __name__ == "__main__":
    sys.exit(main())
