#!/usr/bin/env python3
"""
Script de pruebas de rendimiento y carga en producción (Portal de Transporte).
Ejecuta 100 peticiones a /api/v1/auth/login y 100 peticiones a /api/v1/clients.
Calcula métricas detalladas: min, max, avg, percentiles (p50, p90, p95, p99), RPS y códigos HTTP.
"""

import json
import math
import os
import sys
import time
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed

TARGET_HOST = os.environ.get("TARGET_HOST", "https://tallerprompting.vercel.app")
LOGIN_ENDPOINT = f"{TARGET_HOST}/api/v1/auth/login"
CATALOG_ENDPOINT = f"{TARGET_HOST}/api/v1/clients"

USERNAME = os.environ.get("TEST_USER", "AxelT")
PASSWORD = os.environ.get("TEST_PASSWORD", "Password@1234")
TOTAL_REQUESTS = int(os.environ.get("TOTAL_REQUESTS", "100"))
CONCURRENCY = int(os.environ.get("CONCURRENCY", "4"))

HEADERS_JSON = {
    "Content-Type": "application/json",
    "Accept": "application/json",
    "User-Agent": "PerformanceTest/1.0 (PortalTransporte-Audit)"
}

def percentile(data, p):
    if not data:
        return 0.0
    sorted_data = sorted(data)
    k = (len(sorted_data) - 1) * (p / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return sorted_data[int(k)]
    return sorted_data[int(f)] * (c - k) + sorted_data[int(c)] * (k - f)

def execute_request(url, method="GET", body=None, cookie=None):
    headers = dict(HEADERS_JSON)
    if cookie:
        headers["Cookie"] = cookie

    data_bytes = json.dumps(body).encode("utf-8") if body else None
    req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method)

    start_time = time.perf_counter()
    status_code = 0
    resp_cookie = None
    error_msg = None

    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            latency_ms = (time.perf_counter() - start_time) * 1000.0
            status_code = response.status
            set_cookie_header = response.headers.get("Set-Cookie")
            if set_cookie_header and "PORTAL_SESSION=" in set_cookie_header:
                for part in set_cookie_header.split(";"):
                    if part.strip().startswith("PORTAL_SESSION="):
                        resp_cookie = part.strip()
                        break
            return {
                "success": 200 <= status_code < 300,
                "status": status_code,
                "latency_ms": latency_ms,
                "cookie": resp_cookie,
                "error": None
            }
    except urllib.error.HTTPError as e:
        latency_ms = (time.perf_counter() - start_time) * 1000.0
        return {
            "success": False,
            "status": e.code,
            "latency_ms": latency_ms,
            "cookie": None,
            "error": f"HTTPError {e.code}"
        }
    except Exception as e:
        latency_ms = (time.perf_counter() - start_time) * 1000.0
        return {
            "success": False,
            "status": 0,
            "latency_ms": latency_ms,
            "cookie": None,
            "error": str(e)
        }

