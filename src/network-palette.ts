/** Compatibility presentation policy for existing Vault folder/domain colors.
 * Subject names belong to the host, never to Atlas' data or layout algorithm.
 */
const families = [
  "ai",
  "engineering",
  "health",
  "social",
  "business",
  "humanities",
  "finance",
  "learning",
];
const prefixes: Record<string, string> = {
  "00": "overview",
  "01": "ai",
  "10": "engineering",
  "30": "health",
  "40": "social",
  "50": "business",
  "60": "humanities",
  "70": "finance",
  "90": "learning",
  "99": "source",
};
const words: Array<[string, RegExp]> = [
  ["overview", /overview|index|总览|索引/u],
  ["ai", /artificial intelligence|machine learning|人工智能|智能系统/u],
  ["engineering", /computer|engineering|software|计算机|工程|软件/u],
  ["health", /health|medical|medicine|生命|医学|健康/u],
  ["social", /social|society|economics|社会|制度|经济/u],
  ["business", /business|product|startup|商业|产品|创业/u],
  ["humanities", /humanities|history|philosophy|人文|历史|哲学|宗教/u],
  ["finance", /finance|asset|risk|财经|资产|风险/u],
  ["learning", /course|book|learning|课程|书籍|通识/u],
  ["source", /source|archive|asset|reference|资料|摘录|归档/u],
];
export function paletteAssignments(groups: string[]): Record<string, string> {
  const result: Record<string, string> = Object.create(null) as Record<
    string,
    string
  >;
  const used = new Set<string>();
  const names = [...new Set(groups)].sort();
  for (const name of names) {
    const key = name.trim().toLowerCase();
    const prefix = key.match(/^(\d{2})(?:\D|$)/u)?.[1] ?? "";
    const known =
      prefixes[prefix] ??
      (/^assets?$/u.test(key)
        ? "source"
        : words.find(([, re]) => re.test(key))?.[0]);
    if (known) {
      result[name] = known;
      used.add(known);
    }
  }
  for (const name of names) {
    if (result[name]) continue;
    let hash = 2166136261;
    for (const char of name.trim().toLowerCase())
      hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
    const preferred = families[(hash >>> 0) % families.length]!;
    const family = !used.has(preferred)
      ? preferred
      : (families.find((f) => !used.has(f)) ?? preferred);
    result[name] = family;
    used.add(family);
  }
  return result;
}
