# Mini Crawler

Monorepo in `app/` con API, worker e frontend statico.

## Requisiti
- Docker + Docker Compose
- Node 20 + Yarn (per build locale del frontend)

## Config (opzionale)
Puoi creare un file `.env` partendo da `.env.example` per sovrascrivere i default:

```
cp .env.example .env
```

Imposta `OPENAI_API_KEY` (o lascia `OPENAI_MOCK=1` per evitare chiamate esterne).

## Variabili `.env`
- `PORT` (default `8080`)
- `MONGO_URI` (default `mongodb://mongo:27017/mini-crawler`)
- `RABBIT_URL` (default `amqp://rabbit:5672`)
- `OPENAI_API_KEY` (vuoto di default)
- `OPENAI_MODEL` (default `gpt-4.1-mini`)
- `OPENAI_MOCK` (default `1`)

## Avvio rapido
Dentro `app/`:

```
yarn build-frontend
docker compose up --build
```

API: `http://localhost:8080`
RabbitMQ UI: `http://localhost:15672` (guest/guest)

## Endpoint
- `POST /crawl` body: `{ "url": "https://example.com" }`
- `GET /crawl/:uid`
- `GET /healthz`

## Test end-to-end
Esegue lo stack, invia 3 URL (uno bloccato da robots.txt) e verifica l'idempotenza.

```
yarn test:e2e
```
