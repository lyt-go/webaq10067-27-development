# 性能剖析分析台

登记性能剖析剖面，核对操作前后的资源传输时间序列及脚本加载差异。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 剖析剖面 | `profile` | 剖析剖面 | 剖面名称、采集时刻、页面URL |
| 资源捆包 | `bundle` | 资源捆包 | 捆包名称、文件数量、总体积 |
| 拆包分片 | `chunk` | 拆包分片 | 分片编号、所属捆包、分片尺寸 |
| 加载时序 | `waterfall` | 加载时序 | 请求编号、资源路径、耗时毫秒 |
| 脚本开销 | `scriptcost` | 脚本开销 | 脚本路径、解析耗时、执行耗时 |
| 布局偏移 | `layout` | 布局偏移 | 偏移分数、触发元素、记录时刻 |
| 绘制事件 | `paint` | 绘制事件 | 事件类型、涉及元素、发生时刻 |
| 缓存策略 | `cache` | 缓存策略 | 资源路径、缓存命中、过期策略 |
| 预加载项 | `prefetch` | 预加载项 | 目标路径、预载策略、触发时机 |
| 字体加载 | `font` | 字体加载 | 字体名称、文件格式、加载耗时 |
| 图片加载 | `image` | 图片加载 | 图片路径、原始尺寸、压缩比 |
| 三方脚本 | `thirdparty` | 三方脚本 | 脚本来源、注入方式、加载后果 |
| DOM节点 | `dom` | DOM节点 | 节点标签、子节点数、渲染时刻 |
| 懒加载项 | `lazy` | 懒加载项 | 组件路径、可见阈值、触发滚动 |
| 摇树结果 | `tree` | 摇树结果 | 入口模块、移除导出、回收体积 |
| 性能报告 | `report` | 性能报告 | 报告标题、覆盖版本、生成时刻 |
| 性能基线 | `baseline` | 性能基线 | 基线版本、测量指标、基线数值 |
| 对比分析 | `compare` | 对比分析 | 基准剖面、目标剖面、差异比率 |

## 脚本预算凭证与报告复核清单（生产图册沿线场景）

生产图册是独立于 Vue 工作台的原生页面 `frontend/desk.html`（导航「路线图册」或 `/desk.html`）：
点击「查看沿线剖面」时 `desk.js` 动态导入真实剖面脚本 `profile.js`，渲染北坡（116–238 米）、
山脊（238–351 米）、东谷（351–127 米）三段，并把本次真实传输（字节、ResourceTiming、缓存判定、
渲染分片）写入 `localStorage` 键 `perf-profile-desk:atlas-transfer:v1`。

工作台新增两条专用页面（侧边栏入口）：

- `/voucher` 脚本预算凭证（`src/views/VoucherView.vue` + `src/domain/budget-ledger.ts` +
  `src/data/ledger-store.ts`）：对 `/profile.js` 实际响应计算真实字节与同步 SHA-256，
  生成可复算的规范化预算回执（`PERF-DESK::SCRIPT-BUDGET-RECEIPT::v1`），冻结当时缓存条件与三段分片；
  支持「复算回执」「联网复算真实脚本」。开发服务器通过 `vite.config.ts` 中的
  `rawAtlasProfileScript` 中间件按磁盘原样传输 `profile.js`（394 字节），避免 dev 转换追加
  sourcemap 后回执口径漂移。
- `/review` 报告复核清单（`src/views/ReviewView.vue`），同时在 `/report` 页面内嵌
  `src/components/ReportChecklistPanel.vue`：批准动作落到清单，批准时把复查人实际采用的凭证
  **按值冻结为 AdoptionSnapshot**（字节、摘要、预算、条件、分片、回执校验和）；
  凭旧批准可发起浏览器重跑（RUN/APL），管理员调整同一生产发布预算只会追加新凭证版本
  （BVC-#### vN，含 `continue-old` / `stop-reapply` 在途效力），绝不改写旧凭证与已交付报告快照。
  重开原申请（`/review?run=RUN-0001`）按最新预算条件输出裁定：
  「仍可按曾获准的值继续」或「新的批准要求原复跑停下重新申请」，后者可一键按新凭证重新申请。
  不同条件下的三段实测只追加为 MeasureEvidence（EV-####），可在证据表独立查回，不回写原确认。

台账持久化在独立键 `perf-profile-desk:budget-ledger:v1`，首次打开播种完整复核现场
（REPO-0005 / BVC-0001 旧批准 512B / CHK-0001 已批准快照 / RUN-0001 / BVC-0002 调整为 256B
并要求 stop-reapply / EV-0001、EV-0002）；「重置凭证台账」可恢复。
浏览器内也可通过 `window.__PERF_BUDGET_LEDGER__` 调用 `getLedger`、`approveChecklist`、
`adjustBudget`、`launchRerun`、`addEvidence`、`reapplyRerun`、`captureScript` 等桥接方法。

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `perf-profile-desk:entries` 这一项，或调用 `resetModule(模块)`。
