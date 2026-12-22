# ADR-005 — Main branch merge protection

Status: Approved / Locked (policy), 2026-12-22 IST. Owner: UDM project owner. Explicit approval: approve the proposed main branch protection ruleset; proceed with configuration and verify before merging F01.

## F01-AD-004 — Approved policy

An active repository ruleset targets only `refs/heads/main`: require a pull request, require both Foundation matrix checks from GitHub Actions, require strict up-to-date base checks and resolved review threads, forbid force pushes and deletion, no bypass actors. Require zero independent approvals while this is a single-maintainer repository; owner-authorized review remains the project process, and independent reviewers can be added through a later decision. Preserve repository-enabled merge methods. No settings change outside the specified ruleset. Do not disable or bypass these checks for a merge. Direct feature pushes to main are prohibited.

Alternatives: unchecked direct main pushes or optional-only CI allow unverified integration; reject. Mandatory nonzero independent approvals now could block a single maintainer; revisit when team/reviewers exist. Merge normally through a verified PR; no release claim from branch protection alone. Later CI check names must remain stable or undergo an approved ruleset migration.

## Owner-supplied configuration evidence
- Ruleset ID `30202300`, name `UDM Main Protection`, enforcement `active`.
- Effective `main` rules retrieved by authenticated owner CLI: deletion, non_fast_forward, pull_request (zero approvals, required_review_thread_resolution true), required_status_checks (strict true, both `Foundation (ubuntu-24.04)` and `Foundation (windows-2025)`, integration_id 15368).
- Full owner-authenticated ruleset detail confirms only `refs/heads/main`, no exclusions, active enforcement, `bypass_actors: []` and `current_user_can_bypass: never`. Configuration evidence verified.
- Prior head `d42a0b1cca67a3e25e38e3931bcbe7ae959f147d` [CI run 51016899586](https://github.com/yashwantkr002/UDM/actions/runs/51016899586) passed both jobs. Verify policy-record head CI and current mergeability before merge.
- Owner authorized normal PR #1 merge after verified protection and final-head CI; the final CI and actual integration outcome are tracked on [PR #1](https://github.com/yashwantkr002/UDM/pull/1). F02 needs CR-002/007 approvals before dependent implementation. No change to 286 locked LLD decisions, 530 planned rules or regression catalog.

2026-12-22 (F01 merge protection verified in owner-authenticated CLI): full ruleset detail for ID 30202300 (`UDM Main Protection`) confirms repository source, branch target only `refs/heads/main`, empty exclude list, `enforcement: active`, `bypass_actors: []`, `current_user_can_bypass: never`; deletion/non-fast-forward rules, pull-request/thread-resolution requirements, zero independent approval count, and strict required Foundation checks with GitHub Actions integration ID 15368 match F01-AD-004. This closes the ruleset-configuration evidence gate using owner-provided authenticated output (connector does not independently expose settings). All 286 locked LLD decisions, 530 planned AR/VER pairs, 586 catalog entries and 46 scoped historical passes remain unchanged. Owner previously authorized normal merge after ruleset verification and green final head; no bypass or direct main push permitted. Actual integration result is recorded in GitHub PR #1; this record precedes integration and the final commit's CI. CR-002/007 still block dependent F02 implementation.
