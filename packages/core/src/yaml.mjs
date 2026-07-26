export function yamlScalar(value) {
  if (value === null || value === undefined) return '""';
  if (typeof value === "boolean" || typeof value === "number") {
    return String(value);
  }
  const text = String(value);
  if (/^[A-Za-z0-9_.:/@ -]+$/.test(text) && !text.includes(": ")) {
    return text;
  }
  return JSON.stringify(text);
}

export function toFrontmatter(record) {
  const lines = ["---"];
  for (const [key, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      lines.push(`${key}:`);
      for (const item of value) lines.push(`  - ${yamlScalar(item)}`);
    } else if (value && typeof value === "object") {
      lines.push(`${key}: ${JSON.stringify(value)}`);
    } else {
      lines.push(`${key}: ${yamlScalar(value)}`);
    }
  }
  lines.push("---", "");
  return lines.join("\n");
}

function parseScalar(value) {
  const text = String(value).trim();
  if (!text) return "";
  if (text === "true") return true;
  if (text === "false") return false;
  if (text === "null") return null;
  if (/^-?\d+(?:\.\d+)?$/.test(text)) return Number(text);
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    try {
      return text.startsWith('"')
        ? JSON.parse(text)
        : text.slice(1, -1).replaceAll("''", "'");
    } catch {
      return text.slice(1, -1);
    }
  }
  if (
    (text.startsWith("[") && text.endsWith("]")) ||
    (text.startsWith("{") && text.endsWith("}"))
  ) {
    try {
      return JSON.parse(text);
    } catch {}
  }
  return text;
}

export function parseFrontmatter(markdown) {
  const match = String(markdown).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { attributes: {}, body: String(markdown) };
  const attributes = {};
  let listKey = null;
  for (const line of match[1].split(/\r?\n/)) {
    const listMatch = line.match(/^\s+-\s+(.+)$/);
    if (listMatch && listKey) {
      attributes[listKey].push(parseScalar(listMatch[1]));
      continue;
    }
    const keyMatch = line.match(/^([A-Za-z0-9_-]+):(?:\s*(.*))?$/);
    if (!keyMatch) continue;
    const [, key, raw = ""] = keyMatch;
    if (!raw.trim()) {
      attributes[key] = [];
      listKey = key;
    } else {
      attributes[key] = parseScalar(raw);
      listKey = null;
    }
  }
  return {
    attributes,
    body: String(markdown).slice(match[0].length),
    raw: match[0]
  };
}

export function updateFrontmatter(markdown, patch) {
  const parsed = parseFrontmatter(markdown);
  return `${toFrontmatter({ ...parsed.attributes, ...patch })}${parsed.body}`;
}
