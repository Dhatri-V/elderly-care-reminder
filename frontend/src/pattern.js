// "1-0-1" / "½-0-1" / "1½-1-0" -> [morning, afternoon, night] tablets. Same rules as the backend.
function part(text) {
  const t = text.trim();
  if (t === "½") return 0.5;
  if (t.endsWith("½")) return t.length > 1 && /^\d+$/.test(t.slice(0, -1)) ? Number(t.slice(0, -1)) + 0.5 : NaN;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

// Returns { amounts } or { error } (an i18n key).
export function parsePattern(text) {
  const parts = (text ?? "").split("-");
  if (parts.length !== 3) return { error: "patternThree" };
  const amounts = parts.map(part);
  if (amounts.some((n) => Number.isNaN(n) || n < 0 || n > 10 || (n * 2) % 1 !== 0)) {
    return { error: "patternNumbers" };
  }
  if (amounts.every((n) => n === 0)) return { error: "patternZero" };
  return { amounts };
}
