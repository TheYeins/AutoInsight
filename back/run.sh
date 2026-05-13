#!/usr/bin/env bash
# Start the FastAPI server for local development.
# Usage:
#   cd /path/to/project-root
#   bash back/run.sh
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -d ".venv" ]; then
  python3 -m venv .venv
fi
source .venv/bin/activate

pip install -q --upgrade pip
pip install -q -r requirements.txt

exec uvicorn back.main:app --host 127.0.0.1 --port 8000 --reload
