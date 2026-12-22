# F02.03 — Network destination policy

Status: F02.03a implementation candidate; F02.03b and real adapter gates pending. See locked ADR-006/007. This is a technical implementation of those approved decisions, not a new scope authorization.

## Package and dependency admission

- `@udm/network-engine` is private. Allowed dependencies are public root `@udm/contracts` and `@udm/core` (the latter declared for F02.03b). Shared packages cannot import engine packages. No extractor/SDK or application is introduced.
- Node types enabled in network-engine only. The single syntax-only Node import is `isIP` in ip-address.ts; raw socket/DNS/HTTP imports elsewhere denied by architecture gate. This is a static boundary, not a sandbox. No actual sockets or DNS queries in this phase.
- Tests exercise compiled exports; coverage includes every new source file and named forwarding barrel. Existing per-file floors and negative coverage controls retained.

## F02.03a offline policy

- `createAddressPolicy(deploymentDenyCidrs)` is composition-only trusted configuration, explicit array required (may be empty). Max 128 strict CIDRs, reject invalid network bits and malformed input. Extra blocks can only tighten the baseline; no exceptions. Snapshot ownership prevents later array mutations.
- Node's numeric syntax validation is followed by exact BigInt CIDR membership, not hostname pattern matching. Reject scoped or malformed addresses; parse valid IPv6 compression and embedded dotted tails to canonical full hextets. Deny all special-purpose IPv4 ranges from the reviewed IANA source, multicast/reserved prefixes, and special-purpose or unallocated IPv6. Ordinary RIR-allocated IPv6 ranges are a conservative classification snapshot, not a connectivity proof. All AAAA answers still fail closed until the actual transport family is qualified under ADR-007.
- `validateDnsAnswers` accepts plain own-data `{a, aaaa}` family outcomes (`{status:'answers',addresses:[...]}`, explicit `{status:'nodata'}`, or failure status). Missing family, empty positive answer, wrong family, failure, malformed record, denied address and unsupported IPv6 fail closed. The resolver adapter must separately establish NODATA semantics and complete fresh answers; this function does not perform DNS.
- Limit 64 distinct normalized addresses as locked in ADR-007. Additional raw count cap 256 to bound duplicates before classification; maximum raw or distinct cap breaches deny. Successful data is a frozen deterministic lexical IPv4 candidate list only, not a selected peer, grant, scope or proof of reachability. All errors fixed and nonretryable at this layer. Do not expose classifier outputs or DNS data in client/telemetry.
- The security boundary must additionally enforce authorized origin/resource and purpose, resolver authenticity and budgets, private connection grant and actual peer/TLS, redirect rules and deployment egress. F02.03b/F02.04/F05 gates remain mandatory.

## References reviewed 2026-12-22

- [IANA IPv4 special-purpose registry](https://www.iana.org/assignments/iana-ipv4-special-registry) (2026-12-08 snapshot)
- [IANA IPv6 special-purpose registry](https://www.iana.org/assignments/iana-ipv6-special-registry)
- [IANA IPv6 global unicast allocations](https://www.iana.org/assignments/ipv6-unicast-address-assignments) (2025-10-10 snapshot)
- [IANA IPv4 address space](https://www.iana.org/assignments/ipv4-address-space)
- [Node net.isIP](https://nodejs.org/api/net.html#netisipinput)
- [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)

Review registry snapshots before release and through security update process; a numeric candidate may still correspond to privately routed or organizationally reserved infrastructure. Deploy scoped deny ranges and independent egress control.

## Concrete regression scope

UDM-R1-F02-IP-001–010 and UDM-R1-F02-DNS-001–010 under F2-NET-002/003. Fixtures are synthetic numeric values and fake resolver result records; no live endpoints or actual socket. No full rule or production security promotion. CI evidence separately recorded.
