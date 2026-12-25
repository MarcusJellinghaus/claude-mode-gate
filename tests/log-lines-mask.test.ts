import { describe, expect, it } from "vitest";
import { cutText, MASK, maskDeep, maskText } from "../plugin/hooks/log-lines";

const r = String.raw;

const masked: [string, string][] = [
  ["Authorization: Bearer abc", "Authorization: ***"],
  ['curl -H "authorization: token x"', 'curl -H "authorization: ***"'],
  ["GITHUB_TOKEN=abc", "GITHUB_TOKEN=***"],
  ["API_KEY='a b'", "API_KEY=***"],
  ['DB_PASSWORD="x"', "DB_PASSWORD=***"],
  ["MY_SECRET=1", "MY_SECRET=***"],
  ["github_token=abc", "github_token=***"],
  ['{"Authorization":"Bearer x","api_key":"abc"}', '{"Authorization":"***","api_key":***}'],
];

const unchanged = ["git push", "keyboard", "Bash(npm run test:*)", "tokens.md"];

const unclosed: [string, string[]][] = [
  ['API_KEY="abc def', ["abc", "def"]],
  ["API_KEY='abc def", ["abc", "def"]],
  ['{"password":"abc def', ["abc", "def"]],
  [r`{\"password\":\"abc def`, ["abc", "def"]],
  ['API_KEY="abc\\', ["abc"]],
  ["API_KEY=abc\\", ["abc"]],
  ["Authorization: Bearer x\\", ["Bearer"]],
];

const escapedQuotes: [string, string][] = [
  [r`API_KEY="a\"b" npm test && ls`, r`API_KEY=*** npm test && ls`],
  [r`{"password":"a\"b","x":1}`, r`{"password":***,"x":1}`],
  [r`curl -d "{\"password\":\"hunter2\"}" u`, r`curl -d "{\"password\":***}" u`],
  [r`{\"password\":\"a\\\"b\",\"x\":1}`, r`{\"password\":***,\"x\":1}`],
  [r`{\'password\':\'a b\'} x`, r`{\'password\':***} x`],
  [r`{\"Authorization\":\"Bearer x\",\"a\":1}`, r`{\"Authorization\":\"***\",\"a\":1}`],
  [
    r`bash -c "curl -H \"Authorization: Bearer x\" u"`,
    r`bash -c "curl -H \"Authorization: ***\" u"`,
  ],
];

const urlCredentials: [string, string][] = [
  ["https://user:abc@github.com/o/r.git", "https://***@github.com/o/r.git"],
  ["https://abc@github.com/o/r.git", "https://***@github.com/o/r.git"],
  ["https://u:p@ss@h/x", "https://***@h/x"],
  ["ssh://git@github.com/o/r.git", "ssh://***@github.com/o/r.git"],
  ["git clone https://user:abc@h/o/r.git dir && ls", "git clone https://***@h/o/r.git dir && ls"],
  [
    "a https://u:p@h/x b https://h/y c http://t@k/z",
    "a https://***@h/x b https://h/y c http://***@k/z",
  ],
  ['{"remote":"https://u:p@h/r","m":"a@b"}', '{"remote":"https://***@h/r","m":"a@b"}'],
  ["API_KEY=abc git clone https://u:p@h/r", "API_KEY=*** git clone https://***@h/r"],
  ["REPO_TOKEN=https://u:p@h/r ls", "REPO_TOKEN=*** ls"],
  ["https://x-access-token:abc@github.com/o/r.git", "https://x-access-token:***"],
  ["https://api_key:a,b@h/r", "https://***@h/r"],
  ["tcp://h;Password=p@ss", "tcp://h;Password=***"],
  [
    'curl -H "Authorization: Bearer x" https://u:p@h/r',
    'curl -H "Authorization: ***" https://***@h/r',
  ],
];

const noUrlCredentials = [
  "https://github.com/o/r.git",
  "https://h:8080/x",
  "https://h/@scope/pkg@1.2.3",
  "https://h/x?mail=a@b.c",
  "https://h?mail=a@b.c",
  "https://h#a@b",
  "git@github.com:o/r.git",
];

const textAfter: [string, string][] = [
  ["API_KEY=x npm test && ls", "API_KEY=*** npm test && ls"],
  ['API_KEY="x"; ls', "API_KEY=***; ls"],
  ["A_TOKEN=x B_KEY='y z' run", "A_TOKEN=*** B_KEY=*** run"],
  ["Authorization: Bearer x\nls -la", "Authorization: ***\nls -la"],
];

