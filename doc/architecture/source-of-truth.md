> Thales / Term 研究已独立迁出；本文后续只管理应用项目的来源关系。

# 功能源头与派生关系

状态：当前来源登记与静态核查。归属：各模块维护者；文档维护者负责汇总。最近定向复核：2026-12-03（桌面桥、跨端契约与测量调用链）；各功能验证以各节日期为准。

范围：项目定义与消费关系。初次来源审计基线为 `b084759`（2026-09-20）；后续条目按标注日期维护。2026-10-23 收敛文档为 18 份，历史原件按 doc/README.md 的固定 Git 提交追溯；修正主题入口、生成版本消费者与教学只读校验边界，不代表全量运行或真机验收。

## 怎样理解“源头”

工作流启动校验（2026-10-12）：`runtime/node_validation.py` 定义必需输入及问题定位，参数规则复用测量归一化和炉温限制；`ExecutionPlanner` 组合源节点和展开步骤检查，`AppRuntime.validate_execution_devices` 在执行创建时读取当前连接、扫描及量程。`workflow.py` 定义问题契约并生成 TypeScript，前端沿既有 `runtimeClient` 在运行提示中选择、高亮节点。历史节点配置和节点库创建限制都不能证明启动就绪；隔离后端、浏览器回归、生产界面真实历史加载路径及最终构建已通过，未连接真机。

2026-10-07 修复边界：Furnace 工作流身份由 `ExecutionEngine.execution_id/is_active` 校验，`AppRuntime` 负责新执行接管与旧确认事件拒绝；重置不伪造物理停止。参数控件只暂存输入，失焦前验证有限数；Furnace 响应式网格使用顺序 DOM，寄存器映射仍由原段号决定。此次不增加共享字段、数据库结构或平行状态源。

同一个功能可以有不同职责的源头：契约定义允许什么形状，执行代码决定怎样运行，实时对象持有当前状态，数据库保存已经发生的记录。它们不是互相替代的四份定义。

| 类别 | 判定方法 | 修改方式 |
| --- | --- | --- |
| 定义源头 | 被生成器、调用者或校验器直接读取的规则 | 从这里修改，并检查下游 |
| 自动派生 | 有可定位的生成器、输入和输出 | 改输入后重新生成，不独立手改输出 |
| 人工维护 / 同步 | 内容相关但没有自动生成关系 | 明确各自职责，变更时逐处核对 |
| 运行事实 | 当前进程或设备确认的状态 | 由运行时产生，不从文档或旧缓存恢复物理事实 |
| 持久化事实 | 真实保存的定义、记录和测量产物 | 按身份读取；显示或报告不反向覆盖原始记录 |
| 展示与解释 | 从上述事实计算、筛选、描述的结果 | 不能冒充执行定义或原始测量 |

功能全景研究来源链（2026-10-08）：当前 main 源码/路由/节点定义与本轮隔离验证 → `doc/research/feature-network/source-audit.json`、`verification.json` 与 `graph.json`（人工核对与组织） → `render.mjs` 读取 `graph.json` 和 `network.template.html` 生成 `feature-network.html`。仅生成图形文件的链自动执行；源码功能描述与验证等级不会自动随产品更新。分析基线及证据可用性见该目录 README，不覆盖版本演进事实。

## 来源登记：一个功能从哪里开始，最后到哪里

下表路径相对仓库根目录。行号用于本次核查定位，后续以文件中的符号为准。表内“源头”限定在所写职责，不表示该文件拥有整个功能的所有规则。

