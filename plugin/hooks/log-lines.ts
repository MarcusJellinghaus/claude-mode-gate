/** The text that stands in for a masked secret. */
export const MASK = "***";

// A key name that marks its whole value as secret, whatever the value's type.
const SECRET_NAME = /(token|key|secret|password|passwd|authorization)/i;

// Every pattern stays linear on any input: the hooks mask whole commands, and a slow pattern would block them.
// An Authorization value runs to the end of the line or to a quote, so the scheme is masked with the credential.
const AUTHORIZATION = /(authorization\\?["']?\s*[:=]\s*\\?["']?)(?:[^\r\n"'\\]|\\(?!["']))+/gi;
// The lookbehind starts a match only at the start of a name and the lookahead finds the secret word once.
// The value: an existing mask (so a second pass changes nothing), an escaped quoted string, a quoted string, a bare word.
const SECRET_VALUE =
  /(?<![\w.-])(?=[\w.-]*(?:token|key|secret|password|passwd))([\w.-]+\\?["']?\s*[:=]\s*)(?:\*{3}|\\"(?:[^"\\]|\\\\\\"|\\(?!"))*(?:\\")?|\\'(?:[^'\\]|\\(?!'))*(?:\\')?|"(?:[^"\\]|\\[\s\S])*\\?"?|'[^']*'?|[^\s"',}]+)/gi;
// Runs last: run first, it would cut a password with an `@` in it short and leave its end readable.
const URL_CREDENTIALS = /(:\/\/)[^\s/?#"']+@/g;

/** Masks obvious secrets in one string: Authorization headers, *_TOKEN=, *_KEY=, *SECRET*=, *PASSWORD*= values and URL credentials. */
export function maskText(text: string): string {
  return text
    .replace(AUTHORIZATION, `$1${MASK}`)
    .replace(SECRET_VALUE, `$1${MASK}`)
    .replace(URL_CREDENTIALS, `$1${MASK}@`);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Masks every string inside a JSON value, and the whole value under a secret-named key (keys kept), so no logged field can be missed. */
export function maskDeep(value: unknown): unknown {
  if (typeof value === "string") return maskText(value);
  if (Array.isArray(value)) return value.map(maskDeep);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SECRET_NAME.test(key) ? MASK : maskDeep(item),
    ]),
  );
}

/** A value cut to max characters, noting its full length; shorter strings come back unchanged. */
export function cutText(text: string, max: number): string | { cut: string; length: number } {
  return text.length <= max ? text : { cut: text.slice(0, max), length: text.length };
}