def run_suite(name, url, method="POST", body_gen=None, cookie=None, total=100, workers=4):
    print(f"\n=======================================================")
    print(f" Iniciando prueba: {name}")
    print(f" URL: {url} | Método: {method} | Total: {total} | Concurrencia: {workers}")
    print(f"=======================================================")

    results = []
    session_cookie = cookie
    start_total = time.perf_counter()

    with ThreadPoolExecutor(max_workers=workers) as executor:
        futures = []
        for i in range(total):
            b = body_gen() if body_gen else None
            futures.append(executor.submit(execute_request, url, method, b, session_cookie))

        completed_count = 0
        for f in as_completed(futures):
            res = f.result()
            results.append(res)
            if not session_cookie and res.get("cookie"):
                session_cookie = res["cookie"]
            completed_count += 1
            if completed_count % 20 == 0 or completed_count == total:
                print(f"  Progreso: {completed_count}/{total} peticiones completadas...")

    total_time_s = time.perf_counter() - start_total
    latencies = [r["latency_ms"] for r in results]
    successes = [r for r in results if r["success"]]
    status_counts = {}
    for r in results:
        status_counts[r["status"]] = status_counts.get(r["status"], 0) + 1

    avg_lat = sum(latencies) / len(latencies) if latencies else 0
    min_lat = min(latencies) if latencies else 0
    max_lat = max(latencies) if latencies else 0
    p50 = percentile(latencies, 50)
    p90 = percentile(latencies, 90)
    p95 = percentile(latencies, 95)
    p99 = percentile(latencies, 99)
    rps = total / total_time_s if total_time_s > 0 else 0

    stats = {
        "name": name,
        "total_requests": total,
        "concurrency": workers,
        "total_time_seconds": round(total_time_s, 2),
        "rps": round(rps, 2),
        "success_rate_pct": round((len(successes) / total) * 100.0, 2),
        "status_distribution": status_counts,
        "latency_min_ms": round(min_lat, 2),
        "latency_avg_ms": round(avg_lat, 2),
        "latency_max_ms": round(max_lat, 2),
        "p50_ms": round(p50, 2),
        "p90_ms": round(p90, 2),
        "p95_ms": round(p95, 2),
        "p99_ms": round(p99, 2),
        "captured_cookie": session_cookie
    }

    print(f"\n--- Resultados de {name} ---")
    print(f" Éxito: {stats['success_rate_pct']}% ({len(successes)}/{total})")
    print(f" Tiempo total: {stats['total_time_seconds']} s | Rendimiento: {stats['rps']} req/s")
    print(f" Códigos HTTP: {stats['status_distribution']}")
    print(f" Latencia: Min={stats['latency_min_ms']}ms | Promedio={stats['latency_avg_ms']}ms | Max={stats['latency_max_ms']}ms")
    print(f" Percentiles: p50={stats['p50_ms']}ms | p90={stats['p90_ms']}ms | p95={stats['p95_ms']}ms | p99={stats['p99_ms']}ms")

    return stats

def main():
    print(f"Iniciando evaluación de rendimiento en producción...")
    print(f"Host objetivo: {TARGET_HOST}")
    print(f"Usuario de prueba: {USERNAME}")

    # Fase 1: 100 peticiones a Login
    login_body_gen = lambda: {"identifier": USERNAME, "password": PASSWORD}
    login_stats = run_suite(
        name="100 Peticiones de Login (POST /api/v1/auth/login)",
        url=LOGIN_ENDPOINT,
        method="POST",
        body_gen=login_body_gen,
        cookie=None,
        total=TOTAL_REQUESTS,
        workers=CONCURRENCY
    )

    auth_cookie = login_stats["captured_cookie"]
    if not auth_cookie:
        print("ADVERTENCIA: No se capturó cookie en la prueba masiva. Intentando un login individual...")
        single_res = execute_request(LOGIN_ENDPOINT, method="POST", body={"identifier": USERNAME, "password": PASSWORD})
        auth_cookie = single_res.get("cookie")

    print(f"\nCookie de sesión para prueba de catálogo: {auth_cookie[:30] if auth_cookie else 'NINGUNA'}...")

    # Fase 2: 100 peticiones al Catálogo de Clientes
    catalog_stats = run_suite(
        name="100 Peticiones a Catálogo de Clientes (GET /api/v1/clients)",
        url=CATALOG_ENDPOINT,
        method="GET",
        body_gen=None,
        cookie=auth_cookie,
        total=TOTAL_REQUESTS,
        workers=CONCURRENCY
    )

    # Exportar resultados en JSON
    results_payload = {
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime()),
        "target_host": TARGET_HOST,
        "concurrency": CONCURRENCY,
        "total_requests_per_test": TOTAL_REQUESTS,
        "tests": [login_stats, catalog_stats]
    }

    report_json_path = "scripts/performance_results.json"
    with open(report_json_path, "w", encoding="utf-8") as f:
        json.dump(results_payload, f, indent=2)

    print(f"\nResultados brutos exportados a: {report_json_path}")

if __name__ == "__main__":
    main()

