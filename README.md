# National Telesurgery Command Center (NTCC) — PoC

مركز القيادة الوطني للجراحة الروبوتية عن بعد — إثبات مفهوم

> **بيانات تجريبية — Synthetic data only.** Nothing in this repository is real patient, facility or device data.

NTCC is a proof of concept for a national command center that maps Saudi Arabia's robotic-surgery capacity, routes each patient to the best option (including remote robotic surgery), monitors telesurgery links live, and answers questions in Arabic through an assistant that also drives the map.

## Status

Planning. The full implementation plan is in [`docs/implementation-plan.md`](docs/implementation-plan.md) — 16 tasks, built in order, each with its files, interfaces, tests and acceptance criteria.

## Stack (planned)

- **Web:** Next.js (App Router), TypeScript, Tailwind, shadcn/ui, next-intl (Arabic RTL first), MapLibre GL JS, deck.gl, ECharts
- **API:** Python 3.12, FastAPI, SQLAlchemy 2, Alembic, Pydantic v2
- **Data:** PostgreSQL 16 + PostGIS + pgvector, deterministic seed (`--seed 2030`)
- **AI:** OpenAI-compatible LLM (self-hosted vLLM), bge-m3 + bge-reranker-v2-m3, faster-whisper
- **Ops:** Docker Compose, Caddy — runs fully offline

## Planned layout

```
apps/web      Next.js UI
apps/api      FastAPI service
data/         reference geography, docs corpus, eval set, tiles
scripts/      seed, ingest, eval, warmup
config/       ntcc.yaml (all thresholds and weights)
infra/        docker-compose, Caddyfile
docs/         plan, architecture, compliance, demo script
```
