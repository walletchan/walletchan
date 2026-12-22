/** Reduce displayed/signed typed data to fields present in its schema. */

export class InvalidArrayShape extends Error {}

type SanitizedTypes = Record<string, { name: string; type: string }[]>;

function sanitizeValueByType(
  value: any,
  typeName: string,
  types: SanitizedTypes,
): any {
  // The rightmost dimension is the outermost, e.g. T[][2] has two rows.
  const dimension = typeName.lastIndexOf("[");
  if (dimension !== -1) {
    const size = typeName.slice(dimension + 1, -1);
    if (!Array.isArray(value) || (size && value.length !== Number(size))) {
      throw new InvalidArrayShape("Invalid EIP-712 array shape");
    }
    const elementType = typeName.slice(0, dimension);
    return value.map((item) => sanitizeValueByType(item, elementType, types));
  }
  if (Array.isArray(value)) throw new InvalidArrayShape("Invalid EIP-712 array shape");
  if (value === null || value === undefined) return value;
  if (!Object.prototype.hasOwnProperty.call(types, typeName)) return value;
  if (typeof value !== "object") return value;

  const sanitized: Record<string, any> = Object.create(null);
  for (const field of types[typeName]) {
    if (Object.prototype.hasOwnProperty.call(value, field.name)) {
      sanitized[field.name] = sanitizeValueByType(
        value[field.name],
        field.type,
        types,
      );
    }
  }
  return sanitized;
}

export function sanitizeEip712TypedData(data: any): string {
  const types: SanitizedTypes = Object.create(null);
  for (const [typeName, fields] of Object.entries(data.types)) {
    types[typeName] = (fields as any[]).map((field) => ({
      name: field.name,
      type: field.type,
    }));
  }
  return JSON.stringify({
    types,
    domain: sanitizeValueByType(data.domain, "EIP712Domain", types),
    primaryType: data.primaryType,
    message: sanitizeValueByType(data.message, data.primaryType, types),
  });
}
