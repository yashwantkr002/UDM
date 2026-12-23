# Local crash-resume candidate — 2026-12-23 IST

Previous exact head `68b84f9` passed both required runners on
[CI 51362261208, attempt 2](https://github.com/yashwantkr002/UDM/actions/runs/51362261208).
The first Ubuntu run failed on the existing Chromium startup timeout and the unchanged
second run passed. This batch does not promote CR/AR/VER status or authorize release.

## Upgrade and start (no local Docker)

Stop all old UDM processes first. Keep the same native PostgreSQL/Redis configuration,
owner key and private spool directory. Do not move or delete existing files.

```powershell
git switch feat/f03-persistence-foundation
git pull --ff-only
npm ci
npm run local:start -- --migrate
psql -X -h 127.0.0.1 -U postgres -d udm_local -f infra/local/grant-runtime.sql
npm run local:start -- --durable
```

The fourth additive migration creates `local_worker_runs` and adds the encrypted
`checkpoint_envelope` field to existing artifacts. Existing rows and caps are
preserved. A database migrate user (not the runtime user) applies the migration;
the example administrator command above grants data-only privileges after migration for the default
local database/role; adapt the database, port and role to your existing configuration.
Ensure the existing runtime role has only the required DML permissions on the new
table (see [DURABLE-LOCAL.md](DURABLE-LOCAL.md)). Default `npm run local:start`
continues using the temporary preview and needs neither migration nor native services.

## Local ownership and bounded recovery

- A durable service registers a fresh worker ID, local PID and a fingerprint of
  the OS hostname/platform, canonical spool path and directory device/inode.
  The owner transaction serializes registration; a partial unique index prevents
  more than one active registered run per owner. A second live PID is rejected.
  A prior registered PID is retired only if the same local process namespace
  reports ESRCH for a signal-0 existence check, or after that service drains its
  own queue and reader handles and verifies it has no live DB leases.
  No public registration/retirement endpoints. A reused PID or permission error
  blocks registration rather than assuming that the old worker is dead.
- Before a subsequent range may start, the current worker syncs the accepted
  4 MiB interval to disk, then commits its encrypted offset, strong ETag and
  cumulative SHA-256 prefix hash under the current attempt/version/fence, plan
  ID/revision, expected byte count, digest and owner. Final chunks are independently
  verified; a last-interval crash may re-fetch the last range.
- The succeeding registered run recovers a stopped predecessor under the
  existing core abandon/retry budgets. Release the old execution charge; preserve
  the existing storage charge and checkpoint only if the immutable plan remains
  valid. Retry gets a new attempt/fence, with 5 s initial delay. Atomically rebind
  the existing charged storage reservation and staged artifact to the new
  attempt/fence via the composite foreign key; do not double-charge or reuse a
  live worker's file. Unknown/legacy workers still use conservative lease-loss
  handling; previous unproven-pending charges are not silently released.
- Verify the file identity, committed prefix hash and bounds before truncating
  uncommitted trailing bytes. Re-seed the rolling SHA-256 with the verified prefix.
  Continue with the original source authorization, If-Range strong ETag and
  exact byte offsets. A corrupt prefix, changed origin content, changed policy,
  weak validator or expired plan fails closed. The whole file must independently
  match the inspected SHA-256 before publication. The existing local delivery
  stream continues to require DB authorization and full disk verification.
- If a known stopped predecessor left no usable checkpoint, only its known-stopped
  partial artifact is reclaimed; retry starts from zero under the existing budgets.
  Retired worker history remains available. Completed/cancelled/failed outputs
  follow the existing cleanup, with encrypted checkpoint removal on publish/delete.

## Limits and non-goals

This is **single-machine, single-OS-process-namespace local durable recovery**.
The private spool and DB are trusted; the same local owner may not operate from
multiple hosts, containers, network/shared filesystems, or independently copied
databases. Do not change the directory identity or hostname while recovery is
pending. PID reuse can require the operator to stop the conflicting process or
restore the original environment; do not forcibly clear the registration.
Multi-process/distributed isolation, OS-level resource sandbox, power-loss/FS
durability qualification and independent same-account tamper resistance are
still open. Old pre-migration workers are not proven stopped by this registry.

The default in-memory preview, <=8 MiB direct resources and HLS/DASH processing
remain non-checkpointed; physical worker loss can retry from zero only when the
registered run is proven stopped. Graceful cancellation/stop is not user-facing
pause/resume. 32 MiB transfer/installation quota is unchanged. Inspection and
stream processing still use bounded buffers. Public site verification, broader
VOD variants, PWA/Electron/Android/iOS and signed packages remain pending.

## Qualification

Controlled tests exercise exact offset/validator continuation, uncommitted tail
truncation, corrupt prefix rejection and changed ETag. A hosted real PostgreSQL
+ Redis integration launches a separate worker process, checks its first interval
has been synced and committed, proves a concurrent successor is rejected, kills
the worker, registers a replacement, verifies the exact remaining ranges and full
output digest, then removes the artifact. The fixture exceeds half the storage
quota, so the retry cannot succeed by reserving the same full size twice.
The actual CI run at the candidate head is the authoritative pass/fail evidence.
