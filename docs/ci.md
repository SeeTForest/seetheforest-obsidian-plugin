# 插件本地验证脚本与按需 CI

## 当前标准 CI/CD 与 Obsidian 商店发版作业流

本仓库采用**本地隔离脚本优先、GitHub Actions 仅作薄调用与来源证明（Provenance Attestation）**的双层 CI/CD 架构，远端发行仓库为 `SeeTForest/seetheforest-obsidian-plugin`：

1. **同步四文件版本号**（仅在发新版时执行；自动同步 `manifest.json`、`package.json`、`package-lock.json` 根与 `packages[""]`、`versions.json`，并运行 `checkContract` 校验）：
   ```sh
   npm run version:sync -- <x.y.z>
   ```
   随后按提示同步更新 `README.md`（纯英文、禁含汉字）与 `README.zh-CN.md` 中的版本号说明。
2. **本地开发与浏览器回归**：
   ```sh
   npm run verify:review-inputs
   npm run ci:source
   npm run ci:full
   npm run verify:network-browser
   ```
3. **固定人工测试库（`test-vaults/AtlasPlugin-Test`）安全实装与验收**：
   先在 Obsidian 中关闭该测试库（或禁用插件），再从通过的 `ci:full` 回执安装三文件（自动备份旧三文件到 `artifacts/validation/vault-installs/`，绝不触碰 `data.json` 与笔记）：
   ```sh
   npm run install:test-vault -- artifacts/validation/ci/full-XXXXXX/receipt.json --confirm-vault-closed
   npm run verify:test-vault -- artifacts/validation/ci/full-XXXXXX/receipt.json
   ```
4. **提交干净源码并生成正式发行回执**：
   所有代码与文档提交后（确保 `git status --porcelain` 为空），在**干净 HEAD** 上重新执行一次 `npm run ci:full`，再运行发版前离线预检门禁：
   ```sh
   npm run ci:full
   npm run verify:release-ready -- artifacts/validation/ci/full-YYYYYY
   ```
   `verify:release-ready` 会在打 Tag 与发 Release **之前**强制核对：回执全部 13 个阶段通过、`source.dirty === false`、`source.commit === HEAD`、三文件哈希与无泄漏检查通过、Tag 未被其他提交占用，并输出精确的打标与发布命令。
5. **推送源码与精确版本 Tag，发布三文件 GitHub Release**：
   - **Tag 命名硬约束**：必须与 `manifest.json.version` 完全一致（例如 `2.3.0`，**禁止带 `v` 前缀**）。
   - **Release 资产硬约束**：**只能上传三个独立运行文件**（`<ci-run>/workspace/dist/seetheforest-atlas/` 下的 `main.js`、`manifest.json`、`styles.css`）。**切勿把 `.zip` 一并传到 GitHub Release**，否则 `verify-release.mjs` 与 `release-provenance.yml` 的精确三资产断言（`release.assets.length === 3`）会拒绝签发来源证明。
   - **自动 CI 与 OIDC 签名证明**：
     - 推送 `main` 自动触发 `.github/workflows/source-ci.yml`（Ubuntu + Windows Node 24 源码契约与单测矩阵）。
     - 发布正式 GitHub Release 自动触发 `.github/workflows/release-provenance.yml`：远端在 Tag 上独立运行 `npm run ci:full` + `node scripts/verify-release.mjs`，比对重建三文件与已发布 Release 资产的 SHA-256 完全一致后，由独立无代码权限的 `attest` Job 通过 GitHub OIDC 签发三文件的构建来源证明（可用 `gh attestation verify main.js --repo SeeTForest/seetheforest-obsidian-plugin` 核验）。
6. **Obsidian 官方社区插件市场同步**：
   本插件已在社区目录公开收录（ID: `seetheforest-atlas`）。常规版本更新无需重新向 `obsidian-releases` 提首次收录 PR：客户端与社区目录会自动读取本仓库最新正式 GitHub Release（按 `manifest.json` 与 `versions.json` 匹配最低 Obsidian 版本）；若目录页面有缓存延迟，可在官方社区管理后台点击 **Check for new releases**（或使用 **Review branch** 预检 / **Request review**）。

---

## 星图图片与游戏实录

