# 项目文档目录与维护规则

状态：当前规则。复核日期：2026-10-23。受版本管理的 Markdown 已从 41 份收敛至 18 份；22 份过期或重复文档及两份失效 MCP 配置经确认删除；GEMINI.md 按用户明确要求移除，所有代理统一使用 AGENTS.md。

## 日常入口

| 文档 | 职责 |
| --- | --- |
| [项目介绍](../README.md) | 产品能力与代码地图 |
| [安装与启动](../INSTALL.md) | 环境、启动、构建、数据目录与发布验收 |
| [代理指南](../AGENTS.md) | 所有代码代理的唯一入口、版本与提交规则 |
| [维护纪律](../.memory/rules.md) | 文档先行、语言、设计变更格式 |
| [当前设计](../.memory/design.md) | 架构、运行时、设备、数据流和接口的现行约束 |
| [设计变更](../.memory/changelog.md) / [发布日志](../CHANGELOG.md) | 原因与验证 / 用户可见版本变化 |
| [来源登记](architecture/source-of-truth.md) | 定义文件、生成关系、消费者与人工同步点 |
| [CLI 使用](guides/cli-agent.md) | 命令行接入同一运行时 |
| [数据规范](reference/data-contracts.md) | 命名、单位与文件输出 |
| [视觉规范](reference/design-system.md) | 当前令牌、样式及复用约束 |
| [停止与节点扩展](reference/workflow-stop.md) | 公共停止机制与节点接入要求 |
| [教学样式](tutorial-style.md) / [设备课程](tutorial-devices.md) / [SOP 课程](tutorial-proton-sop.md) | 真实组件教学、课程映射与实验来源边界 |

## 固定基线研究

- [功能全景](research/feature-network/README.md)：2026-10-08、2.12.0 的图、证据和问题分类，不代表当前主线验收。
- [版本演进](research/release-evolution/README.md)：用户指定基线、逐提交账本、版本快照与历史证据定位。个人技能持有绘图流程，项目只保存具体数据。

这两个入口随各自数据保留；旧单次任务报告不再各设常驻入口。JSON、HTML、截图、发布基线与测量数据不在本次删除范围。

## 目录

~~~text
.memory/                维护纪律、当前设计、设计变化
README.md / INSTALL.md  产品入口与使用操作
AGENTS.md               所有代码代理的唯一入口
CHANGELOG.md            应用发布记录
doc/
  README.md             本目录与维护规则
  architecture/         来源登记
  guides/               CLI 使用
  reference/            数据、视觉、停止规范
  tutorial-*.md         三份不同职责的教学说明
  research/
    feature-network/    固定基线的功能图与证据
    release-evolution/  逐提交事实与快照
.codex-run/             已忽略的临时核查输出
~~~

## 维护方式

1. 已有主题直接更新；不为每次任务新增文档或根目录交接文件。只有独立读者任务且现有主题无法容纳时才新增。
2. 当前设计写现状，发布日志写版本变化，设计日志写原因和验证。版本值、默认值、契约优先链接定义，禁止重复维护。
3. 修改前核对代码、真实路由和返回值；定义变更沿来源登记检查消费者与生成器，不直接修补生成结果。
4. 架构、接口、设备、数据流、启动或持久化变化，同步 design.md 对应锚点及 changelog.md。目录治理变化使用 `[文档-架构与来源]`。
5. 文档标明状态、来源和复核日期；历史验证只证明当时范围。研究图不会自动随代码更新，未完成项不能写为已通过。
6. 完成前检查链接、引用、设计锚点、版本策略和差异。只改文档时不为形式重跑设备或发布流程；按项目规则提交中文 Git 提交。
7. 不另建 docs/ 正文体系。临时验证放忽略目录；Thales / Term 研究属于同级独立项目，本仓库不管理其材料。

## 历史追溯

以下原件均已核验存在于 Git 提交 `237547c92d4950d857d8cf3c9296e3b55e32e637`，无需再复制成一份大归档。可离线执行 `git show 237547c92d4950d857d8cf3c9296e3b55e32e637:<原路径>` 查看，或从 Git 历史恢复。新设计不受历史任务指令约束。

已移除以下 23 份 Markdown，现存 18 份的职责见上文：

- `doc/insight/1.0.0/README.md`
- `doc/insight/1.0.0/changelog-full-history.md`
- `doc/insight/1.0.0/changelog-summary.md`
- `doc/insight/1.0.0/decisions.md`
- `doc/insight/1.0.0/design-archive.md`
- `doc/insight/1.0.0/design-current-detail-archive.md`
- `doc/insight/1.0.0/frontend_bem_enforcement_audit.md`
- `doc/insight/1.0.0/frontend_checkpoint_2026-06-19_bem_pause.md`
- `doc/insight/1.0.0/lessons-learned.md`
- `doc/insight/1.0.0/next-version-notes.md`
- `doc/insight/1.0.0/运行时间估算与倒计时功能设计.md`
- `doc/insight/2.2.1/README.md`
- `doc/insight/2.2.1/optimization-progress.md`
- `doc/insight/2.2.1/optimization-results-2026-09-08.md`
- `doc/insight/2.2.1/project-assessment-2026-09-07.md`
- `doc/research/desktop-baseline-update-tree-2026-10-07.md`
- `doc/research/execution-diagnostics-2026-10-07.md`
- `doc/research/unroll-modal-redesign-2026-09-20.md`
- `doc/research/update-entry-placement-2026-10-19.md`
- `doc/research/feature-network/findings.md`
- `GEMINI.md`
- `handoff.MD`
- `功能设计.MD`

承接关系：1.0.0/2.2.1 的现行规则已由当前设计和来源登记维护，历史原件保留在 Git；展开、诊断和更新实施规则归当前设计，发布身份由 INSTALL 与演进入口追溯；面积需求归来源登记；功能调查问题分类合入该目录 README；过期交接不再承担当前任务入口。

## 本地目录清理（2026-10-23）

经用户确认删除 `.agents/`、`.playwright-mcp/`、`.pytest_cache/`、`.codex-run/pyinstaller-build/`，共 83,450,141 字节；这些旧任务输出、浏览器验证副本和可重建缓存不属于应用运行依赖。历史记录里的对应本地证据路径不再保证可访问，受版本管理的研究 JSON/HTML/截图未删除。保留 `.git`、`.github`、`.memory`、`.venv` ；`.codex-run` 只保留后续核查可用的脚本和小体积验收记录；用户明确认为 `.git_backup_20260618` 无保留价值，已按要求删除，包含其独有历史对象；当前 `.git` 保留。

本地只用于开发，不常驻保存旧安装包。2026-10-23 已核对远端 2.12.0、2.13.1、2.14.0 的安装包大小和 SHA256 与本地一致；用户同时授权删除未在远端找到的 1.0.0、1.0.5、1.0.6、2.11.2 本地旧安装包。已清理安装目录、提取副本、下载分片和后端发布产物（本阶段 5,554,915,732 字节），保留源码、开发依赖与正式实验数据。今后发布附件确认远端上传及摘要一致后清理本地安装包及打包临时副本。

日常开发通过 INSTALL 中的 `pnpm desktop:dev` 打开 Electron；用户明确停用的 `start-all.bat`、`start-simulator.bat` 已移除。
