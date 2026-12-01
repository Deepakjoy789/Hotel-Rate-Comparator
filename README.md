# StayPulse — Hotel Rate Comparator (Temporal.io + TypeScript)

A full-stack Hotel Rate Comparator built with **React, TypeScript, Vite, Express.js, and Temporal.io Workflows**. It queries two independent hotel supplier APIs in parallel, applies resilient retry policies, enforces a 5-second supplier response SLA using Temporal `CancellationScope`s and cancellation-aware activities, supports mid-flight user cancellation, and deterministically selects the cheapest available rate.

---

## 1. Project Overview

Travel metasearch systems must aggregate pricing across multiple third-party suppliers that exhibit varying latencies, transient errors, and partial inventory outages. **StayPulse** models each rate search as a durable, deterministic **Temporal workflow** (`hotelSearchWorkflow`) backed by cancellation-aware **Temporal activities** (`fetchSupplierARates` and `fetchSupplierBRates`) and an interactive dashboard with built-in QA supplier simulation controls.

---

## 2. Features

- **Parallel Supplier Orchestration:** Dispatches Supplier A and Supplier B rate lookups concurrently inside isolated Temporal `CancellationScope`s.
- **5-Second SLA & Slow-Activity Cancellation:** Waits up to 5 seconds for both suppliers; if one supplier responds with a usable result and the other exceeds 5 seconds, the workflow explicitly cancels the slow activity via `CancellationScope.cancel()` and returns the available result.
- **Resilient Retry Policy:** Automatically retries transient HTTP 5xx / network failures (demonstrating 2 failures followed by a 3rd-attempt success within the SLA) while rejecting non-retryable 4xx errors immediately.
- **Deterministic Comparison & Tie-Breaking:** Selects the lowest hotel rate across suppliers; when both suppliers return identical lowest prices, `SupplierA` is deterministically chosen.
- **Graceful Edge-Case Handling:** Handles partial failures, partial empty results, all-empty results (`"No hotels found"`), and total supplier outages (`FAILED` structured error).
- **Mid-Flight User Cancellation:** Exposes REST cancellation endpoints (`POST /api/search-hotels/:workflowId/cancel` and `DELETE /api/search-hotels/:workflowId`) plus HTTP disconnect propagation that cancel the running workflow and abort in-flight supplier HTTP requests.
- **Developer / QA Simulator Panel:** Non-production UI controls and `/api/simulation` endpoints to test normal, delayed, slow (`>5s`), flaky (`N` failures before success), empty, and HTTP 500 supplier behaviors independently.

---

## 3. Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Responsive CSS |
| **Backend API** | Node.js, Express 5, TypeScript, Zod |
| **Workflow Engine** | Temporal TypeScript SDK (`@temporalio/client`, `worker`, `workflow`, `activity`, `common`) `1.27.0` |
| **Testing** | Jest 29, `ts-jest`, `@temporalio/testing` (`TestWorkflowEnvironment` & `MockActivityEnvironment`), Supertest |
| **Infrastructure** | Docker, Docker Compose, Temporal Dev Server (`temporalio/temporal`) |
| **Code Quality** | ESLint 9, `typescript-eslint`, Prettier |

---

## 4. Architecture

The codebase uses an npm workspaces monorepo separating presentation (`frontend`), orchestration & HTTP APIs (`backend`), and automated test suites (`tests`):

- **Express Backend (`backend/src/server.ts`, `backend/src/app.ts`):**
  - Hosts REST search endpoints (`/api/search-hotels`, `/api/search-hotels/start`, `/api/search-hotels/:workflowId`, `/api/search-hotels/:workflowId/cancel`).
  - Hosts two independent mock supplier routers (`/supplierA/hotels`, `/supplierB/hotels`) with isolated in-memory `SupplierSimulationStore` instances.
  - Bridges HTTP requests to Temporal via `TemporalSearchService`.
