# Isolated Data Model POC frontend: Vite on :5180, proxying /api to the POC backend on :8010.
$wt = Resolve-Path "$PSScriptRoot\..\..\.."
$env:TURBO_EA_API_TARGET = "http://127.0.0.1:8010"
Set-Location "$wt\frontend"
npx vite --port 5180 --strictPort
