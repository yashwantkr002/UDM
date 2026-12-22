# UDM HLD v1.2 — consolidated architecture

Platform scope approved. Later LLD approvals establish technology categories and refine the earlier HLD (especially SSE replacing proposed WebSocket). Exact versions and provider choices are NOT verified. Modular monolith first; separately deployed API and logical worker roles from one codebase. First topology: single host with isolated processes and controlled local artifact workspace; distributed storage and standalone desktop provisioning require later gates.

## Components
```mermaid
flowchart TD
  Clients[Web/PWA · Electron · React Native] --> SDK[Shared public contracts and API client]
  SDK --> API[Express API]
  API --> Core[Application use cases and Job Management]
  Core --> DB[(PostgreSQL + Prisma)]
  DB --> Outbox[Transactional outbox]
  Outbox --> Q[Redis / BullMQ]
  Q --> W[Worker composition root]
  W --> Route[URL analyzer + explicit policy route]
  Route --> Reg[Registry: registered site]
  Route --> Direct[Direct Media Inspector: expressly permitted direct source]
  Reg --> EX[Dedicated site extractor]
  Direct --> Net
  Direct --> Media
  EX --> Net[Policy-controlled HTTP / Browser ports]
  EX --> Media[Media Format Engine]
  W --> DL[Download Engine]
  DL --> ST[(Verified artifact storage)]
  ST --> Proc[Local FFprobe / FFmpeg processor]
  Proc --> ST
  W --> DB
  API --> ST
  API --> Clients
```
ADR-001 locks the separate direct-media route: registered site outcomes are authoritative, no generic fallback, no disabled extractor bypass. Only explicitly permitted direct sources enter Direct Media Inspector. CR-002/007 govern exact destination/network contracts. Arrows describe runtime flow, not import permission. Core owns ports; adapters implement them. Each module owns data; no cross-module repository access. Composition roots assemble dependencies. Workers handle job scheduling and orchestration through core; none of the engines own job state. No remote website in Electron renderer.

## Stack baseline
| Category | Approved direction | Verification before use |
|---|---|---|
| Runtime | Node.js, TypeScript, npm Workspaces, Turborepo | Pin supported Node/TS/package manager versions and lockfile |
| API | Express, Zod, REST /api/v1, OpenAPI 3.1, SSE + polling | Validate schema generation, streaming and proxy behavior |
| Persistence | PostgreSQL, Prisma, Redis/BullMQ, filesystem adapter | Pin compatible versions; test real constraints, queue recovery |
| Browser | Playwright + Chromium adapters | Verify sandbox, restricted egress, permissions |
| Media | Own HTTP/stream transfer; FFprobe/FFmpeg offline processor | Verify binary provenance, capabilities, licensing |
| Web/PWA | React, TS, Vite, React Router, TanStack Query, Zustand, Tailwind, service worker | Verify versions, accessibility, caching, large downloads |
| Desktop | Electron + React; electron-builder; remote first | Verify signed builds, IPC/renderer boundaries, later local services |
| Mobile | React Native, TS, React Navigation, native transfer adapters; Community CLI proposed | Native spike; OS/device matrix; iOS macOS/Xcode build environment |
| Tests | Vitest, Jest native, Playwright, dependency-cruiser, k6, Maestro and approved security tooling | Pin compatible tools incrementally |

No numeric versions selected without compatibility checks. No new microservices required.

## Target monorepo
apps: web (PWA included), desktop, mobile, api, worker.
packages: contracts, core, extractor-sdk, extractors, browser-engine, network-engine, media-engine, download-engine, media-processor, storage, database, queue, api-client, security, logger, config; add client-core, platform-sdk, design-tokens, ui-web, ui-native. Root tests, scripts, .github, docs, base tsconfig and package.json. Introduce only needed packages per milestone.

## Security boundary
All external requests (including redirects, browser subresources, manifests and segments) use approved destination and authorization policies. No unrestricted network clients in extractors. Resource-limited sandboxed browser and isolated offline native media processor; no arbitrary command or path input. API derives identity server-side; SQL constraints protect relationships, not access on their own. Source credentials are internal, encrypted where persisted; client receives opaque options and authenticated UDM content paths. Fail closed when controls cannot be guaranteed.

## Execution and delivery
Inspection job yields immutable snapshot and valid options. Download job is independent; source-type-specific strategy produces verified artifacts, processor publishes a verified asset after validation and transactional fencing/ownership guards. PostgreSQL is durable truth; queue is at-least-once with outbox, recovery and idempotency. Output availability, server job completion and local save are independent. Browser cannot necessarily report disk-save success. Stage-specific progress never falsely implies completion.

## Quality attributes
Functional correctness, bounded transfer memory, worker quotas, source-independent download engine, independently testable extractors, backward-compatible API changes, durable recovery, restricted logs, verified media integrity, evidence-backed releases. Specific numeric limits and performance targets are provisional configurable values, not production measurements.
