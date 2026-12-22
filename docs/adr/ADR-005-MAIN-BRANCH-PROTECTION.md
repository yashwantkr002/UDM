# ADR-005 — Main branch merge protection

Status: Approved / Locked (policy), 2026-12-22 IST. Owner: UDM project owner. Explicit approval: approve the proposed main branch protection ruleset; proceed with configuration and verify before merging F01.

## F01-AD-004 — Approved policy

An active repository ruleset targets only `refs/heads/main`: require a pull request, require both Foundation matrix checks from GitHub Actions, require strict up-to-date base checks and resolved review threads, forbid force pushes and deletion, no bypass actors. Require zero independent approvals while this is a single-maintainer repository; owner-authorized review remains the project process, and independent reviewers can be added through a later decision. Preserve repository-enabled merge methods. No settings change outside the specified ruleset. Do not disable or bypass these checks for a merge. Direct feature pushes to main are prohibited.

Alternatives: unchecked direct main pushes or optional-only CI allow unverified integration; reject. Mandatory nonzero independent approvals now could block a single maintainer; revisit when team/reviewers exist. Merge normally through a verified PR; no release claim from branch protection alone. Later CI check names must remain stable or undergo an approved ruleset migration.

## Owner-supplied configuration evidence
- Ruleset ID `30202300`, name `UDM Main Protection`, enforcement `active`.
- Effective `main` rules retrieved by authenticated owner CLI: deletion, non_fast_forward, pull_request (zero approvals, required_review_thread_resolution true), required_status_checks (strict true, both `Foundation (ubuntu-24.04)` and `Foundation (windows-2025)`, integration_id 15368).
- Full ruleset detail and explicit empty bypass actor verification pending. No claim of complete enforcement verification until received.
- Prior head `d42a0b1cca67a3e25e38e3931bcbe7ae959f147d` [CI run 51016899586](https://github.com/yashwantkr002/UDM/actions/runs/51016899586) passed both jobs. Verify policy-record head CI and current mergeability before merge.
- Merge authorization is conditional on verified protection and final-head CI; PR #1 remains draft/unmerged. F02 needs CR-002/007 approvals before dependent implementation. No change to 286 locked LLD decisions, 530 planned rules or regression catalog.
