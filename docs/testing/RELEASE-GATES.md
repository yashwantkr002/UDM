# Release qualification
All gates initially NOT RUN.
1. Baseline/ADR review: affected P0 closed, P1 closed for affected features; rules and evidence mapping reviewed.
2. Build: reproducible lockfile, strict typecheck, lint, dependency-boundary, unit and contract suites.
3. Integration: migrations in clean database and upgrade path; queue/outbox/lease recovery; safe retries with bounded resources.
4. Security: no open critical/high findings, scoped authorization and revocation, network/process isolation evidence, path and secret safety; supported sites policy documented.
5. Media correctness: fixture integrity, output probe, recover from incomplete publication; never expose partial assets.
6. Platform acceptance: end-to-end actual file save and playback on claimed platforms; lifecycle and permission differences documented; unsupported capabilities honestly surfaced.
7. Operations: measured performance, storage reservations/cleanup, restore and rollback drills, logs/metrics redaction, dependency and distribution inventory.
8. Traceability: all in-scope rules marked verified with evidence or approved N/A. No passing test or coverage claim without a run.