describe("maskText", () => {
  it.each(masked)("masks %s", (text, result) => {
    expect(maskText(text)).toBe(result);
  });

  it.each(unchanged)("keeps %s unchanged", (text) => {
    expect(maskText(text)).toBe(text);
  });

  it.each(unclosed)("masks %s to the end of the text", (text, secrets) => {
    const out = maskText(text);
    expect(out).toContain(MASK);
    for (const secret of secrets) expect(out).not.toContain(secret);
  });

  it.each(escapedQuotes)("masks the escaped quotes in %s", (text, result) => {
    expect(maskText(text)).toBe(result);
  });

  it.each(urlCredentials)("masks the URL credentials in %s", (text, result) => {
    expect(maskText(text)).toBe(result);
  });

  it.each(noUrlCredentials)("keeps %s unchanged", (text) => {
    expect(maskText(text)).toBe(text);
  });

  it.each(textAfter)("keeps the text after the secret in %s", (text, result) => {
    expect(maskText(text)).toBe(result);
  });

  const every = [
    ...masked.map(([text]) => text),
    ...unchanged,
    ...unclosed.map(([text]) => text),
    ...escapedQuotes.map(([text]) => text),
    ...urlCredentials.map(([text]) => text),
    ...noUrlCredentials,
    ...textAfter.map(([text]) => text),
  ];

  it.each(every)("gives the same text when %s is masked twice", (text) => {
    const once = maskText(text);
    expect(maskText(once)).toBe(once);
  });
});

/** The unit repeated after the prefix until the text has 100,000 characters. */
function fill(prefix: string, unit: string): string {
  const size = 100_000;
  return (prefix + unit.repeat(Math.ceil(size / unit.length))).slice(0, size);
}

const hostile: [string, string][] = [
  ["repeated key-", fill("", "key-")],
  ["repeated a.", fill("", "a.")],
  ["repeated quotes", fill("", '"')],
  ["repeated backslashes", fill("", "\\")],
  ["repeated spaces", fill("", " ")],
  ["repeated authorization", fill("", "authorization ")],
  ["key and spaces", fill("key", " ")],
  ['key=" and backslashes', fill('key="', "\\")],
  ['key=\\" and backslashes', fill('key=\\"', "\\")],
  ["authorization: and backslashes", fill("authorization:", "\\")],
  ["repeated ://", fill("", "://")],
  ["repeated ://a", fill("", "://a")],
  ["repeated ://a@", fill("", "://a@")],
  [":// and a run of a", fill("://", "a")],
  [":// and a run of :", fill("://", ":")],
  [":// and a run of key:", fill("://", "key:")],
];

describe("maskText run time", () => {
  it.each(hostile)("masks %s in under 1 second", (_name, text) => {
    const start = performance.now();
    maskText(text);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe("maskDeep", () => {
  it("masks the strings in nested arrays and objects and keeps non-strings", () => {
    const value = { a: ["GITHUB_TOKEN=abc", 1, true, null, { b: "API_KEY=x" }], c: 2 };
    expect(maskDeep(value)).toEqual({
      a: ["GITHUB_TOKEN=***", 1, true, null, { b: "API_KEY=***" }],
      c: 2,
    });
  });

  it.each<[string, unknown, unknown, string]>([
    ["a token", { token: "abc" }, { token: MASK }, "abc"],
    ["an api_key", { api_key: "s3cr3t" }, { api_key: MASK }, "s3cr3t"],
    [
      "an Authorization header",
      { headers: { Authorization: "Bearer x" } },
      { headers: { Authorization: MASK } },
      "Bearer",
    ],
    ["a number under password", { password: 1234 }, { password: MASK }, "1234"],
    ["an object under a secret key", { secret: { a: "plain" } }, { secret: MASK }, "plain"],
  ])("masks %s by key name", (_name, value, result, raw) => {
    const out = maskDeep(value);
    expect(out).toEqual(result);
    expect(JSON.stringify(out)).not.toContain(raw);
  });

  it("masks an object without a prototype", () => {
    const value: unknown = Object.assign(Object.create(null), { token: "abc" });
    expect(maskDeep(value)).toEqual({ token: MASK });
  });

  it("keeps a value that is no plain object as it is", () => {
    const date = new Date(0);
    expect(maskDeep(date)).toBe(date);
  });

  it.each([
    "kind",
    "time",
    "session",
    "tool",
    "toolCallId",
    "agent",
    "verdict",
    "rule",
    "profile",
    "promptId",
    "permissions",
  ])("keeps the value of the line field %s", (name) => {
    expect(maskDeep({ [name]: "v" })).toEqual({ [name]: "v" });
  });
});

describe("cutText", () => {
  it("keeps a text at the limit", () => {
    expect(cutText("abc", 3)).toBe("abc");
  });

  it("keeps a text below the limit", () => {
    expect(cutText("ab", 3)).toBe("ab");
  });

  it("cuts a text above the limit and notes its length", () => {
    expect(cutText("abcd", 3)).toEqual({ cut: "abc", length: 4 });
  });
});
