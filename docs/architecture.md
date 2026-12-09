# 本地数据、缓存与运行边界

## 产品与依赖边界

`seetheforest-obsidian-plugin` 是独立插件工程，负责 Obsidian API 接入、Vault 数据适配、
原生工作区交互与插件生命周期；`seetheforest-atlas` 是被依赖的闭源组件工程，负责星图
视觉、交互、布局及物理数学计算。插件不是 Atlas 的一种直接导出格式，也不在本仓库复制这些算法。

用户看到的 `See the Forest Atlas` 是插件展示名。安装 ID `seetheforest-atlas` 与组件仓库同名，
但代表不同层次：前者标识安装在 Obsidian 中的插件，后者是组件源码仓库。
本插件仅通过 `@seetheforest/atlas` 的已验签受保护制品接入上游，不反向改变 Atlas 的产品职责。

Atlas 的宿主接口由组件提供，插件用它连接自己实现的 Obsidian API 适配；不能把 Obsidian
文件、工作区和插件 API 的接入职责移入 Atlas。Blog、官网和插件的依赖升级与验收分别进行，
不得因插件构建、命名或发布而自动改变其他消费者的依赖、默认视觉、交互或物理数学行为。

## 数据流

```text
当前 Vault 的 getFiles / getFileCache / resolvedLinks / unresolvedLinks
  → MetadataCache 事实快照（可取消）
  → 本地身份映射 + NetworkData（Atlas 公共类型）
  → 明示搜索/过滤/局部深度（不限制节点上限）
  → Worker 中调用 prepareNetworkLayout，返回 NetworkLayoutPoint[]
  → 原生 ItemView 内 Solid NetworkAtlas + 插件自己的界面控件
  → 每实例独立的 Atlas Worker / Wasm / Pixi WebGL
  → 宿主 openFile / openLinkText
```

## 与 Blog 编译器的边界

### 2026-12-09：对齐 Atlas 1.1.0 / Network API v2（未发布）

Blog 与插件直接引用同一 Atlas 制品声明的 `NetworkData`、`NetworkNode`、`NetworkEdge`、
`NetworkLayoutPoint`，不在插件内维护第二份 Blog `ContentGraph` 或 Atlas 接口声明。
两者共用的是网络数据契约、布局 API 和运行组件；输入读取方式与应用语义保持各自所有权。

| 层 | Blog | Obsidian 插件 |
| --- | --- | --- |
| 内容读取 | 文件系统、Markdown 编译与公开发布规则 | Vault / MetadataCache 的原生文件与解析链接 |
| 内容模型 | 正文、章节、Profile、搜索及发布信息 | 文件身份、原生目标、搜索缓存、链接出现次数 |
| 网络输入 | 将编译结果投影为 `NetworkData` | 直接构造 `NetworkData`，无 Blog 占位字段 |
| 布局 | 构建时调用 `prepareNetworkLayout` | 原生缓存刷新后，在独立布局 Worker 中调用同一 API |
| 显示 | `NetworkAtlas(data, layout, 配置, 事件)` | 相同组件与接口，内嵌 Worker/Wasm 离线运行 |
| 应用界面 | 网站导航、Inspector、阅读页面 | 筛选、阅读卡、悬停提示、探索路径、原生打开与右键菜单 |

插件发送给布局 Worker 的只有网络节点/边；Worker 返回布局数组，不再回传一份包含节点、边的
`AtlasView`。文件路径、Markdown、属性、链接次数与解析上下文保留在宿主索引中，不送进渲染器。
输入顺序、原生 ID、连线、角色、分组和入/出度保持不变；不对数值做舍入，不重新实现布局。

`src/network-palette.ts` 是旧版本领域色的宿主兼容策略：目录/领域名称到主题变量的映射不属于
Atlas 通用数学。颜色组继续通过节点 `color` 覆盖默认材质，不改变结构分组、节点权重和布局。
`src/network-controls.ts` 接管旧组件中的应用控件，Atlas 只接收选择 ID、连线模式、遮挡元素和事件。
全局/局部概念仅影响插件选择哪些节点与边，绝不作为 Atlas 的产品模式传入。

已读 `packages/content-compiler/src/compile-content.ts` 的 `compileGraphContent`。
它复用文件系统扫描、网站身份、链接解析和发布过滤，依赖 Node `path`，并保留
`publish:false` / `graph:false` 排除规则。该规则适合网站发布，不适合当前 Vault 的本地图。
因此不导入这条发布链，也不另写 Markdown 解析器。插件直接采用 Obsidian 的解析结果，
只把已确定的文件关系转换为 Atlas 的自包含结构契约。

