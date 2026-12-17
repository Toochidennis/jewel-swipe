/**
 * @prismline/game-contracts — the shared language between the engine and its clients.
 *
 * Contract 1.0.0 (frozen at Gate 3, ADR-0017): types, constants, canonical serialization,
 * state checksum and runtime validators. Semantics: docs/prismline/contracts/CONTRACT_V0.md.
 */
export * from './types';
export * from './constants';
export { canonicalJson, ContractError } from './canonical-json';
export { fnv1a32, stateChecksum } from './checksum';
export {
  validateCommand,
  validateEvent,
  validateFixture,
  validateGameState,
  validateRowDefinition,
  validateReviveTranscript,
  validateRunStart,
  validateTranscript,
} from './validate';