| 功能 / 事实 | 定义或事实源头 | 中间文件与关系 | 最终体现 / 更新触发 |
| --- | --- | --- | --- |
| 桌面桥 | `packages/types/src/index.ts` 中的 `ZahnerflowDesktopBridge` 与目录选择结果类型 | preload 实现共享类型，前端使用同一类型声明窗口属性；更新子接口由 `desktopUpdate.ts` 定义 | 改动桥签名时检查 Electron 与前端两个消费者 |
| 应用版本 | [VERSION](../../VERSION) | `scripts/sync-version.mjs:6–45` 同步四个 package、pyproject、uv.lock 根版本，生成后端 `version.py` 及两份 `generated/appVersion.ts` | 后端健康与能力响应、包元数据；改版本运行 `pnpm version:sync`、人工写 CHANGELOG，再 `pnpm version:check` |
| 演进分析事实 | `doc/reference/release-baselines.json` 的用户指定身份；`doc/research/release-evolution/commit-facts.json` 的完整 SHA 记录与既有检查证据 | 个人技能 `git-release-evolution` 持有行为、格式与绘图实现；项目展示输入只维护具体阶段与范围，生成版本快照及图 | 项目不再保存重复流程规则或绘图代码；数据迁移来源和字段缺口见 `doc/research/release-evolution/README.md`。发布登记不替代 VERSION，不由技能自动推进 |
| API / 报告版本 | [protocol.py](../../apps/shared/contracts/protocol.py) 的 `API_VERSION` / `REPORT_VERSION` | `main.py` 构造 FastAPI 元数据；`runtime_api.py` 生成能力响应；`report.py` 定义报告版本字段 | OpenAPI、能力发现、报告载荷；与应用版本和迁移版本独立 |
| 跨端类型 | [共享契约目录](../../apps/shared/contracts) 与 `generate.py` 的手写模板 | `generate.py:98–128` 读取模型字段、alias 和输出要求；生成 `packages/types/src/contracts/`，`src/index.ts` 导出，tsc 编译为 dist | 前端通过 `@zahnerflow/types` 消费；修改契约须显式生成，普通 build 不执行 Python 生成器 |
| 执行失败诊断 | `common.py` 的 `ExecutionFailure`、`RuntimeDiagnosticBundle`；`execution_failure.py` 与执行器阶段捕获 | `AppRuntime` 发布与步骤 JSON 持久化；`diagnostics.py` 白名单投影历史、当前缓存及日志 → `runtime_api.py` 只读接口 → `runtimeClient` | 通知中心分类提示、历史执行本地 JSON 下载；快照不冒充故障当时状态，旧错误不猜测分类 |
| 事件名称与执行状态 | `contracts/events.py` 的事件名、`workflow.py` 的 `EXECUTION_PHASE_VALUES` 和 `EXECUTION_PHASE_SPECS` | Python 直接读取，`generate.py` 生成 TS 事件常量、phase 联合及权限表 | 前端从 `@zahnerflow/types` 导入，订阅事件并派生可用操作 |
| 用户路径默认值 | [settings.py](../../apps/shared/contracts/settings.py) 的 `FilePathConfig` | `generate.py:344` 对默认模型 `model_dump` → TS `DEFAULT_FILE_PATH_CONFIG` → `UserContext.tsx` | 初始化/清空用户路径；这条自动链不覆盖节点测量默认值 |
| 管式炉与流量计的串口选择 | [serial_ports.py](../../apps/python_backend/runtime/serial_ports.py) 枚举转接线，SQLite `serial_port_bindings` 记录经真机确认的归属，`DeviceManager` 提供占用情况 | `SerialPortOption` 由共享契约生成，`GET /api/devices/serial-ports` 经 `runtimeClient.devices.serialPorts` 供两个连接面板使用 | `useSerialPorts` 预选，连接请求携带 `port` 与 `adapterId` 供后端复核。转接线换接仪器时需人工改选并重新验证 |
| 用户档案和设置 | SQLite `users.id` 标识每次创建的档案；`user_settings.py` 负责按用户读取和合并设置 | 桌面从用户列表取 ID，通过 `runtimeClient.users` 传入 `profileId`；`routers/users.py` 按完整用户名定位资源并核对档案 | 切换、保存、删除及测试邮件使用所选档案。按名称调用的客户端可附上 `profileId`，防止旧请求命中后来创建的同名用户 |
| 个人项目信息校验 | [run_metadata.py](../../apps/python_backend/run_metadata.py) 的 `validate_run_metadata` | `routers/files.py` 只读校验接口与 `routers/executions.py` 启动前直接调用；`settings.py` 定义请求/字段错误/结果并生成 TS | 设置面板经 runtimeClient 展示字段错误，运行提示消费同一消息；教学启动同样调用只读接口，不复制规则。显式空值不回填旧配置，非法值不能强制启动；只读文件系统预检不代替执行时写入检查 |
| 节点是否可执行 | [execution_semantics.py](../../apps/python_backend/runtime/execution_semantics.py) 的 `NODE_EXECUTION_SPECS`、高级与结构节点集合 | Planner 校验源节点与展开节点；Engine 按 dispatch 分派；`runtime_api.py` 读取集合 | 实际可执行行为与能力发现；UI 联合类型不决定后端能力 |
| 界面新建节点 | [NodeConfiguration.ts](../../apps/frontend/src/types/NodeConfiguration.ts) 的 `NODE_CONFIGS`、展示表与分组 | `nodeUtilities.ts` 合并静态预设和用户 localStorage/session 预设 → `createWorkflowNode` → canvasStore → 编辑 config | 画布、属性栏、摘要；用户预设仅影响节点创建，不是后端缺省 |
| 工作流输入和身份 | `contracts/workflow.py` 的请求模型；[workflow_identity.py](../../apps/python_backend/workflow_identity.py) 的归一化与指纹 | `routers/executions.py` 先规划后归档；节点 type/config 生成指纹，忽略临时节点 ID；每次执行另存 workflow_snapshot | 名称与收藏来自当前工作流定义。改名时由 `workflow_features.py` 同步更新地图索引；历史报告从执行快照读取当时的名称、操作者和 commandSource |
| 展开与执行计划 | [execution_planner.py](../../apps/python_backend/runtime/execution_planner.py) 的 `plan`，`loop_unroller.py` 的展开与验证 | 创建/预览/估算共用 Planner 实现；循环、块、高级节点与测量边界展开，产出 ExecutionPlan；Engine 消费这次执行的计划 | `useUnrollPreview`、展开窗口、实际步骤与报告索引；三次 HTTP 请求不保证复用同一对象，前端不另算执行顺序 |
| 展开分栏中的块内循环 | `loop_unroller.py` 为每个块实例记录进入时的外层循环数 `blockPath[].outerLoopDepth`，`workflow.py` 说明来源条目的含义 | 前端按后端顺序建树，区分相邻块内的同名循环，跨块外层循环连续 | 块来源是可扩展字典；旧记录可没有该字段。显示分组不改变执行索引 |
| ETA 与倒计时 | [execution_eta.py](../../apps/python_backend/runtime/execution_eta.py) 的估算规则和历史时长，测量参数复用 `normalize_measurement_parameters` | recorder 仅对合格成功步骤学习 → SQLite `node_duration_estimates` → 下次计划预测 → 含画布来源、边界、偏移及绝对定时的时间线 → 运行快照完成/跳过/实测事实 | App 中唯一 `useWorkflowTime` 请求与计时 → `workflowTimeModel` 公共插值和节点汇总 → 底部栏与属性栏；前置等待计入预计开始，自动边界只进入工作流总量，失败不回填当前时间，真机预测不等于实测数据 |
| 普通测量参数 | [zahner/logic.py](../../apps/python_backend/devices/zahner/logic.py) 的别名表、缺省及 `normalize_measurement_parameters` | 工作流展开、启动校验、估时及真机和模拟驱动调用同一归一化函数；真机分派到 measure 方法，调用 thales_remote | 仪器测量及结果文件；与 UI 预设分开维护，真机路径转换只在调用边界 |
| 测量输出目录与文件名 | [runtime/output_paths.py](../../apps/python_backend/runtime/output_paths.py) 的 `build_output_path` / `build_advanced_node_folder_name`；`devices/zahner/logic.py` 的 `build_filename`；工作流环境标签唯一规则源为 [filename_environment.py](../../apps/python_backend/runtime/filename_environment.py) | `ExecutionControl.filename_temperature_band` 保存本次实际执行且运行确认成功的温度工步上下文；`NodeExecutor._filename_environment` 分别读取有效 Furnace/MFC 状态，调用 `workflow_filename_environment` / `gas_filename_value` 判定标签，再注入既有命名生成器。标签按当前温区、标称流量及实测值选择，不再概括为只取实测、不取设定；规则数值、十进制比较和整数取整只在该源文件维护 | 已接入（2026-10-15），生产差异已通过主审，59 项隔离验证与 5 项独立验收通过；后者覆盖四种高级节点各两个实际展开工步的单文件与原始精度及读取取消透传。脚本先隔离数据库，未连接真机。现有格式见 [测量输出文件命名复核](../reference/data-contracts.md#测量输出文件命名复核)；文档不另定义阈值。气名排序、秒级时间、CSV 精度与列、普通存储及气体控制不变；高级父执行沿用同一单 CSV，不因后续标签变化重命名或重开；不证明真机 EIS 的重名处理 |
| 属性栏参数别名 | 同一 `logic.py` 的 `_PARAMETER_ALIASES` 字面量 | `contracts/generate.py` 静态读取并生成 `MEASUREMENT_PARAMETER_ALIASES`；属性栏、画布展示及 canvasStore 消费 | 导入规范字段按后端优先级显示，编辑界面别名同步已有规范字段；不复制手写映射、不在生成时导入真机模块。2026-10-15 删除未被命名器使用的自定义文件名别名、缺省和属性标签；实际自动命名路径不变 |
| 高级节点参数 | [zahner/logic.py](../../apps/python_backend/devices/zahner/logic.py) 的归一化和 [loop_unroller.py](../../apps/python_backend/loop_unroller.py) 的高级展开 | 先复用归一化，再生成 chrono 子节点及明确时长、采样、极化值，规划检查实际子步骤 | switching / step ramp 的实际子步骤；非法输入不能靠展开缺省掩盖 |
| 活跃执行 / 设备连接 | [app_runtime.py](../../apps/python_backend/runtime/app_runtime.py)、`device_manager.py` 和实际设备对象 | AppRuntime 推进状态版本、记录并广播；DeviceManager 管理连接代次，直接导入真机/模拟类 | HTTP/Socket 快照 → runtimeClient → bridge / 设备 hooks → UI；重启前的 DB 快照不能证明当前物理连接 |
| 数据库结构与迁移 | [database_schema.py](../../apps/python_backend/database_schema.py) 的 `TABLES`、`SCHEMA_OBJECTS`、`SCHEMA_VERSION` 和迁移函数 | `database.py` 开库调用迁移；事务写入 schema，`PRAGMA user_version` 记录已应用版本 | SQLite 表、索引和健康响应；改结构必须有迁移，不能仅修改 TABLES 后指望已升级库自动补齐 |
| 已执行事实 / 报告 | SQLite 执行、步骤、警告、产物关联与实际测量文件；`report.py` 定义报告形状 | `execution_recorder.py` 存储 → `report_service.py` 查询并在历史读取边界归一化 → `ExecutionReport` → runtimeClient → `reportDataBuilder.ts` | 实验记录、预览和 PDF；前端按物理路径去重展示，后端保留不同节点的来源关联。中断实验缺失的结束时刻与耗时由报告保留为空，预览和导出标为未记录 |
| 实时曲线 | 仪器返回的 measurementData / eisDataReady，`workflow.py` 描述载荷 | AppRuntime 丰富执行身份 → `useMeasurementStream.ts` / `useEisData.ts` 内存缓存 → `MeasurementChart.tsx` | IVT / EIS 图；Nyquist 显示 `(z_real, -z_imag)`，nodesReset 清缓存；图表缓存不是永久归档 |
| CLI / 能力发现 | [CLI main.py](../../apps/zahnerflow_cli/main.py) 的命令映射；后端真实路由与语义表 | urllib client 发送 HTTP；`runtime_api.py` 混合读取模型/语义表及手写 `DEVICE_CAPABILITIES`；设备子命令在 `routers/devices.py` 手写分派 | CLI 输出、App 同步、OpenAPI；CLI 不导入 DB/驱动、不自行展开、不自动启动服务 |
| 主题选择 | `state/appStore.ts` 的 `theme`，沿用 `app-storage` | `main.tsx` 首次渲染前应用；`UserSettingsModal.tsx` 选择背景，`appStore.setBackgroundPalette` 同步主题和 `data-theme`；背景和图表订阅同一状态 | `_tokens.scss` 提供明暗配色，不增加后端用户设置或数据库字段 |
| 样式与视觉规则 | [样式目录](../../apps/frontend/src/styles) 的 `_tokens.scss`、`_base.scss`、`_light-theme.scss` 与模块；[视觉规范](../reference/design-system.md) 记录人工约束 | `main.scss` 按层加载 → Vite/Sass 输出 CSS；`check-design.mjs` 只检查定义范围 | 工作台与组件外观；Markdown 不生成 SCSS，静态规则不代替视觉检查 |

执行命令收口（2026-10-12）：`executionStateBridge.ts` 的 `receiveSnapshot` 统一接收 Socket 和既有 `GET /api/runtime/snapshot` 结果；启动、暂停、恢复、取消及重置完成后读取后端状态，停止中持续复核至终态。`runtimeId/snapshotSequence` 由 AppRuntime 生成；请求 pending 与后端 phase 分开，不能用 HTTP 命令回执伪造 phase。工具栏清空通过 App 的重置回调复用样品清理，确认空闲后再修改草稿。字段定义、共享契约和数据库来源链不变。

### 生成命令与可复现边界

| 目的 | 根目录命令 | 明确边界 |
| --- | --- | --- |
| 同步应用版本 | `pnpm version:sync` | 不写发布日志，不修改 API / 数据库版本 |
| 生成共享 TS 契约 | `uv run python -m apps.shared.contracts.generate` | 模型与生成器内手写模板共同决定输出；随后构建和核对实际载荷 |
| 编译共享类型 | `pnpm --filter @zahnerflow/types build` | 编译现存 TS，不自动运行上行命令 |

Thales / Term 提取工具与研究派生链已迁出至同级 `thales-reverse-engineering/`，不再属于本来源登记；本仓库不要求存在或运行其提取脚本。

## 桌面更新来源（2026-10-19）

桌面更新 IPC 类型唯一来源是 `packages/types/src/desktopUpdate.ts`，由共享类型包编译后供主进程、preload 与前端使用；它不属于 Python 业务 API，不增加 Python 契约或数据库字段。当前应用版本仍由根 `VERSION` 同步生成。GitHub 正式 Release 是远程版本、资产 ID/大小/摘要的来源；`apps/desktop/src/updates/release.ts` 校验版本和平台产物，`UpdateManager` 唯一维护进度和完成路径。HTTPS DNS 返回地址只作为带 TTL 的候选，不作为发布配置。下载缓存不等于已验证安装包，只有整包摘要一致后才导出到下载目录。

## 功能源头与派生关系图

实线标注生成、导入、调用或存储，虚线表示人工同步、解释或核查。文档的目录和维护规则见[文档目录](../README.md)。

```mermaid
flowchart TD
    subgraph Version["版本与接口定义"]
        V["VERSION"] -->|读取| VS["scripts/sync-version.mjs"]
        VS -->|同步或生成| VO["包版本 / uv.lock 根版本 / version.py / appVersion.ts"]
        PY["apps/shared/contracts/*.py"] -->|模型与常量输入| GEN["generate.py · 含手写联合类型"]
        GEN -->|生成| TS["packages/types/src/contracts/*.ts"]
        TS -->|tsc 编译| DIST["packages/types/dist"]
        DIST -->|导入类型与常量| FRONT["前端与桌面消费者"]
    end
    subgraph Flow["工作流定义到实际执行"]
        UI["NodeConfiguration.ts · 界面预设"] -->|创建与编辑| NODES["工作流节点 JSON"]
        CLI["CLI / 外部调用者"] -->|提交| NODES
        NODES -->|请求校验| REQ["共享请求模型 / HTTP 路由"]
        PY -->|导入模型| REQ
        REQ -->|调用| PLAN["execution_planner.py"]
        SEM["execution_semantics.py · 可执行语义"] -->|注册与约束| PLAN
        EXP["loop_unroller.py / execution_eta.py"] -->|展开与估时| PLAN
        PLAN -->|计划交付| RT["AppRuntime / ExecutionEngine"]
        RT -->|进程内调用| DM["NodeExecutor / DeviceManager"]
        DM -->|调用已选设备| DRIVER["Zahner 真机或模拟驱动"]
        DRIVER -->|归一化测量参数| LOGIC["zahner/logic.py"]
        DRIVER -->|真机测量| THALES["thales_remote / Term / 仪器"]
        UI -. "变更需核对，非自动同步" .-> LOGIC
        GEN -. "节点集合需人工核对" .-> SEM
        SEM -->|生成节点能力信息| CAP["runtime_api.py · 能力发现"]
        DEVICECAP["DEVICE_CAPABILITIES · 手写设备表"] -->|读取| CAP
    end
    subgraph Facts["运行事实、存储与展示"]
        DRIVER -->|测量与状态返回| RT
        RT -->|状态快照和事件| CLIENT["runtimeClient.ts / executionStateBridge.ts"]
        CLIENT -->|水合与增量更新| STORE["前端 store / selectors"]
        STORE -->|派生展示| VIEW["画布 / 进度 / 实时曲线"]
        SCHEMA["database_schema.py · DDL 与迁移"] -->|建库与迁移| DB["SQLite · 记录与 user_version"]
        RT -->|经记录器存储| DB
        DB -->|查询与映射| REPORT["report_service.py"]
        REPORT -->|生成报告载荷| REPORTUI["实验记录 / 报告预览与导出"]
    end
    subgraph Rules["共享规则与外观"]
        PHASE["workflow.py · EXECUTION_PHASE_SPECS"] -->|直接读取| SEM
        PHASE -->|生成 EXECUTION_PHASE_SPECS| PHASETS["packages/types/src/contracts/workflow.ts"]
        PHASETS -->|经共享类型包导入| TSPHASE["executionStateModel.ts"]
        TSPHASE -->|派生可用操作| VIEW
        LIMIT["contracts/furnace.py · 炉温、段数和速率"] -->|直接导入| BACKLIMIT["devices/furnace/limits.py"]
        LIMIT -->|生成 FURNACE_LIMITS| LIMITTS["packages/types/src/contracts/furnace.ts"]
        LIMITTS -->|经共享类型包导入| LIMITCOPY["temperatureLimits.ts"]
        STYLE["_tokens.scss / _base.scss / main.scss"] -->|Sass 编译| CSS["构建 CSS"]
        CSS -->|渲染样式| VIEW
    end
    RT -. "核对实现" .-> DESIGN[".memory/design.md / reference/ / 本登记"]
```

工作流测量由进程内的节点执行器调用设备对象。应用版本由前端更新入口和 Electron 主进程分别读取各自生成的 `appVersion.ts`。

## 核查结果：哪些已修正，哪些仍需代码层处理

### 初次整理已修正的文档问题（2026-09-20）

| 问题 | 处理结果 |
| --- | --- |
| 使用、研究、历史正文混在 doc 根目录 | 16 份正文归入 guides / reference / research / insight，增加统一目录和专题入口，修复引用 |
| README 与 INSTALL 各自维护操作说明，INSTALL 仍称 1.0.0、pnpm 8，并引用不存在的测试目录 | 操作集中到 INSTALL，按当前脚本和环境声明核对；README 保留概览与导航 |
| `.memory/design.md` 写 API 4.0.0，源码为 4.1.0 | 设计改为引用 `protocol.py` 的定义，不继续维护第二份当前数值 |
| 数据规范把 `PRAGMA user_version` 当成迁移定义 | 改为 `database_schema.py` 定义迁移，pragma 仅保存已应用版本 |
| 设计把高级展开参数概括为已完全统一 | `[设备-驱动调用]` 明确现有独立读取边界，保留禁止继续新增重复规则的要求 |
| 设计中旧执行 ID 过滤描述与新的外部执行快照规则冲突 | 完整快照以 runtimeId / snapshotSequence 接收；增量事件按 executionId 过滤，二者分开说明 |
| GEMINI 重复代理约束、历史链接指向已删除 TS 展开器 | 初次整理时 GEMINI 仅指向 AGENTS；2026-10-23 按用户要求移除该冗余入口，统一使用 AGENTS.md；旧展开器路径仍作为历史记录 |

### 仍然存在的人工维护边界与风险

下表不是“全部发现了故障”。它区分现有行为差异、重复维护与验证覆盖不足；本次未修改这些业务代码。

| 项目 | 已核实的证据 | 后续维护要求 |
| --- | --- | --- |
| 节点类型与执行能力 | `workflow.py` 的 `NODE_TYPE_VALUES` 同时定义 Python 的 `NodeType` 和生成的 TS 联合类型；`execution_semantics.py` 注册执行能力，`NodeConfiguration.ts` 配置可见节点 | 新节点还需核对实际执行和界面入口 |
| 两套 EIS 初值确实不同 | UI 新建预设与 `logic.py` 的驱动缺省仍分别维护 | 工作流启动要求频率、振幅及启用后的偏置明确填写；可选扫描策略继续采用缺省。直接驱动归一化的缺省不代表空工作流配置可运行 |
| 其他入口也有缺省差异 | UI chronoamperometry 采样 0.1 s、后端 common 为 1 s；UI voltage_ramp 为 -0.5→0.8 V / 130 s，后端为 0→1 V / 60 s | 维护参数说明时注明入口，不写无来源的“统一默认值” |
| 高级展开已复用归一化 | `loop_unroller._expand_advanced_node` 读取规范值，生成子步骤时明确覆盖两种字段形式 | 变更继续检查源输入和生成的实际参数，不重新加入 `_float_config` 的静默回退 |
| 执行状态展示 | 后端 `EXECUTION_PHASES` 与前端 `executionPhases` 均派生自共享的 `EXECUTION_PHASE_SPECS` | 前端 `PHASE_UI_META` 单独维护标签、说明和颜色 |
| 炉子约束 | `contracts/furnace.py` 定义炉温、段数及速率范围；`ProgramSegmentId` 和 `ProgramSegment` 定义用户段号、0.1℃ 温度精度和段时间 | 设备层 `limits.py` 复用契约校验预设和公开程序写入，并检查重复段号；手动跳段复用同一段号规则。前端从生成的 `FURNACE_LIMITS` 读取范围 |
| 契约生成检查 | 类型包 build 运行版本检查和 tsc；`uv run python -m apps.shared.contracts.generate --check` 会生成到临时目录并对照受控文件 | 修改契约时显式运行生成检查 |
| 设备接口发现不完整反射 | `devices.py:42` 是多方法通配路由，内部手写子路径分派；AppRuntime 的 `DEVICE_CAPABILITIES` 也为手写 | 设备功能变更检查路由、能力表、驱动与客户端，不能声称 OpenAPI 列全每个设备操作 |
| 类型描述不等于输出强校验 | 设备 envelope 没有对应 `response_model` / `model_validate`；执行 snapshot 与报告 HTTP 则声明输出模型 | 分别记录校验覆盖，生成 TS 不会保留所有 Pydantic 数值限制，也不会自动校验运行数据 |
| 生成版本已有直接消费者 | 前端 `UpdateControl.tsx` 与桌面 `main.ts` 均导入 generated/appVersion.ts 的 `APP_VERSION`；后端消费 version.py | 由 VERSION 同步生成，禁止独立修改；2026-10-23 已静态核对 |
| 契约注释已校正生成方向 | `workflow.py` 顶部说明 Python 定义经 generate.py 生成前端类型 | 修改源定义后显式生成，不反向维护生成类型；2026-10-23 仅修注释 |

### 初次验证与范围（2026-09-20 历史记录）

完成了文档链接存在性、Mermaid 语法解析、版本一致性检查，以及关键源文件/生成写入点的交叉核对。当时的研究筛选脚本生成了 728 条分类及 22 个副本；该研究现已迁出，不属于本项目当前验证。详细命令与最终结果记录在 `.memory/changelog.md` 的 `[文档-架构与来源]` 条目。

未进行真机通信、全量契约重新生成对比、数据库迁移、应用构建或视觉验收。这些没有因纯文档整理而自动获得验证。本登记里的参数差异和人工同步点仍是后续维护要求，不是已经修复的代码。

## 后续维护规则

历史同步复核（2026-10-23，基线 `7886597`）：检查 `VERSION` 的 Git 变更，2.11.0 至 2.14.0 共 14 次版本变更提交均同时修改 `.memory/design.md` 与 `.memory/changelog.md`；抽查 2.12.4 停止机制、2.13.0 高级节点单文件、2.14.0 桌面更新的实际文档差异，与对应主题一致。`rules.md` 最近修改于 2026-09-20，它维护协作纪律，不要求每个版本改动。本次证明有持续同步记录，不代表逐条验证全部历史版本与当前代码完全一致。

1. 新增一个功能，先登记其定义文件、符号、消费者、生成命令及最终展示；没有生成器的关联写“人工同步”。仅列文件名不能证明来源。
2. 新增节点同时核对契约生成器、执行语义、界面配置、高级展开和设备参数。界面可选并不证明后端可执行，TypeScript 类型通过也不证明 Python 已接受该语义。
3. 协议变更先改契约定义，再显式运行生成器、审查输出并构建。接口类型不代替路由实际校验；新增设备端点要同时核对路由分派与能力发现表。
4. 改默认值必须说明改的是“新建节点预设”还是“缺失参数时的后端行为”；未经确定不能把两者机械合并。高级节点的输入与展开后子节点分别核对。
5. 数据库结构改定义和迁移；`user_version` 是已应用版本记录。图表、报告、快照和缓存不得成为重新定义历史测量的依据。
6. 文档移动要检查生成器输出路径。研究材料同时记录原件、哈希、脚本、摘录和结论方向；缺少本地材料时标明无法复现，不能用报告代替原件。
7. 设计变化同步对应锚点和演进记录；完整文档流程见 [统一文档规则](../README.md)。本登记记录的代码风险需单独实现和验证，不因文档写清楚就视为修复。

## 教学功能来源

| 职责 | 源头 | 消费与派生关系 |
| --- | --- | --- |
| 操作与外观 | 前端既有 Canvas、Toolbar、RightPanel、用户设置、展开预览、图表与报告组件 | 普通操作与 TutorialRunner 使用同一控件和业务处理 |
| 教学视觉引导 | [TutorialRunner.tsx](../../apps/frontend/src/components/tutorial/TutorialRunner.tsx) 与 _tutorial.scss | 逐帧定位真实控件；仅遮罩、描边与光标标注，源组件不缩放，不显示镜像窗；样式基线见 [教学样式](../tutorial-style.md) |
| 课程步骤 | [tutorialLessons.ts](../../apps/frontend/src/components/tutorial/tutorialLessons.ts) | 课程元数据与完整演示步骤；outline 必填并引用 tutorialOutlines.ts 的总结性阶段，目录只读取 outline，演示与验收只读取 steps；不加载视频 |
| SOP 综合课程 | 用户提供的 LAB-ELEC-001 V1.0 与 [课程映射说明](../tutorial-proton-sop.md) | protonSopLessons.ts 定义四章、教学前置模板及操作检查；原文未给定值不能当作已确认实验参数 |
| 教学数据 | [tutorialScenario.json](../../apps/frontend/src/components/tutorial/tutorialScenario.json) | Python 模拟器采集，TutorialRuntime 读取和重放；不是独立执行规划算法 |
| 设备连接与控制 | [deviceLessons.ts](../../apps/frontend/src/components/tutorial/deviceLessons.ts) 与 [课程说明](../tutorial-devices.md) | 使用现有管式炉、MFC 窗口、连接面板和设备 hook；tutorialDeviceScenario.json 存放 Python 模拟器真实路由采集结果，含缺失实验信息的 409 响应 |
| 会话生命周期 | [tutorialSession.ts](../../apps/frontend/src/components/tutorial/tutorialSession.ts) | 切换数据源，保存和恢复既有组件所消费的数据与界面状态 |
| 请求与事件 | [runtimeClient.ts](../../apps/frontend/src/runtimeClient.ts) | 同一通信入口与实际 Socket；教学允许真实规划预览、ETA 和运行信息只读校验，其他教学写请求由隔离运行时处理 |
| 步骤规划 | Python ExecutionPlanner | 正常操作和教学请求均调用同一后端预览与 ETA 接口 |

更新规则：改动真实组件后核对教学脚本定位与步骤结果；改动场景、步骤或可见行为后重新验收；录屏仅作开发证据，不随应用发布。验收脚本、截图、录屏原始文件存放忽略目录 `.codex-run/tutorial/`，不进入仓库测试目录。

### 报告测量曲线

跨执行对比复用各执行的 `measurementCurves` 和 `pathConfig.electrodeAreaCm2`。[对比曲线与 CSV](../../apps/frontend/src/components/report/comparisonCurves.ts) 负责单位换算、分组和长表数据。对比请求可用 `include_environment=false` 省略环境历史。普通报告从 [环境归档读取](../../apps/python_backend/report_environment.py) 取得执行期间的炉温 PV 和各气路实测流量。选择工步时按后端记录的起止时间查询，对应 `GET /api/executions/{id}/steps/{unrolled_index}/environment`。

执行步骤归档的 csvPath/outputFile → report_measurements.py 只读解析 → report.py 的 measurementCurves → 生成 TypeScript → reportDataBuilder → reportCharts → 报告预览与 HTML/PDF。模式与温度来自 workflowSnapshot.nodes 的显式 group.label（发电/电解、温度及模拟条件标签），按模式和测量类型叠加不同温度；颜色区分温度，线型/点型区分重复轮次。未声明温度的工作流不推断温度，不混入温度对比组。真实测量 CSV 与模拟 CSV 按各自已知列名读取；前端不依赖实时缓存恢复历史曲线。ReportMeasurementChart 挂载交互 ECharts 并随容器缩放，关闭时释放；程序内不以图片替代图表。导出通过实例捕获当前图例/缩放状态，独立HTML生成调用使用同一图表配置离屏渲染。

### 高级节点单文件写入（2026-10-15）

定义源头：`apps/python_backend/devices/zahner/advanced_node_sink.py` 的 `AdvancedNodeSink` 持有一个父执行一次的生命周期（排他创建、一次表头、逐点 `flush()`、收尾 `fsync()`/`close()`、常量内存统计与有限值校验）；文件路径由既有 `logic._prepare_output_path` 生成基础名后拼接本执行 `execution_id` 与首个展开工步身份，`build_filename` 不新增身份分支。子步骤身份来自 `loop_unroller.py` 的展开步骤，真机分支在 `logic.measure_chrono`、模拟分支在 `simulator_device._measure_dc` 消费同一句柄；同一次父执行的子工步复用同一 sink（按 `parentNodeId` 与 `iterationPath`/`blockPath` 判定），工步边界不新建文件；`real_device.measure` 与 `simulator_device.measure` 对高级路径不再整表调用 `_calculate_stats`。范围只限 `galvanostatic_step_ramp`、`potentiostatic_step_ramp`、`galvanostatic_switching`、`potentiostatic_switching`；普通 OCP、CA/CP、LSV、EIS 的文件与仪器行为不变，不引入整工作流统一 CSV。运行时接线由 `execution_engine.py`、`node_executors.py`、`execution_resources.py` 负责，引擎收尾只调用通用资源 `close`，失败或取消步骤保留相应终态及已落盘部分结果，并保留 `csvPath` 与本工步已保存点数。消费者：`report_measurements.py` 按 `Step` 列流式分派恢复各工步曲线，不物化整表 `rows`，总文件 >32 MiB 而单工步仍可报告。验证：写入层隔离单元与普通回归 17 项、正常集成 75 项、故障注入与工步间确定性停止 49 项、报告读取 15 项、报告/取消 focused 40 项通过；常量内存只指保存端与在线统计，报告 `points` 数组仍按既有契约随展示点数增长；未连接真机。

### 有效电极面积（2026-09-23）

定义：shared/contracts/settings.py 的 FilePathConfig.electrode_area_cm2，可空且必须为有限正数。generate.py 生成跨端类型和默认值。字段沿现有 filePath 传输，但样品名称和面积仅保留当前前端会话，用户配置落盘清空、读取忽略旧值；程序启动和成功重置清空两项，项目或样品切换清空面积；后端对未显式给新面积的样品切换也清空。执行请求解析支持明确 null，不能回填旧面积。

数据链：UserSettingsModal → UserContext → useWorkflowExecution → routers/executions.py → executions.path_config JSON。执行开始时同时冻结到 ExecutionSnapshot.electrodeAreaCm2，实时 MeasurementChart 只消费执行值；report_service 从执行归档读取，reportDataBuilder 将面积传到 reportCharts，ReportPreview 与 HTML/PDF 共用换算。配置变更不回写历史执行。既有 JSON 文档增加可选字段，表结构与 schema_version 不变，不需 SQL 迁移；旧数据按 null 读取，不假定面积为 1。

显示规则：电流 I/S（A/cm²）、功率 U×I/S（W/cm²）、阻抗实虚部与模值 Z×S（Ω·cm²），电压、频率、时间及相位不变。原始缓存、CSV、设备参数均保持原单位。报告保留模式符号显示规则并归一化最大点标注；导出固定白底且保留图例与缩放。实时 EIS 模值由归一化实虚部计算。无面积时显示 A/W/Ω。

教学：独立 TutorialRuntime 配置提供 0.5 cm²，课程演示面积填写；执行快照冻结教学请求值，示例历史报告独立声明面积；退出恢复真实用户配置。当前功能不建立样品档案，不自动记忆不同样品面积，不新增密度控制参数或能量积分。

## 工作流停止来源链

共享 `contracts/workflow.py` 定义 phase 与命令权限，`execution_semantics.py` 据此构造运行时状态语义，并定义节点执行规范及必填停止策略；`execution_control.py` 持有每次执行独立的控制令牌；`node_executors.py` 注册节点设备行为并负责局部清理；`execution_planner.py` 在创建执行记录前验证可调度契约；`execution_engine.py` 统一调度和终态，`AppRuntime` 发布及持久化执行事实。前端命令协调器与状态桥通过同一 `runtimeClient` 消费后端快照，不按节点类型判定是否已停止。维护说明见 [工作流停止与节点扩展](../reference/workflow-stop.md)，该文档解释上述源码，不另定义状态机。
