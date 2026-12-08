# RMS BMC

The repository is organized as a backend service, shared documentation, and web and mobile apps:

- `backend/` — FastAPI service, database migrations, and tests.
- `docs/` — project documentation.
- `frontend/` — Next.js application.
- `mobile/` — Next.js waiter tablet application.

## Run the backend

See [backend/README.md](backend/README.md) for PostgreSQL setup, environment variables, migrations, tests and Docker. Quick start:

```bash
cd backend
python -m venv .venv && .venv/Scripts/activate
pip install -r requirements.txt
cp .env.example .env            # set DB_PASSWORD and JWT_SECRET_KEY
python -m alembic upgrade head
python -m scripts.seed --demo --admin-password "<10+ characters>"
python -m uvicorn app.main:app --reload --port 8000
```

Or the whole stack with Docker from this folder: `docker compose --env-file backend/.env up -d --build` (configure `backend/.env` first; see `backend/.env.example`).
This builds and starts the web app at `http://localhost:3000` and mobile app at `http://localhost:3001` alongside the API.

Docs: [implementation plan](docs/IMPLEMENTATION_PLAN.md), [frontend integration](docs/FRONTEND_INTEGRATION.md), [requirements traceability](docs/TRACEABILITY.md).

## Run the frontend

```bash
cd frontend
npm ci
npm run dev
```
