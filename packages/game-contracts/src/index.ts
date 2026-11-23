/**
 * @prismline/game-contracts — the shared language between the engine and its clients.
 *
 * Preliminary contract 0.2.1 (Gate 0, ADR-0004/ADR-0008): types, constants, canonical
 * serialization and runtime validators. Semantics: docs/prismline/contracts/CONTRACT_V0.md.
 */
export * from './types';
export * from './constants';
export { canonicalJson, ContractError } from './canonical-json';
export {
  validateCommand,
  validateEvent,
  validateFixture,
  validateGameState,
  validateRowDefinition,
  validateTranscript,
} from './validate';
