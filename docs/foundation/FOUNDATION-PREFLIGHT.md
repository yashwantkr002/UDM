# F00 / F01 — repository foundation readiness
As of 2026-12-22 IST. PR identifiers are planning identifiers, not created remote PRs.
CR-001 is design-approved as ADR-001. F00 documentation and repository preparation can proceed; feature implementation cannot bypass the next applicable gate. A temporary local Git working copy is staged; the user's permanent Windows destination is approved as local Git at `D:\Projects\UDM`. Initial documentation commit and all 20 file paths verified on GitHub `main`: [`b00cdfed`](https://github.com/yashwantkr002/UDM/commit/b00cdfed655b40adb573441ee8f8f060f3212ecc). F00 repository baseline and F01.01 verified by remote commit evidence; local clean status and Git author configuration were not independently observed. F01.02 preflight started on `chore/f01-foundation`. The ZIP contains working-tree files, not .git metadata.

## Blocker ownership (earliest dependent phase)
19 open P0 and 8 open P1 = 27 open items. Each is listed once below; later dependencies remain in the main roadmap.
| Gate | Open CRs | Next action |
|---|---|---|
| F01 foundation | CR-018 P0, CR-023 P0 | Run compatibility spike and reconcile traceability. Start the spike without asserting approval or passing tests; close before foundation acceptance/merge. |
| F02 routing / security | CR-002 P0, CR-007 P0 | Approve routing/network and destination contracts; produce controlled deny-path evidence before claiming usable extraction. |
| F03 durable infrastructure | CR-003/004/005/010/011/012/015/025/027/028 P0 | Resolve exact contracts and schema, retention, lifecycle, transactions and authorization before dependent implementation. |
| F04 vertical slice | CR-006 P1, CR-008/009/013/026 P0, CR-017 P1 | Define format confidence, resume identity, publish/cleanup, delivery, processing and disk budgets; require fixture proof. |
| F05 supported site/media | CR-016 P1, CR-019 P0, CR-024 P1 | Approve supported parser subset, browser isolation and independent site certification. |
| F06 web | CR-014 P1 | SSE ownership, replay and reconnect. |
| F08 desktop | CR-021 P1 | Remote desktop vs separately approved local engine. |
| F09/F10 native | CR-020 P1 | Device capabilities and permission/lifecycle acceptance. |
| F11 release | CR-022 P1 | Define and measure performance targets using a stated environment. |

### F00 completion gate (PR-001)
- [x] Preserve all baseline IDs; approved CR-001 recorded, cross-doc consistency updated.
- [x] Establish proposed earliest-phase dependency gates, without approving remaining CRs.
- [x] Prepare repo-ready worktree with minimal Git hygiene files.
- [x] Establish a temporary Git index for review (local staging only).
- [x] Confirm actual repository destination: local Windows `D:\Projects\UDM`; initial `main` branch per confirmed foundation plan.
- [x] Initial baseline commit and 20 expected file paths verified on GitHub `main` (`b00cdfed`). Local identity configuration is not independently verified; no identity was invented.
- [x] Review CR-018/023 and record unresolved status/gates; user requested F01.01 start.
- [ ] Resolve CR-018/023 before F01 foundation acceptance/merge; neither is implicitly approved.

F00 and F01.01 repository baseline verified through initial remote commit. CR-018/023 remain OPEN as F01 acceptance blockers. F01.02 compatibility spike in progress. See [Windows setup](WINDOWS-REPOSITORY-SETUP.md).

### CR-018 — toolchain preflight (observations, not pins)
Current scratch host commands observed:
- Node `v24.24.0`; npm `11.21.3`; Git `2.56.1`.
- No globally accessible `tsc` on PATH; Docker, psql and redis-server commands not found on PATH.
- FFmpeg and ffprobe executables present; binaries and capabilities not qualified.
- No project dependency manifest or lockfile; no package installations or compatibility tests attempted.
Host versions are observations only, not mandatory production versions.

