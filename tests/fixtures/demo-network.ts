import { buildGraph, projectGraph, Identities } from "../../src/graph";
import { DEFAULTS } from "../../src/settings";

// Synthetic subjects, with no file access or personal data.
export function networkFixture() {
  const subjects = [
    "天文学 银河系 星云 引力 星团 恒星 红巨星 白矮星 光年 星座 轨道 星系 星尘",
    "音乐学 和声 音色 节奏 复调 旋律 泛音 曲式 共鸣 弦乐 和弦 音阶 音程",
    "生态学 森林 涓流 根系 菌丝 海洋 共生 迁徙 物候 叶脉 演替 潮汐 授粉",
    "数学 几何 概率 分形 数列 对称 曲率 代数 级数 函数 向量 集合 微分",
    "认知科学 注意力 记忆 直觉 好奇心 推理 认知 语言 知觉 思维 观察 学习 联想",
    "物理学 场论 波动 量子 相变 熵 光谱 能量 折射 共振 粒子 磁场 干涉",
  ].map(x => x.split(" "));
  const files = subjects.flatMap(words => Array.from({ length: 121 }, (_, i) => {
    const title = i < 13 ? words[i]! : words[(i - 1) % 12 + 1] + " · " + Math.floor((i - 1) / 12);
    return { path: words[0] + "/" + title + ".md", markdown: true, title,
      properties: { type: i === 0 ? "moc" : "note" }, tags: [] };
  }));
  const resolved: Record<string, Record<string, number>> = {};
  files.forEach((f, i) => {
    const n = i % 121;
    const parent = n === 0 ? (i + 121) % files.length : i - n + (n > 12 ? (n - 1) % 12 + 1 : 0);
    resolved[f.path] = { [files[parent]!.path]: 1 };
    if (n > 0 && n % 7 === 0) resolved[f.path]![files[(i + 125) % files.length]!.path] = 1;
  });
  let id = 0;
  return projectGraph(buildGraph({ files, resolved, unresolved: {} },
    new Identities({}, () => String(++id))), DEFAULTS, () => true);
}
