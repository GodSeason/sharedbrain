const SECRET_PATTERNS = [
  {
    name: "private-key",
    regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g
  },
  {
    name: "openai-key",
    regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g
  },
  {
    name: "github-token",
    regex: /\b(?:ghp|github_pat)_[A-Za-z0-9_]{20,}\b/g
  },
  {
    name: "jwt",
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g
  },
  {
    name: "authorization",
    regex: /(authorization\s*[:=]\s*)(?:bearer\s+)?[^\s"'`]+/gi,
    replacement: "$1[REDACTED]"
  },
  {
    name: "environment-secret",
    regex:
      /^([ \t]*(?:export[ \t]+)?[A-Z][A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD)[ \t]*=[ \t]*).*$/gm,
    replacement: "$1[REDACTED]"
  },
  {
    name: "secret-assignment",
    regex:
      /((?:api[_-]?key|token|secret|password|passwd|private[_-]?key)[ \t]*[:=][ \t]*)("[^"]+"|'[^']+'|[^\s,;]+)/gi,
    replacement: "$1[REDACTED]"
  }
];

const CONCRETE_SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/,
  /\b(?:ghp|github_pat)_[A-Za-z0-9_]{20,}\b/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/
];

function isConcreteAssignment(value) {
  const normalized = value.trim().replace(/^["']|["']$/g, "");
  if (normalized.length < 8) return false;
  return !(
    normalized.startsWith("$") ||
    normalized.startsWith("<") ||
    normalized.startsWith("[") ||
    normalized.includes("${") ||
    /^(?:null|none|changeme|replace|example|placeholder)$/i.test(normalized) ||
    /^(?:your|sua|seu|my|test|demo|dummy|sample|example|placeholder|x{3,})[_-]/i.test(normalized) ||
    /os\.environ|process\.env|secretmanager|this\.config|config\./i.test(normalized)
  );
}

export function redactSecrets(value) {
  let text =
    typeof value === "string" ? value : JSON.stringify(value, null, 2);

  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(
      pattern.regex,
      pattern.replacement ?? `[REDACTED:${pattern.name}]`
    );
  }

  return text;
}

export function containsLikelySecret(value) {
  const text =
    typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return SECRET_PATTERNS.some((pattern) => {
    pattern.regex.lastIndex = 0;
    return pattern.regex.test(text);
  });
}

export function containsConcreteSecret(value) {
  const text =
    typeof value === "string" ? value : JSON.stringify(value, null, 2);
  if (CONCRETE_SECRET_PATTERNS.some((pattern) => pattern.test(text))) {
    return true;
  }

  const envAssignment =
    /^[ \t]*(?:export[ \t]+)?[A-Z][A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD)[ \t]*=[ \t]*(.*)$/gm;
  for (const match of text.matchAll(envAssignment)) {
    if (isConcreteAssignment(match[1])) return true;
  }

  const structuredAssignment =
    /^[ \t]*(?:api[_-]?key|token|secret|password|passwd|private[_-]?key)[ \t]*:[ \t]*(.*)$/gim;
  for (const match of text.matchAll(structuredAssignment)) {
    if (isConcreteAssignment(match[1])) return true;
  }
  return false;
}