- **Temporal Worker (`backend/src/temporal/worker.ts`):**
  - Polls the `hotel-rate-comparator` task queue.
  - Executes deterministic `hotelSearchWorkflow` inside Temporal's V8 isolate and executes HTTP-calling activities in Node.js.
- **React Dashboard (`frontend/src/`):**
  - Submits searches via `POST /api/search-hotels/start`, polls live workflow progress (`getSearchProgressQuery`) via `GET /api/search-hotels/:workflowId`, supports mid-flight cancellation, and renders best-rate and per-supplier comparison cards.

---

## 5. Architecture Diagram

```mermaid
flowchart LR
    U["User / Browser (React + Vite)"] -->|"POST /api/search-hotels/start\nGET /api/search-hotels/:id\nPOST /api/search-hotels/:id/cancel"| API["Express Backend API\n(:3001)"]
    U -.->|"QA Panel: POST /api/simulation"| API
    API -->|"Start / Query / Cancel Workflow"| TS["Temporal Server\n(:7233, UI :8233)"]
    TS <-->|"Poll Task Queue:\nhotel-rate-comparator"| WK["Temporal Worker\n(Workflow + Activities)"]
    WK -->|"Scope A: POST /supplierA/hotels\n(Heartbeat + AbortSignal)"| SA["Independent Mock\nSupplier A"]
    WK -->|"Scope B: POST /supplierB/hotels\n(Heartbeat + AbortSignal)"| SB["Independent Mock\nSupplier B"]
```

---

## 6. Folder Structure

```text
hotel-rate-comparator/
├── backend/
│   ├── src/
│   │   ├── api/
│   │   │   ├── errorHandler.ts
│   │   │   ├── searchRoutes.ts
│   │   │   ├── simulationRoutes.ts
│   │   │   └── validators.ts
│   │   ├── config/
│   │   │   ├── env.ts
│   │   │   └── logger.ts
│   │   ├── services/
│   │   │   ├── rateComparison.ts
│   │   │   └── temporalSearchService.ts
│   │   ├── suppliers/
│   │   │   ├── index.ts
│   │   │   ├── supplierA.ts
│   │   │   ├── supplierB.ts
│   │   │   └── supplierHelpers.ts
│   │   ├── temporal/
│   │   │   ├── activities/
│   │   │   │   └── supplierActivities.ts
│   │   │   ├── workflows/
│   │   │   │   ├── hotelSearchWorkflow.ts
│   │   │   │   └── index.ts
│   │   │   └── worker.ts
│   │   ├── types/
│   │   │   └── hotel.ts
│   │   ├── app.ts
│   │   └── server.ts
│   ├── Dockerfile
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── ComparisonResults.tsx
│   │   │   ├── DeveloperPanel.tsx
│   │   │   ├── Header.tsx
│   │   │   ├── SearchForm.tsx
│   │   │   └── SearchProgressBanner.tsx
│   │   ├── hooks/
│   │   │   ├── useHotelSearch.ts
│   │   │   └── useSupplierSimulation.ts
│   │   ├── pages/
│   │   │   └── DashboardPage.tsx
│   │   ├── services/
│   │   │   └── apiClient.ts
│   │   ├── styles/
│   │   │   └── app.css
│   │   ├── types/
│   │   │   └── hotel.ts
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── vite-env.d.ts
│   ├── Dockerfile
│   ├── index.html
│   ├── package.json
│   └── tsconfig.json
├── tests/
│   ├── integration/
│   │   ├── api.test.ts
│   │   ├── e2eTemporalApi.test.ts
│   │   └── suppliers.test.ts
│   ├── unit/
│   │   ├── rateComparison.test.ts
│   │   └── supplierActivities.test.ts
│   ├── workflow/
│   │   └── hotelSearchWorkflow.test.ts
│   ├── globalSetup.cjs
│   ├── globalTeardown.cjs
│   └── setupEnv.ts
├── docker-compose.yml
├── eslint.config.mjs
├── jest.config.cjs
├── package.json
├── tsconfig.base.json
├── tsconfig.test.json
├── .env.example
├── .gitignore
└── README.md
```

