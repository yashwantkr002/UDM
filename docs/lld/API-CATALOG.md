# Logical API catalog (LLD-012 + API-ADD-001)
All routes below use /api/v1 prefix except health endpoints. 53 approved logical endpoints; implementation staged. Auth/owner checks on every protected route; operator/admin permission checks where applicable. Complete executable OpenAPI and Zod DTOs pending. IDs stable.

| ID | Method | Path |
|---|---|---|
| API-001 | POST | `/api/v1/inspections` |
| API-002 | GET | `/api/v1/inspections` |
| API-003 | GET | `/api/v1/inspections/:id` |
| API-004 | GET | `/api/v1/inspections/:id/media` |
| API-005 | GET | `/api/v1/inspections/:id/options` |
| API-006 | POST | `/api/v1/inspections/:id/refresh` |
| API-007 | POST | `/api/v1/downloads` |
| API-008 | GET | `/api/v1/downloads` |
| API-009 | GET | `/api/v1/downloads/:id` |
| API-010 | GET | `/api/v1/jobs` |
| API-011 | GET | `/api/v1/jobs/:id` |
| API-012 | GET | `/api/v1/jobs/:id/attempts` |
| API-013 | GET | `/api/v1/jobs/:id/events` |
| API-014 | GET | `/api/v1/jobs/:id/progress` |
| API-015 | POST | `/api/v1/jobs/:id/pause` |
| API-016 | POST | `/api/v1/jobs/:id/resume` |
| API-017 | POST | `/api/v1/jobs/:id/cancel` |
| API-018 | POST | `/api/v1/jobs/:id/retry` |
| API-019 | GET | `/api/v1/jobs/:id/event-stream` |
| API-020 | GET | `/api/v1/jobs/event-stream` |
| API-021 | GET | `/api/v1/assets` |
| API-022 | GET | `/api/v1/assets/:id` |
| API-023 | HEAD | `/api/v1/assets/:id/content` |
| API-024 | GET | `/api/v1/assets/:id/content` |
| API-025 | POST | `/api/v1/assets/:id/deliveries` |
| API-026 | GET | `/api/v1/deliveries/:id` |
| API-027 | POST | `/api/v1/deliveries/:id/confirm` |
| API-028 | POST | `/api/v1/deliveries/:id/cancel` |
| API-029 | DELETE | `/api/v1/assets/:id` |
| API-030 | GET | `/api/v1/extractors` |
| API-031 | GET | `/api/v1/extractors/:id` |
| API-032 | GET | `/api/v1/admin/extractors` |
| API-033 | PATCH | `/api/v1/admin/extractors/:id` |
| API-034 | GET | `/api/v1/admin/extractors/:id/history` |
| API-035 | GET | `/api/v1/admin/dead-letters` |
| API-036 | GET | `/api/v1/admin/audit-events` |
| API-037 | GET | `/health/live` |
| API-038 | GET | `/health/ready` |
| API-039 | GET | `/api/v1/system` |
| API-040 | GET | `/api/v1/system/capabilities` |
| API-041 | POST | `/api/v1/auth/register` |
| API-042 | POST | `/api/v1/auth/login` |
| API-043 | POST | `/api/v1/auth/logout` |
| API-044 | POST | `/api/v1/auth/refresh` |
| API-045 | GET | `/api/v1/auth/me` |
| API-046 | GET | `/api/v1/auth/sessions` |
| API-047 | DELETE | `/api/v1/auth/sessions/:id` |
| API-048 | POST | `/api/v1/auth/logout-all` |
| API-049 | POST | `/api/v1/auth/password/change` |
| API-050 | POST | `/api/v1/auth/password/forgot` |
| API-051 | POST | `/api/v1/auth/password/reset` |
| API-052 | POST | `/api/v1/auth/email/verify` |
| API-053 | POST | `/api/v1/auth/email/resend` |

## Cross-cutting contracts
- Create inspection {url} and download {inspectionId, optionId, optional sanitized filename} return 202 and job ID. Backend builds plans; never accept upstream URL/credentials as a download option. Refresh creates a new snapshot.
- JSON success {success:true,data,meta:{requestId,timestamp}}; failure {success:false,error:{code,message,retryable,details?},meta}. Binary streams and SSE have specific representations; HEAD, 204 and 304 no body.
- Job DTO status/stage/version string, related inspection/output/parent, available actions, public error, times. Progress bytes/sizes decimal strings; unknown percent/ETA null, stage-specific.
- Mutating commands require owner+operation scoped idempotency and request fingerprint (same key/same payload replay; different payload 409). Job controls and registry update require If-Match; stale 412, absent 428, invalid transition 409. Exact authorized replay before rechecking version. See CR-012 for endpoint-specific ambiguities.
- SSE per-job durable event ID/replay, transient progress throttled, owner stream snapshot recovery until durable owner cursor implemented. Cookie or authenticated fetch, no bearer in URL.
- Asset content is authorized immutable UDM representation: 200, single-range 206, 416 with Content-Range, HEAD metadata, expiry 410 for authorized known asset, concealed 404 for other owners, unavailable 503. Range/If-Range, strong ETag, safe content disposition and bounded streams. Server transfer is not proof of disk save. Explicit delivery records; cancellation and confirmation advisory. See CR-013 for delivery linking and lifetime.
- Default page 20/max100; owner/filter/sort bound opaque cursor; allowlisted filters; stable ordering.
- 400 malformed/shape; 401 missing/invalid auth; 403 forbidden; 404 concealed; 409 conflict; 410 expired; 412 version; 413 body too big; 415 content type; 416 range; 422 semantically invalid; 428 precondition; 429 limits; 500 internal; 502/503/504 dependency issues only as appropriate. Async execution failures reflected in job state, not retroactive HTTP failures.
- API additions (41–53) are authentication endpoints approved in LLD-013. Hosted MFA enrollment/recovery/provisioning and role administration endpoint decisions remain open; do not pretend included in 53.