`npm run verify:network-browser` 使用本机 Edge（可通过 `CHROMIUM_PATH` 指定 Chromium），
在合成图上验证独立连线开关、纯图、题签、关闭预览、取消录制和两种玩法。复制操作使用测试剪贴板。
验证进入游戏自动启音，并模拟音频请求遭拒和无响应，检查弹窗重试和静音游玩。
图片与短片位于 `artifacts/validation/network-browser/`。检查两种尺寸下的文件能否播放，
有声录制应包含游戏原声，画面不含标题和宿主控件。另用固定测试库检查弹出窗口、
系统剪贴板和实际保存路径。

更新：2026-10-10。本地脚本为主，GitHub Actions 为可选调用层。验证只针对本插件，不发布、不更新正式 Atlas Lock、不覆盖测试 Vault。

## 社区审核修复：无需私有凭据的依赖安装

0.1.0 的公开源码只有 `vendor/atlas.lock.json`，而 npm 依赖引用缺失的
`file:vendor/atlas.tgz`，因此普通审核环境无法安装依赖。本地完整 CI 曾由维护者提供该包，
源码 CI 则明确移除该依赖；两者都不证明官方环境可直接安装。

2026-10-10 用户授权在不公开 Atlas 实现源码的前提下，随插件仓库提供固定的签名构建包。
当前待发布修复将下列四项作为 vendor 唯一 Git 白名单：锁、`atlas.tgz`、`atlas.sig`、
`atlas-public.pem`。不含私钥；Atlas 源码仓库仍私有，Atlas 版本/哈希不变。
公开 API `.d.ts` 是签名制品自带的接口声明，不是 TypeScript/TSX/Rust 实现源码。
闭源不意味着运行代码不可逆向；压缩 JS/Wasm 并非源码保密的绝对保证。

普通干净检出可直接运行：

```sh
npm run verify:review-inputs
npm ci --ignore-scripts
npm run typecheck
npm test
npm run build
npm run verify:package
```

`verify:review-inputs` 验证既有签名、固定哈希、接口、精确制品白名单、私密路径与调试标记、
Wasm 调试段。`build` 与 `ci:full` 同样执行此门禁；不修改保护清单，不重新签名。
此命令不联网、不需要账号；npm 安装公共依赖仍需注册表可达。

