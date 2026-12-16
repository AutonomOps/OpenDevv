/**
 * OpenDevv-v0/engine/json.ts
 *
 * Tolerant JSON extraction from model output. parseJSON() takes the first fenced block (or the text itself), finds
 * the outermost object and parses it. When that fails it runs repairJSON(), which fixes what models typically get
 * wrong in long answers: raw newlines and tabs inside strings, unescaped double quotes inside strings, trailing
 * commas, and output cut off by the token limit (open strings, arrays and objects are closed).
 */

/** Best-effort repair of almost-JSON. Returns a string that JSON.parse can usually read. */
export function repairJSON(src: string): string {
  let out = '';
  let inStr = false;
  let esc = false;
  const stack: string[] = [];
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (esc) { out += ch; esc = false; continue; }
      if (ch === '\\') { out += ch; esc = true; continue; }
      if (ch === '"') {
        // A quote ends the string only when structure follows; otherwise it is a quote inside the text.
        if (/^\s*([,}\]:]|$)/.test(src.slice(i + 1, i + 40))) { inStr = false; out += ch; }
        else out += '\\"';
        continue;
      }
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') { out += '\\r'; continue; }
      if (ch === '\t') { out += '\\t'; continue; }
      out += ch;
      continue;
    }
    if (ch === '"') { inStr = true; out += ch; continue; }
    if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
    else if (ch === '}' || ch === ']') stack.pop();
    out += ch;
  }
  if (inStr) out += '"';
  out = out.replace(/,\s*([}\]])/g, '$1').replace(/,\s*$/, '').replace(/:\s*$/, ': null');
  while (stack.length) out += stack.pop();
  return out;
}

export function parseJSON(text?: unknown): any {
  const s = String(text || '');
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)(?:```|$)/);
  const body = fence ? fence[1] : s;
  const i = body.indexOf('{');
  const j = body.lastIndexOf('}');
  if (i < 0) throw new Error('no JSON object found');
  try {
    if (j > i) return JSON.parse(body.slice(i, j + 1));
  } catch (first) {
    try {
      return JSON.parse(repairJSON(body.slice(i)));
    } catch {
      throw first;
    }
  }
  // No closing brace at all: the answer was cut off; repair closes what is open.
  return JSON.parse(repairJSON(body.slice(i)));
}

export const tryJSON = (s?: any) => {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
};
