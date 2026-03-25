# Design

## Overview
Il progetto e' una monorepo in `app/` con tre servizi:
- `api`: Express, espone `POST /crawl` e `GET /crawl/:uid`, serve anche il frontend statico.
- `worker`: consuma la coda RabbitMQ, fa lo screenshot con Playwright e chiede la descrizione UI/UX a OpenAI.
- `web`: Vue 3 + Vite, interfaccia semplice con validazione e polling.

## Decisioni chiave
- **Idempotenza** con lock TTL in Mongo (`CrawlLock`) per evitare duplicati ravvicinati.
- **Affidabilita'** con RabbitMQ + DLX e retry controllato (`x-attempts`) per errori temporanei.
- **Screenshot** lato worker con Playwright per ridurre accoppiamento API/worker e costi di esecuzione.
- **OpenAI mock** attivabile per eseguire lo stack senza chiamate esterne.

## Data model (Mongo)
- `Page`: `uid`, `url`, `status`, `description`, `image`, `errorMessage`, `tookMs`, `meta`.
- `CrawlLock`: `_id` = URL normalizzata, `uid`, `expiresAt` (TTL 5 minuti).

## Idempotenza
`POST /crawl` usa `CrawlLock` per garantire che richieste ravvicinate con la stessa URL
ritornino lo stesso `uid` per 5 minuti. Il TTL elimina automaticamente il lock scaduto.

## URL normalization
La URL viene normalizzata con `new URL()` e punycode del dominio, rimuovendo l'hash e
le porte di default. Sono ammessi solo `http`/`https`.

## Queue e retry
RabbitMQ usa:
- exchange `crawl`
- queue `crawl.requests` (DLX `crawl.dlx`)
- queue dead-letter `crawl.dead`

Il worker applica max 2 retry usando l'header `x-attempts`. In caso di errore finale,
il messaggio viene dead-lettered.

## Worker pipeline
1. Verifica robots.txt (se `User-agent: *` e `Disallow: /`, blocca).
2. Navigazione con Playwright e fallback `domcontentloaded`.
3. Screenshot JPEG (qualita' 50, full page).
4. Chiamata OpenAI (o mock) per descrizione UI/UX.
5. Persistenza in Mongo.

## Trade-off
- **TTL lock 5 minuti**: garantisce idempotenza a breve termine ma consente un nuovo job dopo la scadenza.
- **Parsing robots minimale**: supporta solo `User-agent: *` e `Disallow: /` (copre il requisito ma non tutte le regole reali).
- **Timeout hard**: evita job bloccati, ma puo' segnare errori su pagine lente.
- **Screenshot JPEG quality 50**: riduce payload e costi OpenAI ma perde dettaglio fine.

## Failure modes
- **Rabbit down**: `/healthz` segnala 503, ma un `/crawl` potrebbe fallire in publish.
- **OpenAI error**: job marcato `error` dopo i retry, messaggio in `errorMessage`.
- **Timeout Playwright**: retry limitati, poi `error`.
- **robots.txt disallow**: job chiuso con errore non retryable.

## OpenAI
- Usa `OPENAI_API_KEY`, `OPENAI_MODEL` e `OPENAI_MOCK`.
- In modalita' mock evita chiamate esterne e restituisce una descrizione fittizia.
