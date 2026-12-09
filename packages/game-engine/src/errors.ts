/** The input state breaks the engine precondition (it doesn't satisfy validateGameState). */
export class EngineStateError extends Error {
  override readonly name = 'EngineStateError';
}
