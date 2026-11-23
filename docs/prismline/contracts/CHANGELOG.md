# @prismline/game-contracts — Contract Changelog

Every contract change is recorded here (ADR-0004). **BREAKING** marks changes that require consumers to change. The contract is preliminary (`0.x`) until it is frozen as `1.0.0` at Gate 3.

## 0.1.0 — Gate 0 (2026-11-23) — preliminary contract
- **BREAKING** (vs the foundation placeholder `0.0.0`): removed the generic `EngineCommand<T>` / `EngineEvent<T>` envelopes. Replaced by the typed `GameCommand` union and the `GameEvent` union. The event envelope now has `{type, turn, sequence, payload}`, where `sequence` is the 0-based position within a turn (it was a stream-wide position). No consumer used the removed types.
- Added the full type set for state, commands, results, events and fixtures (`CONTRACT_V0.md`).
- Added runtime validators, `canonicalJson`, `REJECTION_PRECEDENCE` and `rejectionStatus`.
- Added Gate 0 fixtures and exported them as `@prismline/game-contracts/fixtures/*`.

## 0.0.0 — Foundation (2026-11-23)
- Placeholder: `CONTRACTS_VERSION` and generic envelopes.
