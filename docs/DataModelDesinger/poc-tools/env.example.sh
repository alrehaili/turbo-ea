# Isolated Data Model POC environment — never point this at a real instance.
# Usage (Git Bash, from the repository root on the DataModel branch):
#   source docs/DataModelDesinger/poc-tools/env.example.sh
# Credentials are synthetic and local-only; the cluster listens on 127.0.0.1:55432.
export WT="$(git rev-parse --show-toplevel)"
# Required when another checkout has an editable `app` install that would shadow this one.
export PYTHONPATH="$WT/backend"
export POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=55432 POSTGRES_USER=turboea_poc POSTGRES_PASSWORD=poc_local_only_pw
export POSTGRES_DB=turboea_poc TEST_POSTGRES_DB=turboea_poc_test POSTGRES_SSLMODE=disable
export SECRET_KEY=poc-isolated-secret-not-for-production-use-only