F01 must record supported runtime selection and exact tested npm/Turbo/TypeScript/test/architecture-tool versions, engine constraints, lockfile, clean `npm ci`, build/typecheck/lint/boundaries/unit gates on target development platform and CI. Record Windows/Linux differences before cross-platform claims. Database/Redis/worker integration proofs occur before F03 admission; media/browser/native version spikes must close before respective feature gate. Do not claim package version compatibility based on presence of executables.

### F01.02 — candidate evaluation (2026-12-22)
No exact package versions are locked. Node.js official release list shows 24 and 26 as LTS. Prefer the Node 24 LTS line as a conservative first candidate; if Windows already uses 26 LTS, compare via package engine metadata and actual same-version Windows/CI tests before a final decision. Do not infer target host versions from scratch host. TypeScript current download page reports 7.1; candidate selection must check compatibility with tooling and Node rather than automatically choosing latest. Turbo supports npm workspace/lockfile workflows and Windows/Linux binaries. Use project-local pinned TS and tooling, npm lockfile and clean install verification; global tools are not required.

Sources (checked 2026-12-22): [Node release status](https://nodejs.org/en/about/previous-releases), [TS installation](https://www.typescriptlang.org/download/), [Turborepo support policy](https://turborepo.dev/docs/support-policy), [npm ci](https://docs.npmjs.com/cli/v11/commands/npm-ci/).

Read-only Windows environment and candidate metadata collection (no install, no repo mutation):
```powershell
Set-Location -LiteralPath 'D:\Projects\UDM'
git status --short --branch
git rev-parse --show-toplevel
node --version
npm --version
git --version
node -p "process.platform + ' ' + process.arch"
foreach ($name in @('typescript','turbo','vitest','dependency-cruiser')) {
  Write-Host "=== $name ==="
  npm view "$name@latest" version engines peerDependencies --json --registry=https://registry.npmjs.org
}
```
Do not paste credentials or npm config. Metadata lists candidates, not test results. After collecting output, propose exact pins, matching @types/node, lint/format tool choices and support ranges; test a minimal workspace in an isolated branch via a real npm lockfile, clean install, build/typecheck/unit and dependency-boundary checks on Windows and CI. Resolve CR-023 separately before F01 acceptance. Main branch remains unchanged pending reviewed PR.

### F01.02 — registry metadata received (user Windows terminal, 2026-12-22)
The user ran the public-registry metadata query and supplied these exact candidates. **Candidate pins, not approved compatibility lock**:

| Package | Candidate version | Reported Node engine | Additional check |
|---|---|---|---|
| typescript | 7.1.2 | `>=16.20.0` | Native compiler binary, project typecheck, downstream API compatibility |
| turbo | 2.11.17 | Engine field not returned in the provided output | Verify exact binary execution, Windows and CI workspace task graph |
| vitest | 5.1.2 | `^22.12.0 || ^24.0.0 || >=26.0.0` | Vite peer `^6.4.0 || ^7.0.0 || ^8.0.0`; match `@types/node` with selected Node major |
| dependency-cruiser | 18.9.1 | `^22 || ^24 || >=26` | Verify actual TypeScript import graph, including deliberately forbidden dependency fixture |

Node 24 and 26 both satisfy the reported engines. This does not prove installability, Turbo engine/platform behavior, or TypeScript API integration. Upstream dependency-cruiser [FAQ](https://github.com/sverweij/dependency-cruiser/blob/main/doc/faq.md) explicitly documents TypeScript 7.1+ support and failure to use TypeScript 7.0's API; TypeScript 7 depends on platform-specific optional native binary packages. Preserve optional dependencies and verify actual graph extraction so a zero-violation result cannot mean an empty graph. [Vitest guide](https://vitest.dev/guide/) requires supported Node and Vite versions; resolve the actual Vite peer and compatible Node typings before pinning.

### F01.02 — target Windows runtime and provisional manifest (2026-12-22)
User-provided PowerShell observations: Node `v26.15.0`, npm `12.2.0`, Git `2.56.1.windows.2`, platform/arch `win32 x64`. Prefer this installed Node 26 LTS candidate rather than requiring a downgrade to 24. Node engine matches the supplied TypeScript/Vitest/dependency-cruiser metadata. npm can execute the metadata queries on the target host, but npm 12 lockfile / Turborepo compatibility is still untested.

Provisional manifest `package.json` committed to the draft branch at `27234c6d4c2d558a8e7ada13fc400876aa9206a6`. Exact engine candidates Node 26.15.0 / npm 12.2.0; root private version 0.0.0, npm workspaces `apps/*` and `packages/*`. Exact dev dependency candidates: TypeScript 7.1.2, turbo 2.11.17, vitest 5.1.2, dependency-cruiser 18.9.1, Vite 8.4.5, @types/node 26.6.12. Vite 8.4.5 matches Vitest's reported Vite ^8 peer range; Node type declarations match runtime major 26. Version publication sources: [Vite npm](https://www.npmjs.com/package/vite?activeTab=readme), [Node typings npm](https://www.npmjs.com/package/@types/node?activeTab=versions), [Vite 8 Node support](https://v8.vite.dev/guide/), [Turbo platform/package-manager support](https://turborepo.dev/docs/support-policy). This is candidate selection, not verified pin approval. At manifest creation this repo had no product code, workspace package implementations or lockfile; subsequent F01.03 entry records the reviewed baseline lock and the workspace changes.

Next: clean working tree, fetch/switch to draft branch, run actual `npm install` against public registry (no --force / --legacy-peer-deps / optional dependency omission), `npm run toolchain:versions` and `npm ls --depth=0`. Stop on engine/peer/lifecycle-script errors and review; no blanket bypass. Generate and review genuine package-lock.json from this manifest, commit only after install checks; then add real minimal workspace task and compiler/test/boundary fixtures, prove npm clean install and Turbo task graph including Windows and CI. CR-018 and CR-023 remain OPEN; no tool compatibility or rule test claimed passed.

### F01.03 — initial workspace linkage (2026-12-22)
Baseline lockfile pushed at commit `d3d95af3603943e535cb85ac15ed35ff3d022f72` and reviewed from GitHub: format 3, 136 package entries, all six direct pins and root engines/workspaces match the provisional manifest. Resolved HTTP URLs use registry.npmjs.org with integrity hashes; Windows and Linux x64 native binary entries exist. User's earlier Windows CLI versions matched all executable candidates (Node/npm/tsc/turbo/vitest/depcruise/vite) and listed the six exact direct dependencies. User reports the lockfile push done; final clean-install output was not independently provided. This is installation/lock evidence, not full compiler/build/CI compatibility. CR-018/023 remain OPEN.

F01.03 first two actual workspace package boundaries: `packages/contracts` / `@udm/contracts` and `packages/core` / `@udm/core`. Private 0.0.0 ESM manifests only; no feature implementations or export surface yet. Core declares exact local contracts version and contracts has no reverse dependency. Plain matching semver is used for npm workspaces; lockfile and installed symlink/junction are verified to prevent silent registry substitution. Remaining apps and packages introduced per milestone.

Root `npm run workspaces:verify` checks manifests, lockfile workspace entries, local links and declared dependency direction. Verifier passed positive synthetic fixture and rejected a deliberately nonlocal lock entry on Linux Node 24.24.0; this does not prove actual npm-generated Windows links. The previously verified lockfile predates these workspace manifests and must be regenerated by real npm install; do not fabricate or manually edit it. On Windows, fetch/pull draft branch cleanly, run npm install with public registry, npm ci, npm run workspaces:verify, npm ls --depth=0; review commit only regenerated package-lock.json and push to draft branch. Actual link evidence pending; do not close F01.03 until verified. Do not proceed to full source-import boundaries, Turbo task graph or TS build gates solely on local link validation. [npm workspace linking documentation](https://docs.npmjs.com/cli/using-npm/workspaces/).

### F01.03 — remote lockfile follow-up (2026-12-22)
User reported push completed after the Windows instructions. Independently reviewed commit `c57c05438defa24538071e863f53b6a6dc6934a3`: npm lockfile v3 contains both private 0.0.0 workspace packages, `node_modules/@udm/contracts` and `node_modules/@udm/core` entries with `link: true` and the expected `packages/*` destinations, with core depending on exact contracts 0.0.0. No new external dependencies were added by the workspace lock refresh. Remote lock gate verified; actual Windows clean install and installed-realpath verifier output is still pending, so F01.03 is not fully accepted.

### F01.04 — Turborepo task graph spike (2026-12-22)
Draft configuration and scripts added concurrently with the outstanding Windows link evidence; no task graph acceptance claimed. Initial real task `workspace:check` checks each scaffold manifest's directory, private ESM identity, version, and exact internal dependency direction (including prohibited internal dev/optional/peer entries). Core depends on the contracts task via `^workspace:check`. The shared root verifier is a global cache input; no task file outputs; local cache only via explicit `--cache=local:rw` on the root graph scripts. Installed-link checks stay independent and uncached. Full source imports, build/typecheck/test tasks and CI are deferred until executable sources are introduced; no empty build/test gates. [Turborepo configuration](https://turborepo.dev/docs/reference/configuration) and [run reference](https://turborepo.dev/docs/reference/run).
Scratch Linux Node 24.24.0 direct script execution passed both valid manifests and rejected a reverse peer dependency plus incorrect internal dependency version. Actual pinned Turborepo CLI graph/cache behavior and Windows execution not tested here.
Windows acceptance: pull draft branch with `git pull --ff-only origin chore/f01-foundation`; `npm ci --registry=https://registry.npmjs.org`; `npm run workspaces:verify`; `npm run graph:preview` (exactly two task IDs; core depends on contracts; no reverse edge); `npm run graph:verify` (initial cold run executes both tasks successfully); repeat `npm run graph:verify` (both local cache hits on unchanged inputs). Do not append `--force`: the pinned CLI rejects it in combination with the root script's `--cache=local:rw`. Confirm output and clean Git status. CR-018 and CR-023 remain open, PR stays draft; no product functionality or architecture rule test results are asserted.

### F01.03 acceptance / F01.04 Windows evidence (2026-12-22)
User-provided Windows terminal output at commit `6b8631e2cf15bec5688c26bab7a12177d3fbfc5f` confirms `npm ci --registry=https://registry.npmjs.org` added 86 packages, audited 89, and reported zero vulnerabilities at that time; this is not a comprehensive security audit. `npm run workspaces:verify` passed both lockfile/installed realpath links and dependency direction. F01.03 accepted on remote lock and actual Windows output. `git status --short --branch` reported a clean synchronized branch.
Pinned Turbo 2.11.17 `graph:preview` confirmed exactly two executable tasks, contracts with no dependencies and core depending on contracts; strict environment mode, root shared checker included in global cache inputs, initial cache status MISS for both. The supplied `--force` command failed because it conflicts with explicit `--cache`; corrected instructions above. Normal `npm run graph:verify` executed both tasks successfully in 3.002s, 2 successful / 0 cached, remote caching disabled. F01.04 runtime ordering/execution verified; repeat unchanged `npm run graph:verify` is still required to establish 2/2 local cache hits. No source-level, compiler, CI, or AR test acceptance claimed. CR-018/023 remain open.

### F01.05 — strict TypeScript architecture spike (2026-12-22)
Started on the draft branch at the user's request. F01.03 accepted; F01.04 graph execution passed, cache replay still pending (no user output supplied yet). This design uses one build orchestrator (Turbo), per-package `tsc --project` and `--noEmit`, not simultaneous TS project references or path aliases across package boundaries. Use ES2022, NodeNext ESM and platform-neutral shared source (`lib: [ES2022]`, `types: []`); future platform-specific packages may explicitly opt into their own libraries. Strict, exact optional properties, checked indexed access, no implicit override/returns, no unused declarations, consistent casing, verbatim type imports, isolated modules, no emit on error and library checking. Separate per-package src/dist, declaration and source maps; clean only package-local generated dist before a cold compiler build. No new dependencies or lockfile edits.
Both private packages expose only their root public import with generated `dist/index.d.ts` and `dist/index.js`. Core imports contracts by name, not source path. Foundation-only generic discriminated Result primitive and helpers in contracts are not an API/extractor DTO or a new wire contract. Core defines an injected Clock port and deterministic UTC string conversion with typed invalid-date result. These are preliminary implementation choices consistent with LLD-001-D04, LLD-002-D01/D02 and AR-014/015/481; no new locked decisions or whole-rule acceptance. Compiler policy and build tasks are checked in, with Turbo build dependency ordering (`^build`), distinct typecheck tasks requiring built dependency declarations, local-only cache, shared tsconfig as global cache input. Full source-level import graph enforcement, Vitest/CI and exact-version compatibility acceptance are still future F01 work. [TypeScript compiler options](https://www.typescriptlang.org/docs/handbook/compiler-options), [Turborepo internal packages](https://turborepo.dev/docs/core-concepts/internal-packages).
Scratch Linux Node 24.24.0: validated task/manifest structure and both workspace boundary checks; generated scratch runtime JavaScript by Node's native type stripping, NOT pinned `tsc`; verified runtime root exports, both Result branches, deterministic valid/invalid clock readings, and rejection of both deep imports. Native stripping does not typecheck or emit declarations. Compiler, type fixtures (negative expected diagnostics for wrong result/clock, explicit undefined, unchecked indexing, platform globals, internal imports), real package build output and actual pinned Turbo execution are unverified until Windows run. Do not claim compiler/runtime compatibility based on scratch.
Windows verification: `git pull --ff-only origin chore/f01-foundation`; `npm ci --registry=https://registry.npmjs.org`; `npm run workspaces:verify`; `npm run graph:verify` twice with unchanged inputs (2/2 tasks, second run 2/2 local cache hits; configuration change invalidates previous task hashes); `npm run build`; `npm run typecheck`; `npm run types:verify` (build, real TypeScript positive/negative type fixtures, actual compiled public runtime exports and negative deep imports); `git status --short --branch`. Stop at errors; no force, skip or manual lock changes. CR-018/023 remain open and PR remains draft.

### F01.05 — Windows type-fixture module-scope fix (2026-12-22)
User terminal at `02346ae` showed `npm run types:verify` replayed both successful workspace builds from local cache (2/2 hits, 88 ms, remote disabled). The subsequent `tsc --project tests/types/tsconfig.json` failed with nine TS1295/TS1287 errors because the root package has no ESM type and the fixture is outside the ESM workspace scopes. The runtime export check did not execute because of `&&`. Added `tests/types/package.json` with private/type module only; the test directory is not a workspace and dependency/lockfile contents are unchanged. Nearest package metadata establishes ESM for the `.ts` fixture under NodeNext (see [TypeScript module theory](https://www.typescriptlang.org/docs/handbook/modules/theory)); no strict flags, expected-error fixtures or checked production code changed. Re-run `npm run types:verify` after fast-forward pull. Actual post-fix compiler/runtime pass is pending. Build cache replay observed, but the F01.04 workspace:check replay output and standalone typecheck output are still not supplied. CR-018/023 remain open.

### F01.04 / F01.05 user-reported completion (2026-12-22)
Following the test-local ESM fix at `78a3f339631a9563e7d1ce1d330bd4894f9c8b2c`, user reported "pass" in response to the four requested commands (`types:verify`, `typecheck`, two `graph:verify` runs). Treat as user-reported passing acceptance to proceed, not independently captured terminal logs or exact workspace cache counts. Earlier output verified 2/2 build-cache hits independently from the pasted log. Keep detailed Windows verification reports and CI evidence required for F01/CR-018 closure.

### F01.06 — automated dependency boundary enforcement (2026-12-22)
Introduced real dependency-cruiser 18.9.1 source graph config with error rules for circular/unresolved dependencies, Node core APIs in the platform-neutral shared packages, contracts -> core and core -> contracts private source. Type-only imports included (`tsPreCompilationDeps`); explicit exports-aware ESM resolution against compiled package entrypoints. Actual build required before graph scan. Analyzer cache and known-violation suppression disabled. Supplemental graph policy checks original specifier and resolved path (normalizes workspace junctions): only relative own-source imports and exact core -> @udm/contracts public compiled root allowed; reject cross-package dist paths even if they resolve to an exported file, undeclared/external/platform imports, and incorrect resolution. This is deliberately scoped to the current contracts/core packages; new apps/packages fail the scope check until policies extend. Do not claim full program-wide static or runtime isolation.
Gate validates that every source is visited and the three real expected import/re-export edges are resolved; JSON report violations (not just CLI exit status) must be empty. Temporary negative fixtures under gitignored tmp are cleaned in finally; assert rule-specific failures for circular/unresolved/Node core/reverse type-only/private source edges and physical dist bypass. Fixture source stays out of production packages. No new dependency pins, no manual lockfile changes. Related locked decisions LLD-001-D02/D04, LLD-002-D01/D07, rule evidence scope AR-001/014/023/024; original AR statuses remain Planned until evidence gates close. [Rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md), [options reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md), [TypeScript 7 support FAQ](https://github.com/sverweij/dependency-cruiser/blob/main/doc/faq.md).
Scratch Node checks: both scripts syntax-checked; graph-policy test passed two allowed and six rejected synthetic edges (including workspace symlink, reverse, source bypass, dist bypass, Node core, unresolved and wrong target). Actual dependency-cruiser CLI was not installed in scratch, so real report extraction and native rule/negative fixture execution remain pending. Windows: pull fast-forward; run `npm run architecture:verify` (build then actual analyzer and negative fixtures), inspect output and `git status --short --branch`. Stop on errors and retain logs. F01.06 not accepted until real gate passes. CR-018/023 remain open; draft PR not ready to merge.

### CR-023 — traceability preflight
- Baseline 286 decision IDs and 530 continuous unique AR IDs; 530 planned verification rows.
- Arithmetic correction: eight API scenario groups total 75, not 76 (8+10+12+5+8+12+10+10).
- Original exact regression scenario mapping is not proven in reconstructed baseline. Do not manufacture historical case names or claim exact mapping. Recover it from source conversation if available, or seek explicit approval for a new versioned regression catalog retaining stable VER-AR-NNN identifiers.
- Add concrete test case IDs, decision-to-rule-to-test links and acceptance evidence as implemented. Verify stable identifiers and no duplicates. Original AR IDs remain intact.
CR-023 remains open until the catalog approach is approved and validated. No application test evidence exists.

## Planned first implementation PR (PR-002 / F01, F01.01 verified; F01.02 baseline evidence recorded; F01.03 accepted; F01.04/F01.05 user-reported pass; F01.06 boundary spike started)
1. Confirm toolchain candidate matrix and repo target; pin verified project versions.
2. Root package.json with private workspaces; npm lockfile and Turbo task graph.
3. Shared strict TypeScript configuration, minimal application/package boundaries; avoid creating unused feature skeletons merely to appear complete.
4. Lint, formatting, boundary enforcement and test runner (with actual scripts).
5. CI: clean install, typecheck, lint, build, unit and architecture tests; fail closed on violations. No secrets in committed files.
6. Record commands, actual test outputs and commit; do not start F02 until prerequisite ADRs and test gates are met.
