export const MAX_SKILL_INPUT_CHARS = 20_000;

/** Normalizes an optional JSON-schema-like input contract from a skill catalog. */
export function normalizeSkillInputSchema(schema) {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return null;
  const properties = schema.properties;
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) return null;
  const entries = Object.entries(properties);
  if (!entries.length || entries.length > 12) return null;
  const requiredNames = new Set(Array.isArray(schema.required) ? schema.required.filter((name) => typeof name === "string") : []);
  const fields = entries.flatMap(([name, definition]) => {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(name) || !definition || typeof definition !== "object") return [];
    const type = ["string", "number", "boolean"].includes(definition.type) ? definition.type : "string";
    const options = Array.isArray(definition.enum)
      ? definition.enum.filter((value) => typeof value === "string" && value.length <= 100).slice(0, 20)
      : [];
    return [{ name, label: typeof definition.title === "string" ? definition.title.slice(0, 80) : name, type,
      required: requiredNames.has(name), maxLength: Number.isInteger(definition.maxLength) ? Math.max(1, Math.min(20000, definition.maxLength)) : 20000,
      minimum: Number.isFinite(definition.minimum) ? definition.minimum : undefined,
      maximum: Number.isFinite(definition.maximum) ? definition.maximum : undefined,
      options }];
  });
  return fields.length ? fields : null;
}

export function buildSkillInputPayload(schema, values, freeform = "") {
  const fields = normalizeSkillInputSchema(schema);
  if (!fields) {
    const input = typeof freeform === "string" ? freeform.trim() : "";
    if (!input) return { ok: false, error: "Add an interview scenario or candidate response first." };
    if (input.length > MAX_SKILL_INPUT_CHARS) return { ok: false, error: "Skill input exceeds the 20000 character limit." };
    return { ok: true, input };
  }
  const payload = {};
  for (const field of fields) {
    const value = values?.[field.name];
    if (field.required && (value === undefined || value === null || String(value).trim() === "")) {
      return { ok: false, error: `${field.label} is required.` };
    }
    if (value === undefined || value === null || value === "") continue;
    if (field.type === "number") {
      const numeric = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(numeric)) return { ok: false, error: `${field.label} must be a valid number.` };
      if (field.minimum !== undefined && numeric < field.minimum) return { ok: false, error: `${field.label} must be at least ${field.minimum}.` };
      if (field.maximum !== undefined && numeric > field.maximum) return { ok: false, error: `${field.label} must be at most ${field.maximum}.` };
      payload[field.name] = numeric;
    } else if (field.type === "boolean") {
      payload[field.name] = value === true || value === "true";
    } else {
      const text = String(value).trim();
      if (text.length > field.maxLength) return { ok: false, error: `${field.label} exceeds its ${field.maxLength} character limit.` };
      if (field.options.length && !field.options.includes(text)) return { ok: false, error: `Choose a valid ${field.label.toLowerCase()}.` };
      payload[field.name] = text;
    }
  }
  const serialized = JSON.stringify(payload);
  if (serialized.length > MAX_SKILL_INPUT_CHARS) return { ok: false, error: "Combined skill input exceeds the 20000 character limit." };
  return { ok: true, input: payload };
}