仅升级开发类型包 `obsidian` 到 1.13.0；运行最低版本仍是 1.11.7。设置页通过能力检测选择
1.13+ 声明式渲染或旧宿主回退；重绘由 `requireApiVersion` 保护新 API 调用，
使用同一行定义和持久化回调，保留 `identities` 数据。
SolidJS 本体仍锁定 1.9.14，仅对其 `seroval` / `seroval-plugins` 固定覆盖为 1.6.12，
避开 GHSA-p6vx-979v-rg4c 与 [GHSA-f86p-h4j2-7qgj](https://github.com/advisories/GHSA-f86p-h4j2-7qgj)。必须同时跑锁定安装、类型检查、设置与窗口生命周期测试和完整构建。
本轮不升级 Atlas、Blog 或官网。真实弹出窗口及设置搜索仍需宿主复验。

官方审核说明（核验 2026-10-10）：[扫描与构建](https://docs.obsidian.md/community-directory/faq)、
[重新审核与分支预检](https://docs.obsidian.md/community-directory/manage-entry)、
[Seroval 公告](https://github.com/advisories/GHSA-p6vx-979v-rg4c)。
本地通过后，仍需提交推送、使用 Review branch 预检，获授权发布新版本，再由官方 Request review。
不覆盖 0.1.0 Tag/资产，不把本地检查称为官方审核通过。

下方私有 Release 下载器为维护者更新未来签名输入的受保护备选，不是当前公共审核的前提。

## 本地优先：如何调用

检查、构建、打包、验签及失败退出逻辑都在仓库 `scripts/` 中。`ci.bat` / `ci.sh` 只转发参数和退出码到
现有跨平台 `ci.mjs`，不另写一套 shell/Python 实现。Node 本来就是插件的必要构建工具，无需额外安装 Python。
不需要 GitHub 账号、Actions runner 或云端 Secret 才能运行本地验证。

前提：Node.js **24**（含 npm）在 PATH 中；首次安装公共依赖需要访问 npm 注册表；完整验证额外需要系统 `tar`
以及仓库内已批准、与锁一致的 `vendor/atlas.tgz`、`atlas.sig`、`atlas-public.pem`。只验证签名，不读取私钥。
无需先执行根目录 `npm install` / `npm ci`：脚本在独立副本内安装依赖，源码检查不需要 Atlas 包。

在插件仓库根目录运行，二选一：

```bat
rem Windows cmd；PowerShell 中可用 .\scripts\ci.bat source
scripts\ci.bat source
rem 准备好受保护输入后运行完整管线
scripts\ci.bat full
```

```sh
# Linux / macOS / Git Bash；不需要 chmod 或管理员权限
sh scripts/ci.sh source
sh scripts/ci.sh full
```

原有 `npm run ci:source` / `npm run ci:full`，以及 `node scripts/ci.mjs source|full`（选择一个模式）均调用同一实现。
入口可从其他工作目录使用绝对路径调用，包含空格的路径需要加引号；输出始终归属脚本所在插件仓库，不归属当前终端目录。
`.sh` 固定 LF 换行，`.bat` 固定 CRLF。模式缺失、不合法或额外参数会失败，不隐式运行全量构建。

获准准备 Atlas 本地输入时使用既有 `npm run prepare:atlas -- <tgz> <sig> <pem>`；更换版本仍需独立的依赖升级授权，
脚本不自行更改正式锁。日常验证不需要下载器 `fetch:atlas`，更不需要签名权限。

成功退出码为 `0`，失败为非零。终端最后输出 `receipt.json` 的相对位置；在其同目录查看失败阶段的 `.log`
和 `.error.log`。完整构建成功后的安装三文件位于 `workspace/dist/`，ZIP 和完整性清单位于 `workspace/outputs/`。
不得把失败/未完成的回执当成发行批准，也不要把含闭源上下文的详细日志上传到公共 issue。

职责分工：`ci.mjs` 编排与回执，`ci-contract.mjs` 版本/依赖契约，`atlas-verification.mjs` 验签与接口门禁，
`build.mjs` 构建，`verify-*.mjs` 制品检查，`package*.mjs` 打包，`benchmark.ts` 合成基准。
新增重复性工作先进入相应本地脚本和测试，GitHub 只调用它。

真实宿主验收前，使用 `node scripts/verify-test-vault.mjs <full-ci-receipt.json>` 只读比较固定
`test-vaults/AtlasPlugin-Test` 已安装的三个运行文件与成功完整 CI 的字节；不用停止 Obsidian 即可检查，
但更新插件仍必须关闭 Vault 或禁用插件。匹配返回 0，不匹配/缺文件/证据不完整返回非零。
该脚本先核对回执与保留构建目录、制品清单，再比较三个安装文件，不读笔记或 `data.json`、不安装、不联网。
本地回执不是签名证明，匹配只说明安装身份一致；不会授予发布权限或把真实 Obsidian 验收标为通过。

2026-10-06 增量：源码 CI 增加官方 Obsidian 非类型 lint；完整 CI 增加完整推荐类型 lint 和经签名核验的
50 / 500 / 4096 节点合成基准。lint 的 warning 不冒充零警告，性能基准不冒充真实 Obsidian/GPU 验收。
新步骤与结果同样写入阶段回执；配置为 `eslint.source.config.mjs`、`eslint.config.mjs`。

## 两条管线

| 入口 | 输入与权限 | 执行范围 | 不代表什么 |
| --- | --- | --- | --- |
| `scripts\ci.bat source` / `sh scripts/ci.sh source` / `npm run ci:source` | Node.js 24、公共 npm 依赖；不需要 Atlas 或密钥 | 版本/许可/依赖契约、非类型 lint、现有插件单测、CI 与打包负例 | 不做完整类型检查、实际 Atlas 构建或视觉验收 |
| `scripts\ci.bat full` / `sh scripts/ci.sh full` / `npm run ci:full` | 同上，加当前 Lock 对应的已签名 Atlas 三个输入文件、系统 tar | 验签与宿主接口预检、锁定安装、完整 lint / 类型检查、全部测试、构建、三文件与内嵌资源检查、实际包 VM 检查、合成基准、ZIP 回读 | 不是真实 Obsidian、GPU、Blog 视觉回归或发行批准 |

两条命令都从源码白名单建立新隔离副本，位于本产品的
`artifacts/validation/ci/<source或full>-<随机标识>/workspace/`。
这只是一次验证的构建目录，不是新的测试 Vault。人工 Vault 始终使用 `test-vaults/AtlasPlugin-Test/`。
命令不清空已有证据、不覆盖源码依赖或本机 `node_modules`，也不复制笔记、`.local` 或其他产品。

每次生成 `receipt.json`：开始/结束时间、平台与 Node 版本、阶段成功/失败、实际源码文件哈希、
插件本仓库 Git 基点与脏状态（若无法可靠确定则为 null）、Atlas 双版本追溯、完整构建的字节清单及 ZIP 哈希。
白名单源码哈希包括构建脚本、测试、工作流、配置、许可范围、README 及 Git 白名单配置；
README 和白名单现在也是社区预检契约的一部分。
失败返回非零退出码并保留已完成阶段和本地日志。被终止/超时的进程可能留下 `running`，不能视为通过。

源码管线仅在隔离的 `package.json` 和 npm lock 中移除 Atlas 一项；保留其他包的固定版本与 integrity，
并拒绝额外本地路径或非公共 npm 注册表输入。它不伪造 Atlas 类型或实现，因而不能宣称完整 typecheck 通过。
实际适配层行为测试使用明确的宿主替身；完整管线才读取真实 Atlas 公开类型和运行字节。

## 按需使用 GitHub Actions

源码矩阵用于本机难以同时覆盖的 Windows / Ubuntu 与 PR 检查。
受保护完整构建仅供未来需要独立远端复核时手动使用，当前不要求开启。通常先完成本地 source / full，
需要跨平台或评审证据才借助托管任务；本地 full 不以配置 GitHub Environment 为前提。
YAML 只保留事件、runner、Node 环境、权限、审批边界和脚本调用；不内嵌测试、打包、验签算法或多行 shell 流程。

- `source-ci.yml`：PR、main push 或手动触发；Ubuntu / Windows，Node 24。
- `release-provenance.yml` 仅在正式发布后或指定正式标签手动执行。复用本地完整 CI，签发流程见下。
- `protected-ci.yml`：仅 main 上手动触发；Ubuntu / Windows，受 `atlas-ci` Environment 管理。其他 ref 被跳过，不是验收通过。
- Action 固定完整 Commit SHA；checkout 不保留凭据；`contents: read`；不使用私有依赖缓存。
- 不使用 `pull_request_target` / `workflow_run` 接收外部代码，不向 PR 提供 Atlas Release Token。
- 受保护包、ZIP、完整日志和源码副本均不自动上传为 Actions artifact，也不发布 Release。
- GitHub Step Summary 只输出阶段状态；公共源码测试失败时输出该公共管线日志。
  完整构建失败不公开原始日志（它可能包含闭源内容）；维护者用同一输入在本地复现查看阶段日志。
  托管 runner 销毁后本地详细日志不保留，这是当前保密取舍，不宣称已有云端诊断归档。

### GitHub 构建来源证明

在已发布标签的干净检出中运行 `npm run ci:full`。使用 GitHub CLI 登录后，传入本次回执所在目录。

```sh
node scripts/verify-release.mjs artifacts/validation/ci/full-XXXXXX
```

本地只核对正式标签、构建提交、三个安装文件及 GitHub Release 摘要。缺件、额外文件、草稿、
预发布、脏工作区回执或摘要不符均失败。此步骤不签发证明，不上传文件。

远端只读重建任务还检查运行的标签和提交。独立签发任务不检出仓库、不运行项目代码，
只接收三组文件名与 SHA-256，使用 [GitHub 官方 Action](https://github.com/actions/attest)
及短期 OIDC 身份签发。仅该任务具有 `id-token: write` 和 `attestations: write`。
证明覆盖插件安装文件的构建来源，Atlas 依赖另按固定公钥验证。
下载正式资产后，在下载目录逐一核验。

```sh
gh attestation verify main.js --repo SeeTForest/seetheforest-obsidian-plugin
gh attestation verify manifest.json --repo SeeTForest/seetheforest-obsidian-plugin
gh attestation verify styles.css --repo SeeTForest/seetheforest-obsidian-plugin
```

工作流只对包含它的标签生效，旧版本不会自动补签。请在签发成功后核查社区扫描状态。

### 需要维护者另行配置的 GitHub 事项

当前只提交配置文件的实现，不自动更改远端设置、Secret、分支规则或仓库可见性。

1. 将审核后的工作流合入 main，启用 Actions。把两个 `Source / ...` 检查设为分支必需状态。
2. 保护 main，要求评审，重点审阅 `.github/`、`scripts/`、依赖锁和许可变更。
3. 建立 `atlas-ci` Environment，限制仅 main，要求人工审批。若账号/仓库方案不支持这些保护，
   不启用受保护下载，继续本地 `ci:full`；单有 Environment 名称不是安全保证。
4. 只在该 Environment 配置下列值，不配置仓库级可供 PR 使用的 Atlas Token。

| 类型 | 名称 | 含义 |
| --- | --- | --- |
| Variable | `ATLAS_CI_ENABLED` | 完成保护审查后设为 `true` |
| Variable | `ATLAS_RELEASE_REPOSITORY` | 已批准的发行仓库 `owner/repo`；本次选定 `SeeTForest/seetheforest-atlas` 私有源码仓库，不是独立制品库 |
| Variable | `ATLAS_RELEASE_TAG` | 精确 Release Tag；不自动使用 latest |
| Secret | `ATLAS_RELEASE_READ_TOKEN` | 仅对应发行仓库 Contents 只读权限的短期凭据；不是签名私钥。若发行库也是源码库，该权限仍可能读取源码 |

Release 需要有以下三个精确名称的资产：

```text
seetheforest-atlas-<vendor/atlas.lock.json 的 version>.tgz
seetheforest-atlas-<version>.tgz.sig
atlas-signing-public.pem
```

`npm run fetch:atlas` 使用 GitHub CLI 只读下载上述资产，再核验源码锁中的 SHA-256、公钥 SPKI 指纹、
Ed25519 签名、保护标志和逐文件摘要；全部通过才复制到 `vendor/`。
Release Tag 只决定下载位置，不替代摘要/签名信任。配置 Tag 与版本不一致或资产缺失时失败，不回退。
Token 仅传给下载步骤，不传给安装、测试或构建。CI 不需要任何签名私钥。
本机无需使用该下载器：可继续 `npm run prepare:atlas -- <tgz> <sig> <pem>` 使用已批准本地包。

2026-10-06 用户批准使用现有私有 Atlas 仓库承载正式 Release，不公开仓库、不发布 npm。
这不等于批准创建读取凭据或给官方审核器访问：同仓库的 Contents 读取权限不能宣称是“仅制品、不含源码”。
如后续需要不接触源码的自动下载，应另行决定独立制品仓库或交付机制；当前本地构建不依赖该扩展。

工作流使用 GitHub 托管 runner（需要 Node 24 Action 运行支持）；不要未经审查改成持久化共享 self-hosted runner。
2026-10-06，插件提交 `4fc9cdd` 的[托管源码矩阵](https://github.com/SeeTForest/seetheforest-obsidian-plugin/actions/runs/37440708308)
已在 Windows / Ubuntu 通过。这是此前版本的源码验证证据，不含本次新增入口，不等于完整受保护构建。
尚未配置上述受保护远端事项或调用受保护远端下载；本次也不修改远端配置。

## 打包与版本契约

- `versions.json` 登记插件版本对应的最低 Obsidian 版本，不表示这个版本已经正式发布。
- CI 要求 manifest、package、npm lock、versions 一致，直接依赖精确锁定；移动端仍关闭。
- `npm run package` 保持原入口；ZIP 改用开发依赖 `fflate`，不再依赖 Windows 专有的 `tar -a` ZIP 行为。
  ZIP 只含安装目录内三个运行文件，固定时间戳、排序稳定，打包及写盘后均回读核对字节哈希。
  `fflate` 只用于开发打包，不进入插件运行依赖；相同输入的 ZIP 可重复生成相同字节。
- 用户决定插件适配层采用 MIT；根 `LICENSE` 与 package 元数据已登记。
  Atlas 专有许可及其他依赖许可独立保留；合成后的整个 `main.js` **不是全部 MIT**。
  构建 banner 同时携带插件 MIT、Atlas 许可和实际打包的第三方 notices，不增加安装文件数量。

## 当前正式依赖与发行顺序

2026-10-06 已获准升级两份锁到正式 Atlas `0.1.7`，含宿主 API 与选择/阅读分离支持。
来源为私有仓库 `SeeTForest/seetheforest-atlas` 的 `v0.1.7`，源码 `adb7ad0ac9a5e86ffa0009eebc171531fd9a8249`。
归档 SHA-256 固定为 `d17a55b01ac54edb8c346c69c822dfe1b28aa69eb785c3fcde864ce55b8247aa`；
可信公钥指纹仍由源码锁固定，不从下载到的公钥自行建立信任。不要使用此前同名的路径泄漏失败包。

已有获授权 GitHub 读取身份的维护者可本地执行（下载目录须为空或尚不存在，不覆盖历史资产）：

```text
gh release download v0.1.7 --repo SeeTForest/seetheforest-atlas --pattern seetheforest-atlas-0.1.7.tgz --pattern seetheforest-atlas-0.1.7.tgz.sig --pattern atlas-signing-public.pem --dir artifacts/validation/atlas-0.1.7-download
npm run prepare:atlas -- artifacts/validation/atlas-0.1.7-download/seetheforest-atlas-0.1.7.tgz artifacts/validation/atlas-0.1.7-download/seetheforest-atlas-0.1.7.tgz.sig artifacts/validation/atlas-0.1.7-download/atlas-signing-public.pem
npm run ci:full
```

普通复现不更改依赖锁；只有另获版本升级授权时才更新 Atlas/npm 两锁。本地管线不要求配置 GitHub CI Secret。

进入社区发行还需要逐项完成：

1. 保留 Atlas/Blog 原负责人定义的 `.8` 回归及正式化等价证据；本插件 CI 不重新定义这些用例，路径修复后的包不冒称重跑完整浏览器矩阵。
2. 2026-10-07 用户确认固定 Vault 的正式包复验通过，绑定插件 0.1.0 + Atlas 0.1.7 及其三文件摘要；未提供的逐项测量不补写。原生功能差距见 `native-graph-parity.md`。
3. 正式签名 Release、插件内分发授权和两锁升级已落实；最终构建运行本地完整 CI，证据见 `validation.md`。
4. 正常社区审核中的闭源依赖披露与个案判断；不预设独立前置审批、公开 Atlas 或交出整个源码仓库，具体材料依官方反馈确认。
5. 明确插件 Release 版本，生成并核验三文件资产及双版本证据；得到发布授权后才创建 Tag/Release、提交社区目录。

CI 回执始终将 Blog、真实 Obsidian、社区审核列为 `not-run`，`releaseAuthorized` 为 false。
不能仅修改这些字段充当验收；外部验收证据应绑定确切源码、Atlas 包与最终三文件摘要。

2026-10-07 边界校验：contract 同时要求适配层 MIT、Atlas npm 元数据 `SEE LICENSE IN LICENSE`，
以及防止误发 npm 的 `private: true`，并有许可漂移负例。该标志不代表闭源许可或 GitHub 可见性。
离线 VM 在已有加载、布局、取消、卸载路径阻止 fetch、XHR、WebSocket、EventSource、sendBeacon、
Obsidian request/requestUrl；被捕获后吞掉的访问尝试也会使验证失败。它不覆盖未挂载的 DOM/GPU 路径，
不作为对所有潜在网络行为的形式化证明。内嵌 Wasm 解码后也参与已知私有路径扫描，补充 Base64 负例。

## 官方依据

2026-10-05 核验：[GitHub Actions 安全建议](https://docs.github.com/en/actions/reference/security/secure-use)
支持最小权限、完整 SHA 固定、环境审批和隔离不可信 PR；
[setup-node](https://github.com/actions/setup-node) 说明自动缓存开关。
Actions SHA 另经各自官方仓库 `git ls-remote` 核对 Tag。
[Obsidian 开发者政策](https://docs.obsidian.md/community-directory/developer-policies)
仍需在正式提交前再核验；本 CI 不代表官方接受闭源依赖。

## 2.0.0 发行检查与启动基准

签名 Atlas 1.4.0 的归档 SHA-256 为 `113b79a16a2352417832a427d347603f4a3f07858140f731b2b2d8e96942d172`。
仓库包含构建所需的受保护输入，直接运行 `npm run verify:review-inputs`、`npm ci --ignore-scripts`、
`npm run ci:full` 和 `npm run verify:network-browser`。不使用历史私有 0.1.7 下载步骤。
浏览器测试覆盖小游戏、首星预览、恢复与原有图交互。真实 Obsidian 与商店状态分别核验。

在本仓库运行 `npm run build` 后运行 `npm run benchmark:startup`。使用 Edge 或指定 CHROMIUM_PATH，
默认 4096 个合成节点，ATLAS_BENCH_SIZE 可调。使用真实安装文件和浏览器 Worker/Wasm，
以模拟宿主提供索引和文件事件。三次新页面取中位数，输出到 `artifacts/validation/startup-*.json`。
冷启动从构造插件到首个画布物理就绪，热启动为第二个相同面板，均不含安装和脚本解析。
正文搜索与单篇修改计至索引发布，含事件合并等待。settingsBytes 是紧凑 JSON 的 UTF-8 长度，
layoutPayloadBytes 为内存布局缓存序列化大小，cacheBytes 为本机缓存槽的 UTF-8 序列化长度。
这些值不代表进程堆内存或文件系统分配量。indexMs 包含插件构造至初始布局请求。
layoutMs 包含缓存查询和初始布局准备，displayMs 从取得种子至画布物理就绪。
有本机缓存时，在同页面卸载并重新构造插件，检查恢复的全部布局字段与完整求解结果一致。
restartMs 截止画布物理就绪，restartPaintMs 截止加载卡片消失。可设置 ATLAS_EXPECT_CACHE=1 强制断言缓存有效。

设置 `ATLAS_VIEW_CHECK=1`、`ATLAS_BENCH_SIZE=550` 再运行相同命令，检查 1280、800、390 像素宽度、
工具栏、侧栏展开/收起、键盘返回、完整列表与浅色样式。截图保存在 `artifacts/validation/workspace/`。
此模式要求命中布局缓存。请将正式基准与界面检查分开运行。
用 samples[].seedHash 对比相同输入下两个插件版本的完整初始布局。真实 Obsidian 启动和磁盘读取耗时另测。
单独运行 `npm run verify:network-browser -- --capture-stills` 可在本地生成合成图玩法截图。
截图任务不替代默认浏览器验收。README 分屏动图来自网页版的独立实录。
传入 `npm run benchmark:startup -- <baseline-dir>` 可测试先前本机构建，目录应包含
`package-integrity.json` 和 `seetheforest-atlas/` 三文件。仅对本地可信构建执行。

## 通用网络接口迁移验证（2026-12-09，未发布）

当时的开发锁为签名 Atlas 1.1.0，要求 `ATLAS_NETWORK_API_VERSION = 2`、`NetworkAtlas`、
`NetworkData`、`NetworkLayoutPoint` 与 `prepareNetworkLayout`。旧宿主 v1 制品会被门禁拒绝。
生产包精确白名单新增公共 `types/network-contract.d.ts`，其余源码、调试和 Wasm 泄漏门禁保持。

除 `npm run ci:full`，使用 `npm run verify:network-browser` 执行真实浏览器回归。
默认使用本机 Edge；其他环境通过 `CHROMIUM_PATH` 指定已安装的 Chromium 可执行文件。
此命令只使用合成数据、本地 HTTP 与已验签内嵌资源，不下载浏览器、不读取 Vault、不发布。
回执及截图进入 `artifacts/validation/network-browser/`。测试包含旧 0.1.7 的 50 节点精确布局金样、
1200×800 / 800×650 两种面板、悬停、选择/阅读分离、键盘、标题显隐、拖动回稳与生成控制。
浏览器验证不等同于真实 Obsidian 验收；真实测试库仍遵守既有关闭/禁用后替换三文件规则。

2.2.0 起同一命令还验证社交名片。合成头像用于检查圆形裁切、方向键、缩放、无效文件回退、移除、跨预览释放。检查横竖版 PNG、标题显隐与逐项修改、名片和星图各自的连线状态、关闭重开和外部请求。证据文件以窗口宽度和 `-social` 命名。

语言回归沿用 `npm test` 和 `npm run verify:network-browser`。前者核对英文 README、旧设置的默认语言、插件重载和笔记标识。后者在英文模式跑完整交互，检查分享窗口文案和横向溢出，再用中文检查游戏入口、名片和头像按钮。截图中的合成笔记保留原文，不能用界面语言改写笔记。