---

## 7. Prerequisites

- **Node.js** `>= 20.3.0` (verified on Node `v26.13.1`)
- **npm** `>= 10` (verified on npm `11.20.0`)
- **Docker** and **Docker Compose** (for running the containerized Temporal server or full Docker stack)

---

## 8. Installation Instructions

1. Clone or open the repository root and install workspace dependencies:

   ```bash
   npm install
   ```

2. Create your environment file from the template:

   ```bash
   cp .env.example .env
   ```

   *(On Windows PowerShell: `Copy-Item .env.example .env`)*

3. Build both workspaces (optional check before starting):

   ```bash
   npm run build
   ```

---

## 9. Environment Variables

Defined in [`.env.example`](file:///c:/Users/CSE/OneDrive/Desktop/hotel%20rate%20comparator/.env.example) and validated at startup by `backend/src/config/env.ts`:

| Variable | Default | Description |
| --- | --- | --- |
| `NODE_ENV` | `development` | Runtime environment (`development`, `test`, `production`) |
| `PORT` | `3001` | Express HTTP server port |
| `LOG_LEVEL` | `info` | Structured logger threshold (`debug`, `info`, `warn`, `error`) |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed CORS origin(s), comma-separated |
| `TEMPORAL_ADDRESS` | `localhost:7233` | Temporal gRPC server address |
| `TEMPORAL_NAMESPACE` | `default` | Temporal namespace |
| `TEMPORAL_TASK_QUEUE` | `hotel-rate-comparator` | Temporal task queue shared by backend and worker |
| `SUPPLIER_A_URL` | `http://localhost:3001/supplierA/hotels` | Supplier A HTTP endpoint |
| `SUPPLIER_B_URL` | `http://localhost:3001/supplierB/hotels` | Supplier B HTTP endpoint |
| `SUPPLIER_RESPONSE_DEADLINE_MS` | `5000` | Workflow supplier SLA deadline (ms) |
| `ACTIVITY_START_TO_CLOSE_TIMEOUT` | `15s` | Per-attempt activity execution timeout |
| `ACTIVITY_SCHEDULE_TO_CLOSE_TIMEOUT` | `25s` | Total activity timeout including retries |
| `ACTIVITY_HEARTBEAT_TIMEOUT` | `1500ms` | Activity heartbeat timeout |
| `ACTIVITY_MAX_ATTEMPTS` | `3` | Maximum retry attempts per supplier activity |
| `VITE_API_BASE_URL` | `http://localhost:3001` | Frontend API base URL |

---

## 10. How to Start Temporal

Start the local Temporal development server and Temporal Web UI (`http://localhost:8233`) using Docker Compose:

```bash
docker compose up -d temporal
```

*(Alternatively, start the entire containerized stack — Temporal, backend, worker, and frontend — with `docker compose up --build`.)*

---

## 11. How to Start the Worker

In a dedicated terminal (or together via `npm run dev`):

```bash
npm run dev:worker
```

For production builds (`npm run build` first):

```bash
npm --workspace=backend run worker:start
```

---

## 12. How to Start the Backend

In a dedicated terminal:

```bash
npm run dev:backend
```

For production builds:

```bash
npm --workspace=backend run start
```

---

## 13. How to Start the Frontend

In a dedicated terminal:

```bash
npm run dev:frontend
```

The React dashboard runs at `http://localhost:5173` (or run Temporal first and launch backend + worker + frontend concurrently with `npm run dev`).

---

## 14. How to Run Tests

Run the full Jest test suite (unit, Supertest integration, E2E Temporal API, and Temporal SDK workflow tests):

```bash
npm test
```

Run individual test layers:

```bash
npm run test:unit
npm run test:integration
npm run test:workflow
```

Run static checks and production builds:

```bash
npm run lint
npm run typecheck
npm run build
```

*(Note on Windows PowerShell: if script execution policy blocks `npm.ps1`, invoke `npm.cmd` instead of `npm`.)*

---

## 15. Explanation of Temporal Workflow Execution

`hotelSearchWorkflow` (`backend/src/temporal/workflows/hotelSearchWorkflow.ts`) is 100% deterministic — all HTTP I/O occurs strictly inside Temporal activities:

1. **Parallel Launch:** Creates two independent child `CancellationScope`s (`scopeA`, `scopeB`) and invokes `fetchSupplierARates` and `fetchSupplierBRates` concurrently.
2. **Deadline Timer:** Starts a third `deadlineScope` running `sleep(supplierDeadlineMs)` (default `5000` ms).
3. **Reactive Waiting:** Uses Temporal's `condition(() => (outcomeA !== null && outcomeB !== null) || deadlineExpired)`:
   - If **both suppliers settle before 5 seconds**, `condition()` resolves immediately, `deadlineScope.cancel()` aborts the timer cleanly, and `buildHotelSearchResult()` compares rates without waiting the remaining deadline.
   - If **the 5-second deadline expires** while one or both suppliers are still running, the workflow calls `scope.cancel()` on the slow supplier(s), waits via `Promise.allSettled` for cancellation completion, and proceeds immediately with any available result.
4. **Live Progress Query:** Exposes `getSearchProgressQuery` via `setHandler` so clients can poll real-time phase and per-supplier status (`pending`, `success`, `empty`, `timed_out`, `failed`, `cancelled`) without mutating workflow state.

---

## 16. Retry and Timeout Strategy

The activity proxy in `hotelSearchWorkflow.ts` is configured with:

- **`startToCloseTimeout: '15s'`**: Intentionally longer than the 5-second supplier SLA so that slow supplier requests (`>5s`) are cancelled explicitly by the workflow's `CancellationScope` rather than silently killed by a server-side attempt timeout before the workflow coordinates cancellation.
- **`scheduleToCloseTimeout: '25s'`**: Bounds total activity time across all retry attempts.
- **`heartbeatTimeout: '1500ms'`**: Detects crashed activity workers while allowing activities (heartbeating every `250ms`) to receive server cancellation signals promptly (~1.2s throttle window).
- **`retry` policy:**
  - `initialInterval: '500ms'`, `backoffCoefficient: 2`, `maximumInterval: '2s'`, `maximumAttempts: 3`.
  - When Supplier A fails twice (attempt 1 at `0s`, retry backoff `0.5s` -> attempt 2 at `0.5s`, retry backoff `1.0s` -> attempt 3 at `1.5s`), attempt 3 completes well within the 5-second SLA.
- **Non-retryable errors:** HTTP 4xx validation/client errors (except `408` and `429`) throw `ApplicationFailure.nonRetryable(..., 'NON_RETRYABLE_SUPPLIER_ERROR')` listed in `nonRetryableErrorTypes`, preventing futile retries.

---

## 17. Cancellation Implementation

Cancellation is propagated end-to-end across all three layers:

1. **Frontend / API -> Temporal:** Clicking **Cancel Search** calls `POST /api/search-hotels/:workflowId/cancel` (and synchronous `POST /api/search-hotels` listens to `res.on('close')` for client aborts), which calls `handle.cancel()` on the Temporal workflow handle.
2. **Workflow -> Child Scopes:** Cancelling the root workflow scope automatically propagates cancellation to `scopeA`, `scopeB`, and `deadlineScope`. Inside the `catch` block, `CancellationScope.nonCancellable(...)` awaits `Promise.allSettled([taskA, taskB, deadlineTask])` so activity cancellations complete cleanly before the workflow rethrows `CancelledFailure` and transitions to `CANCELLED`.
3. **Activity -> HTTP Request -> Mock Supplier:** `proxyActivities` sets `cancellationType: ActivityCancellationType.WAIT_CANCELLATION_COMPLETED`. Activities periodically call `Context.current().heartbeat(...)` so Temporal delivers cancellation to `Context.current().cancellationSignal`, which immediately aborts `fetch(..., { signal })`. On the supplier side, `waitWithDisconnect` listens to `res.on('close')` and clears its `setTimeout` immediately.

---

## 18. API Documentation

### `POST /api/search-hotels`
Synchronous search endpoint (starts workflow, waits for result, cancels workflow if HTTP client disconnects).

**Request:**
```json
{
  "city": "Bangalore",
  "checkIn": "2026-12-10",
  "checkOut": "2026-12-12"
}
```

**Response (`200 OK`):**
```json
{
  "workflowId": "hotel-search-...",
  "status": "COMPLETED",
  "city": "Bangalore",
  "checkIn": "2026-12-10",
  "checkOut": "2026-12-12",
  "bestHotel": {
    "hotelId": "supB-blr-01",
    "name": "ITC Gardenia Bengaluru",
    "price": 109,
    "currency": "USD",
    "rating": 4.8,
    "roomType": "Executive Club"
  },
  "price": 109,
  "supplier": "SupplierB",
  "message": "Best rate found via SupplierB",
  "suppliers": {
    "supplierA": { "supplier": "SupplierA", "status": "success", "hotels": [...], "cheapestHotel": {...}, "durationMs": 18 },
    "supplierB": { "supplier": "SupplierB", "status": "success", "hotels": [...], "cheapestHotel": {...}, "durationMs": 15 }
  },
  "totalDurationMs": 42
}
```

### Additional Comparator & Supplier Endpoints

| Method & Path | Description |
| --- | --- |
| `POST /api/search-hotels/start` | Starts workflow asynchronously and returns `202 { workflowId, status: "RUNNING" }` |
| `GET /api/search-hotels/:workflowId` | Queries live workflow progress or returns completed result |
| `POST /api/search-hotels/:workflowId/cancel` | Requests graceful Temporal workflow cancellation |
| `DELETE /api/search-hotels/:workflowId` | Alias to request graceful workflow cancellation |
| `GET /api/health` | Backend health and Temporal target configuration |
| `GET /api/simulation` | Inspects current Supplier A & B simulation configurations |
| `POST /api/simulation` | Updates Supplier A and/or Supplier B simulation behavior |
| `POST /api/simulation/reset` | Resets both suppliers to `normal` |
| `POST /supplierA/hotels` | Independent Supplier A rate endpoint |
| `POST /supplierB/hotels` | Independent Supplier B rate endpoint |
| `GET/POST /supplierA/simulation` & `/reset` | Supplier A independent simulation control |
| `GET/POST /supplierB/simulation` & `/reset` | Supplier B independent simulation control |

---

## 19. Known Limitations and Assumptions

- **Assessment Scope & Unauthenticated Endpoints:** This is a local technical assessment application, not a production multi-tenant booking platform. Search, cancellation (`/api/search-hotels/:workflowId/cancel`), and QA simulator (`/api/simulation`, `/supplierA/simulation`, `/supplierB/simulation`) endpoints do not enforce authentication or per-user authorization; in production, cancellation would validate caller ownership/JWT claims and simulation routes would be disabled or restricted behind internal auth.
- **In-Memory Simulation State:** Mock supplier simulation configs and flaky attempt counters are stored in memory inside the backend process; restarting the backend resets simulation states to `normal`.
- **Single-Region Currency Assumption:** Sample supplier catalogs quote nightly rates in `USD` for deterministic direct price comparison without currency conversion.
- **Temporal Test Server vs. Docker Runtime:** Automated workflow and E2E tests execute against Temporal's ephemeral test server via `@temporalio/testing` (`TestWorkflowEnvironment`), while `docker-compose.yml` provides the full local Temporal server + UI (`temporalio/temporal:latest`) for interactive runtime execution.
