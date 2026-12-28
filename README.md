# RMS BMC

The repository is organized as a backend service, shared documentation, and web and mobile apps:

- `backend/` — FastAPI service, database migrations, and tests.
- `docs/` — project documentation.
- `frontend/` — Next.js application.
- `mobile/` — Next.js tablet and phone app for staff: floor, orders, kitchen, door, deliveries (also for riders) and cash drawer.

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
This starts everything behind nginx, the only service with a published port:

| Address | Service |
|---|---|
| `http://localhost:8080/` | Web app |
| `http://localhost:8080/tablet` | Waiter tablet |
| `http://localhost:8080/api/v1` | API (including WebSocket) |

Change the port with `HTTP_PORT`. It listens on this computer only; set `HTTP_BIND=0.0.0.0` to let devices on the local network connect, and `PUBLIC_URL` to the address they open. Routing is in [nginx/default.conf](nginx/default.conf).

With `APP_ENV=development` the web sign-in page has demo quick-login buttons. They are left out of other builds; rebuild after changing it.

Docs: [implementation plan](docs/IMPLEMENTATION_PLAN.md), [frontend integration](docs/FRONTEND_INTEGRATION.md), [requirements traceability](docs/TRACEABILITY.md), [Telegram, Facebook and email setup](docs/ALERTS_AND_CHANNELS.md).

## Run the frontend

```bash
cd frontend
npm ci
npm run dev
```
