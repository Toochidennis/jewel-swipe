/** Thrown when a value cannot be represented in the contract's canonical form. */
export class ContractError extends Error {
  override readonly name = 'ContractError';
}

/**
 * Canonical JSON (02 R10 "consistent serialization"): object keys sorted by UTF-16 code
 * unit, no whitespace, safe integers only. Equal contract values serialize to identical
 * strings, so states and transcripts can be compared byte for byte.
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'string':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isSafeInteger(value)) {
        throw new ContractError(`canonicalJson: ${value} is not a safe integer`);
      }
      return String(value);
    case 'object': {
      if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
      const record = value as Record<string, unknown>;
      const keys = Object.keys(record).sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`).join(',')}}`;
    }
    default:
      throw new ContractError(`canonicalJson: unsupported ${typeof value} value`);
  }
}
