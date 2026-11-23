/**
 * @prismline/game-contracts — the shared language between the engine and its clients.
 *
 * Foundation only: generic command/event envelopes. Game-specific commands, events
 * and data types are added from the Prismline master specification.
 */

export const CONTRACTS_VERSION = '0.0.0';

/** A request from a client (such as apps/web) for the engine to act. */
export interface EngineCommand<TType extends string = string, TPayload = unknown> {
  readonly type: TType;
  readonly payload: TPayload;
}

/** Something the engine reports. Clients render events; they never compute outcomes. */
export interface EngineEvent<TType extends string = string, TPayload = unknown> {
  readonly type: TType;
  /** Monotonic position of this event in the engine's event stream. */
  readonly sequence: number;
  readonly payload: TPayload;
}
