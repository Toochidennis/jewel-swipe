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
  try {
    return encode(value, new Set());
  } catch (error) {
    if (error instanceof ContractError) throw error;
    // e.g. RangeError from extreme nesting, TypeError from a revoked proxy
    throw new ContractError('canonicalJson: value could not be serialized');
  }
}

function encode(value: unknown, path: Set<object>): string {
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
      if (path.has(value)) throw new ContractError('canonicalJson: cyclic value');
      path.add(value);
      try {
        return Array.isArray(value) ? encodeArray(value, path) : encodeObject(value, path);
      } finally {
        path.delete(value);
      }
    }
    default:
      throw new ContractError(`canonicalJson: unsupported ${typeof value} value`);
  }
}

function encodeArray(value: unknown[], path: Set<object>): string {
  // An index loop, not every(): array methods skip holes.
  let dense = Object.keys(value).length === value.length;
  for (let i = 0; i < value.length; i++) if (!Object.hasOwn(value, i)) dense = false;
  if (!dense) {
    throw new ContractError('canonicalJson: sparse array or array with extra properties');
  }
  return `[${value.map((v) => encode(v, path)).join(',')}]`;
}

function encodeObject(value: object, path: Set<object>): string {
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    throw new ContractError('canonicalJson: only plain objects are allowed');
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${encode(record[k], path)}`).join(',')}}`;
}
