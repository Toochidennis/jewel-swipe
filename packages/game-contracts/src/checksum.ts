/**
 * State checksum (07 Gate 3 "state checksums"; audit C-16): FNV-1a 32-bit over the UTF-8
 * bytes of the state's canonical JSON, as 8 lowercase hex digits. Pure TypeScript (no Node
 * `crypto`), so the engine, the UI and tools compute identical values. It detects
 * accidental divergence (replay, save/restore parity); it is not a security hash.
 */
import { canonicalJson } from './canonical-json';
import type { GameState } from './types';

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** FNV-1a 32 of a string's UTF-8 encoding. */
export function fnv1a32(text: string): number {
  let hash = FNV_OFFSET;
  const byte = (b: number) => {
    hash = Math.imul(hash ^ b, FNV_PRIME) >>> 0;
  };
  for (const char of text) {
    const cp = char.codePointAt(0) as number;
    if (cp < 0x80) byte(cp);
    else if (cp < 0x800) {
      byte(0xc0 | (cp >> 6));
      byte(0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      byte(0xe0 | (cp >> 12));
      byte(0x80 | ((cp >> 6) & 0x3f));
      byte(0x80 | (cp & 0x3f));
    } else {
      byte(0xf0 | (cp >> 18));
      byte(0x80 | ((cp >> 12) & 0x3f));
      byte(0x80 | ((cp >> 6) & 0x3f));
      byte(0x80 | (cp & 0x3f));
    }
  }
  return hash >>> 0;
}

export function stateChecksum(state: GameState): string {
  return fnv1a32(canonicalJson(state)).toString(16).padStart(8, '0');
}
