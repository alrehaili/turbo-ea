# Isolated Data Model POC backend: isolated cluster on 55432, API on :8010.
# Never points at the real instance (5432 / :8000).
$wt = Resolve-Path "$PSScriptRoot\..\..\.."
$env:PYTHONPATH = "$wt\backend"
$env:POSTGRES_HOST = "127.0.0.1"; $env:POSTGRES_PORT = "55432"
$env:POSTGRES_USER = "turboea_poc"; $env:POSTGRES_PASSWORD = "poc_local_only_pw"
$env:POSTGRES_DB = "turboea_poc"; $env:POSTGRES_SSLMODE = "disable"
$env:SECRET_KEY = "poc-isolated-secret-not-for-production-use-only"
$env:ALLOWED_ORIGINS = "http://localhost:5180"
$env:SEED_DEMO = "false"
Set-Location "$wt\backend"
python -m uvicorn app.main:app --host 127.0.0.1 --port 8010