Markdown/Wiki 相对链接、别名、同名文件、中文、标题/块锚点、嵌入的目标身份由
MetadataCache 确定。直接使用其 resolvedLinks / unresolvedLinks，不再次逐条解析链接以推断语法种类。
同方向关系合并，出现次数另外保留，不能据此还原原始语法或声称独立证据次数。
Graph 是文件级视图：标题/块锚点落到所属笔记，明确阅读操作打开该笔记，不伪造章节节点。
标签归属边是用户启用的显示关系，不冒充笔记间语义引用。

原始 `type:moc` 与明确 `domain` 可使用。没有 domain 时采用实际一级目录或“未分类”；
不根据美观猜测学科，不用高入链数推断 MOC。用户颜色组只设置显示颜色，不篡改领域或连线。
当前尚未解析见林 Topic Map 路线；本任务的核心图谱使用 Obsidian 实际链接，路线能力不作虚假声明。

## 身份和缓存

节点选择与阅读导航分离：Atlas 的 `onSelect` 只更新宿主 `selectedId` 与阅读卡，不调用 Obsidian 导航。
卡片“阅读原文”通过插件自己的回调打开原生笔记；
文本后备列表和右键“打开笔记”也属于明确的阅读操作。拖动抑制仍由 Atlas 原有逻辑负责。
插件不检查 Atlas 私有 DOM、点击时间或事件来源来猜测动作，不改变 Blog 和其他宿主的默认行为。
同为宿主 API v1 的旧包可能不支持此可选配置，因此构建额外检查签名包公开类型中的 `nodeActivation`，
缺少时拒绝生成行为不符合要求的插件，不静默退回单击即打开。

路径映射到随机稳定 ID，保存到插件自己的 data.json，不向笔记写 frontmatter。
rename 事件迁移文件/文件夹路径，保留 ID；删除清除映射，新建同路径产生新身份。
离线改名未经过 Obsidian 事件时，仅靠路径无法证明同一笔记，会产生新 ID；不凭内容相似强行合并。

未解析目标保留 source + link 上下文，避免不同目录的相对目标被错误合并。
这比原生图的显示可能更保守，尚待实际对照；点击交给原生解析与创建流程，不批量创建。

监听 create/modify/delete/rename、metadata changed/resolved。200 ms 合并事件；旧快照取消后不得发布。
元数据缺失时不呈现不完整图，等待后续 resolved 事件并保留原图或加载提示。
正文仅在搜索、排除或颜色查询需要时通过 cachedRead 读取；不写到缓存文件或日志。
是否需要正文由全部已打开面板的查询及插件级排除/颜色条件共同决定，不只看最后操作的面板。
每面板的查询、过滤、局部深度/方向/跟随与中心路径写入 Obsidian 工作区状态；状态白名单不含
正文、完整图或插件级排除/颜色配置。旧工作区缺少选项时复制原插件设置；控件随恢复状态同步。
面板查询变化立即取消它的旧布局准备，再请求合并索引任务；不重置其他面板的筛选。
相同可见结构的内容事件不会重新布局。拓扑/分类/筛选变化会准备新布局；当前未实现持久平衡缓存。

布局在独立线程中调用 Atlas 原 API，完成后一次性替换图与种子。过期线程终止，防止乱序覆盖。
关闭视图释放 Solid、GPU 与实例物理线程；禁用插件先释放各视图运行资源，再撤销共享只读资源 Blob URL。
插件不主动 detach 工作区标签，由 Obsidian 管理已注册视图的销毁与恢复，避免更新插件时丢失面板位置。
重开重新构建，不依赖重启应用。

显式导航的异步失败转为不包含私人路径/错误详情的 Notice；加载过程中禁用插件不会在异步返回后再次标记就绪。
卸载后不发起新的设置写入，卸载前已经请求的串行写入仍完成，不静默丢弃用户刚修改的设置。
列表的 Shift+F10/菜单键用当前按钮所属 Document 定位菜单；已有文件通过公共 `file-menu` 事件允许宿主插件扩展。
这不是私有原生文件菜单 API 的调用，也不代表已实现原生文件菜单的所有项目。

## 资源、样式和签名

许可边界与运行边界独立：本工程原创 Obsidian 适配代码采用 MIT；经签名制品接入的 Atlas 保持专有闭源，
不因 npm 依赖或最终 bundle 合并而转为 MIT。组合制品同时保留适配层、Atlas、分发授权和第三方许可。
运行时仅使用随包内嵌资源；开发维护脚本的依赖下载不进入插件运行代码，不代表插件需要联网或提供遥测。

运行资源全部随 `main.js` 内嵌；Atlas JS Worker/Wasm 仍是验签包的原字节，布局 Worker 使用原数据 API 构建。
从 Base64 还原字节并创建 Blob URL 交给实例参数，不要求社区安装器下载额外资源目录。
没有 iframe、外部网页、远程 CDN、全局 Worker 覆盖、全局 fetch 补丁或 Electron 协议劫持。
URL、history、存储和原生导航完全属于宿主，Atlas v2 不包含 Blog 分支。

`styles.css` 的主题 Token 是 Blog 现有黑曜石宿主契约的局部作用域快照；
不复制闭源绘制和物理。Atlas 样式来自验证后的发行包。宿主尺寸使用工作区面板，
不以整页高度撑开 Obsidian。具体布局仍需实装截图验收。

归档 SHA-256、公钥指纹、Ed25519、干净源码标记、逐文件哈希、保护声明均须通过。
构建还检查本地安装包字节与已验签包一致、公开宿主接口版本、输出白名单和源码/私人路径泄漏。
不接受 workspace、源码目录、无签名候选或手改压缩 JS。

社区安装仅需 main.js / manifest.json / styles.css，许可证在 main.js 可读注释中，构建完整性清单在 outputs/。
三文件与字节一致性检查见 community-package.md；模拟宿主测试不代替真实 Obsidian 验收。

## 尚需实测

### 画布标题可见性（插件宿主，0.1.3）

每面板 `options.showTitles` 默认 true，随 Obsidian 工作区保存，旧工作区自动保持显示。
侧栏「星图外观 → 显示标题」直接改变本面板宿主的 `data-show-titles`，不触发索引、
prepare、mount/update、相机或图数据变更。搜索/过滤仍按原逻辑独立运行。

当前签名 Atlas 1.1.0 没有标题显示公共参数，但文字位于独立 DOM 层。宿主 CSS 仅针对
该版本的 `.pixi-graph__labels` / `.pixi-graph__label` 及 `.pixi-graph__annotation`
设置 `visibility: hidden`；不移除元素、不使用 display:none，
保留文字测量几何，避免改变布局和命中计算输入。隐藏后画布文字不再进入键盘焦点，
原有可访问笔记列表、悬停预览、Inspector、阅读链接和路径导航保留。
这不是内容脱敏模式：详情、列表仍有真实标题，不可据此认定私人截图已可公开。

这是有版本约束的宿主样式适配，不是稳定 Atlas 公共 API。构建检查三个层标记仍存在，
后续升级须实测层语义与测量行为；标记存在本身不证明兼容。不修改 Atlas 签名包、源码或
物理/数学/绘制参数，也不修改 Blog、官网或其他面板的样式。

### 大图初始化提示（插件 0.1.2）

插件在 Atlas 宿主容器之外显示加载卡片：布局 Worker 准备 → 显示初始化 → 就绪后移除。
记录当前范围全部节点/关系数量和实际等待秒数；15 秒后说明大图可能较慢，60 秒后说明尚未收到就绪信号，
可继续等待或手动重新读取。不显示百分比、预计剩余时间，也不把等待较久当成成功或失败。
现有布局 Worker 的 120 秒失败保护不变；失败显示原因与重试入口说明。

Atlas 0.1.7 没有公开 ready 回调。本次不改动签名组件，使用独立的 `src/atlas-readiness.ts`
对当前实例进行只读、有版本约束的就绪观察：`data-physics-ready="true"` 的元素内存在 canvas，
再经过两次该面板窗口的动画帧回调确认信号仍在，才收起提示。这是渲染器/物理初始化信号，不是物理归静、
GPU 像素完整性或整体兼容验收证明。该 DOM 信号不是稳定公共 API；构建检查其仍存在于签名包，
升级 Atlas 时必须复验其语义，未来如上游提供正式回调则迁移。缺少信号时保留等待提示，不能按超时假装就绪。

准备完成后先给加载文案一次绘制机会，再执行同步组件挂载。等待计时在主线程忙时也可能暂缓刷新，
恢复后按实际时间纠正，不伪装后台计算进度。计时不在 live region 内逐秒播报；状态阶段由 polite status 宣告。
卡片无动画、不抢焦点、不拦截鼠标；更新已有图时使用角落提示，成功后移除提示且停止所有提示计时。
新筛选、失败、关闭与卸载清理旧计时/动画帧；取消结果不得覆盖新面板状态。
不改 Atlas 输入、节点数量、布局/物理/数学、相机、材料、主题或交互参数，不改 Blog/官网依赖。

Electron CSP、Blob Worker/Wasm、离线、独立窗口、多图面板、主题切换、暂停/关闭清理、
GPU context lost、真实 4k+ Vault、移动 WebView 与原生解析对照均不能由单元测试替代。
搜索语法和原生显示/力参数的完整兼容差距详见 native-graph-parity.md。
