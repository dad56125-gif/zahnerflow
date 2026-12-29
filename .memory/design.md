# 当前设计

本文只描述 ZahnerFlow 当前正在使用的设计逻辑。它是后续修改架构、运行拓扑、数据流、接口契约、设备行为、启动行为和持久化方式时的设计入口。

全篇静态复核：2026-10-23，代码基线 9af023d、应用版本 2.14.0。覆盖下列 28 个设计锚点，电极面积说明已并入设置、执行、报告和教学条目。仅更新现有文档；此次没有运行应用交互、实际下载、模拟实验或真机验收。

核查方式：以各条目归属文件及其实际调用链为准，区分已实现行为与维护约束。历史测试计数、任务过程和局部视觉调整不再重复存放于当前设计，历史背景按 changelog.md 的锚点查询。

## 锚点索引

- `[前端-微教程]`：真实组件教程与隔离存储。

- `[文档-架构与来源]`：文档分类、定义来源与派生链维护入口。
- `[产品-运行拓扑]`：Web 前端、Electron 桌面壳和 Python 运行时的当前组合方式。
- `[桌面-Electron壳]`：Electron 主进程、preload bridge 和桌面运行时边界。
- `[桌面-手动更新]`：底部版本入口、GitHub 检查和可校验的直连安装包下载。
- `[桌面-窗口布局]`：无边框窗口、窗口控制按钮和桌面 chrome 高度。
- `[运行时-Python后端]`：Python 后端进程承载 REST、Socket.IO 和本地运行时。
- `[运行时-AppRuntime]`：`AppRuntime` 是进程内协调对象。
- `[设备-连接路由]`：设备连接入口由连接参数决定。
- `[设备-驱动调用]`：设备驱动由 Python 运行时直接调用。
- `[设备-高级节点单文件]`：四种高级节点一次父执行一个 CSV，逐点追加、收尾同步。
- `[设备-炉子程序段]`：Furnace 30 个硬件段中，1-27 属于用户程序，28-30 专用于点变温节点。
- `[设备-runtime状态契约]`：设备实时状态统一使用 runtime envelope。
- `[执行-状态机]`：工作流执行是本地、单用户、进程内执行。
- `[执行-计划]`：所有执行相关入口使用同一后端规划器；一次执行消费其启动时生成的计划。
- `[执行-展开与ETA]`：展开、进度、ETA 和报告明细以后端展开事实为准。
- `[工作流-身份]`：工作流定义由节点结构和参数指纹确定。
- `[数据-SQLite]`：SQLite 是本地持久化边界。
- `[接口-命令行接入]`：CLI 与 Agent 通过同一运行时接入。
- `[接口-前端契约]`：前端通过统一 runtime client 访问后端契约。
- `[接口-事件契约]`：Socket.IO 自定义事件名称由共享契约统一维护并供两端运行时引用。
- `[接口-用户设置]`：用户设置由后端默认值和归一化规则形成完整文档。
- `[前端-应用骨架]`：前端应用由顶栏、左右栏、画布、状态栏和浮层组成。
- `[前端-派生与展示规则]`：执行展示、设备就绪、节点图表能力和参数摘要使用统一选择器或配置表。
- `[前端-设计规范]`：核心令牌、Sass 模块与复用边界。
- `[前端-浮层系统]`：modal、dropdown、notification 和 chart modal 使用统一浮层边界。
- `[报告-实验记录]`：实验记录以工作流为主轴展示定义、执行、报告和地图。
- `[启动-运行入口]`：开发、桌面开发和发布构建的当前入口。

## [产品-运行拓扑]

当前规则：ZahnerFlow 当前由 React Web 前端、Electron 桌面壳和 Python 后端运行时组成。日常入口为 Electron，由桌面壳承载前端并管理 Python 业务后端；代码仍保留 Vite 浏览器开发入口。单进程约束指 Python 业务运行时，不表示 Electron 与 Python 合为一个操作系统进程。

归属文件：`package.json`、`apps/frontend/package.json`、`apps/desktop/package.json`、`apps/desktop/src/main.ts`、`apps/python_backend/main.py`。

允许变化：可以调整开发脚本、构建脚本或打包资源路径，但必须保持前端、桌面壳和 Python 运行时之间的职责清晰。

禁止事项：前端不得直接承担设备执行、持久化写入或后端展开事实；桌面壳不得承载业务执行状态。

## [桌面-Electron壳]

当前规则：Electron 主进程创建无系统边框 `BrowserWindow`，在开发模式加载 Vite 地址，在打包模式加载前端静态文件。主进程负责启动后端进程、停止后端进程、选择目录、返回运行时基础地址和转发窗口控制状态。桌面端持久化目录固定为 `app.getPath('appData')/ZahnerFlow/data`，Electron 创建目录后将其真实绝对路径通过 `ZAHNERFLOW_DATA_DIR` 传给 Python。应用首次启动时先等待 `/health` 确认后端报告的实际目录一致，再创建首窗；首窗加载后才注册应用激活时的窗口重建。仅当目标数据目录不存在时，现有迁移逻辑会从含 app.db 的旧 backend-data 目录复制数据并保留来源。Windows 开发模式退出时主进程终止本次 uv 和 Python 子进程树；安装版及其他平台向本次后端子进程发送终止信号；这不保证强制终止时 Python 生命周期清理或设备停止已完成。窗口启用 contextIsolation、禁用 nodeIntegration，但 sandbox 为 false。

归属文件：`packages/types/src/index.ts` 定义桌面桥类型，`apps/desktop/src/preload.cts` 实现桥，`apps/frontend/src/desktopBridge.ts` 声明前端窗口类型，`apps/desktop/src/main.ts` 处理主进程调用。

允许变化：可以扩展 preload bridge 的桌面能力，但必须通过显式 IPC 暴露，不能让前端获得 Node 运行时能力。

禁止事项：禁止在 React 组件中直接使用 Electron 或 Node API；禁止绕过 `window.zahnerflowDesktop` 新增第二套桌面桥。

## [桌面-手动更新]

当前规则：底部版本号打开“版本与更新”，只有用户点击才检查或下载。Electron 主进程的 `UpdateManager` 唯一持有版本结果、进度、错误和已校验路径，通过既有 preload bridge 的 `updates` 暴露固定操作和递增 revision 快照；界面拒绝旧回包。当前版本仍由 `VERSION` 同步生成。更新只访问 `dad56125-gif/zahnerflow` 的正式 GitHub Releases，支持 `release/vMAJOR.MINOR.PATCH`、`vMAJOR.MINOR.PATCH` 和裸版本标签，版本必须比当前版本高才可下载。当前下载目标仅为 Windows x64 的对应命名安装包，并要求官方资产 SHA256；其他平台仅检查并说明下载限制，浏览器模式明确提示使用桌面版。

下载边界：应用独立 HTTPS 请求使用国内 HTTPS DNS 与系统解析产生的公网 IPv4 候选，保留原域名、SNI 和证书校验；不修改系统 DNS、hosts、代理或业务运行时通信。经 GitHub asset API 获取官方附件地址，下载只跟随官方 CDN；安装包以有限并发分段，按精确 Content-Range、ETag 和大小校验后保留断点，超时或取消后可续传。缓存位于 Electron `userData/updates` 的资产 ID 与摘要目录；完成后校验整包 SHA256，再保存到系统下载目录的 `ZahnerFlow` 唯一子目录，避免覆盖已有文件。仅允许打开已完成文件的所在文件夹，不执行安装文件。应用退出会取消更新请求，已完成分片保留；关闭更新浮层不取消后台下载。版本结果、进度和任务状态只在内存中保存，重启后需重新检查并发起下载，匹配资产与校验信息后复用磁盘分片，不恢复上次界面任务。

归属文件：`packages/types/src/desktopUpdate.ts`（桌面专用手写类型）、`apps/desktop/src/updates/`、`apps/desktop/src/preload.cts`、`apps/frontend/src/desktopBridge.ts`、`apps/frontend/src/components/updates/UpdateControl.tsx`、`apps/frontend/src/styles/_updates.scss`。

允许变化：优化候选选择、并发与重试上限，扩展有真实发布产物的平台；契约与两端消费者必须同步。当前接口不增加 Python 路由、设备行为或数据库结构。

禁止事项：禁止固定 GitHub IP、绕过证书校验、任意 URL/路径 IPC、把检查失败展示为最新版、未校验文件显示下载完成、自动安装或自动重启。用户未选择实验账户也能使用版本入口。

## [桌面-窗口布局]

当前规则：桌面窗口使用无边框壳，窗口控制按钮由前端 `WindowControls` 渲染在主应用根区域。前端通过 `window.zahnerflowDesktop` 判断桌面环境，并在 `documentElement` 上维护 `zf-desktop-window` 和 `zf-desktop-window--expanded`。非展开桌面 chrome 高度为 `28px`，展开状态为 `40px`；这些高度通过 CSS 变量参与应用顶部留白、窗口控制高度、画布顶部和浮层定位。窗口控制栏覆盖完整窗口宽度并承担桌面拖动，控制按钮显式排除拖动；`TopBar` 不承担拖动。应用内容紧接 chrome 边界，按钮在控制栏内的底部留白就是控制区与 `TopBar` 之间的唯一视觉间距，不再额外叠加全局面板间距。

归属文件：`apps/frontend/src/App.tsx`、`apps/frontend/src/components/WindowControls.tsx`、`apps/frontend/src/hooks/useDesktopWindow.ts`、`apps/frontend/src/styles/_base.scss`、`apps/frontend/src/styles/_layout.scss`。

允许变化：可以调整窗口控制按钮视觉、桌面 chrome 变量或响应式布局，但必须以同一套 CSS 变量驱动普通窗口、展开窗口、主视图和浮层。

禁止事项：禁止在不同模式下维护两套窗口控制结构；禁止用硬编码像素绕开 `--app-chrome-h`、`--window-controls-h` 等桌面布局变量；禁止把拖动职责重新放入 `TopBar`，或在 chrome 与 `TopBar` 之间再叠加第二层内容间距。

## [运行时-Python后端]

当前规则：Python 后端进程承载 REST、Socket.IO、设备协调、执行协调和本地持久化访问，默认监听 `127.0.0.1:3001`。正常 ASGI 生命周期中的启动和停止由 FastAPI lifespan 管理；强制终止不保证执行清理。健康接口的 healthy 表示接口可响应，运行时状态另由 runtime_running 提供，不代表设备就绪。静态文件只允许访问前端 dist 目录内的路径，未知 API 和 Socket.IO 路径不回退到前端页面。

归属文件：`apps/python_backend/main.py`。

允许变化：可以调整端口来源、健康检查和启动等待逻辑，但前端与桌面壳必须通过明确的 runtime base URL 访问后端。

禁止事项：禁止让前端绕过后端直接写数据库或直接驱动设备。

## [运行时-AppRuntime]

当前规则：`AppRuntime` 是进程内唯一运行时协调器。它持有设备管理器、执行引擎、设备运行时快照、轮询和 Socket.IO 广播。连接状态、Furnace 程序状态、MFC 当前扫描集合和最近一次有效设备状态都只能由这里确认并写入；前端只能消费快照。

Furnace 业务时间由后端生命周期事件累计：开始/恢复设置 `currentRunStartedAt`，暂停/停止/完成把本次区间结算到 `accumulatedRunSeconds`。前端可以用这两个后端字段刷新显示，但历史采样、组件挂载、Socket 接收时间和页面刷新都不能创建或推进业务时钟。工作流线程直接下发 Furnace 命令后，必须回到 `AppRuntime` 确认同一份运行快照。

归属文件：`apps/python_backend/runtime/app_runtime.py`。

允许变化：内部方法可以拆分到更小服务模块，但运行时事实必须仍由 `AppRuntime` 组合、持久化和广播；显示层可以增加纯派生刷新器，但不能保存第二份运行起点或累计值。

禁止事项：禁止新增平行运行时协调器来持有另一套设备、执行或快照事实；禁止从历史样本推算 Furnace 业务时间；禁止让工作流执行器或前端绕过 `AppRuntime` 写入设备运行状态。

## [设备-连接路由]

串口匹配：`GET /api/devices/serial-ports` 只枚举系统端口，返回端口名、USB 转接线标识、上次验证的设备类型及本进程占用情况。管式炉和流量计共用一份列表。首次由用户选择，真机连接后以当前连接代次的有效读数确认归属。后续只预选标识唯一且空闲的转接线，允许手动改选。点击连接时后端复核所选标识，端口被其他线复用时拒绝请求并保留已有连接。无序列号、位置标识或重复标识均不参与匹配。枚举不打开串口，教学与模拟不写入绑定。

未完成事项（四通道换路器）：拟将通道轮测放在共用温度、气路条件内，每路关联样品、面积和测量结果。接入前需验证工作站交流和直流激励均已停止，再验证先全断、后选通的应答和状态。当前版本没有换路操作。

前端异步边界：MFC 连接使用即时请求锁和尝试代次；断开、重置及教学切换使旧连接/扫描回包失效，旧请求不得改写新端口、日志或忙碌状态。MFC 流量写入失败必须传递给发起操作的卡片，保留用户输入并显示错误。Furnace 与 MFC 命令日志刷新/清空使用请求代次，清空不能被更早的刷新响应覆盖。

当前规则：设备连接入口由连接参数决定。Furnace 与 MFC 使用串口参数连接，Zahner 使用主机参数连接；模拟入口也通过同一连接参数体系表达。物理连接每次建立或断开都会推进 connection generation，轮询和异步响应必须匹配当前代次；后端连接成功必须完成设备状态读取后才发布 `connected`。

归属文件：`apps/python_backend/runtime/serial_ports.py`、`apps/python_backend/runtime/device_manager.py`、`apps/python_backend/routers/devices.py`、`apps/frontend/src/modules/common/useSerialPorts.ts`、`apps/frontend/src/components/common/DeviceConnectionPanel.tsx`。

允许变化：可以扩展设备连接参数、设备发现和错误提示，但后端必须继续做最终连接判定。

禁止事项：禁止把设备连接事实只保存在 modal 局部状态；禁止让端口占用、连接时间和连接模式脱离后端 runtime status；禁止让旧连接的轮询结果、Promise 或回调覆盖新连接。

## [设备-驱动调用]

当前规则：设备驱动作为 Python 对象由运行时直接调用。设备业务能力由对应设备模块实现，运行时通过 `DeviceManager` 协调连接、断开、状态读取和执行动作。所有 Zahner 真机与模拟测量先经过 `normalize_measurement_parameters`，由它统一别名、默认值、数值类型和 EIS 扫描约束；规范字段与别名同时出现时规范字段优先。EIS 产品参数描述唯一一次全频段扫描：`START_TO_MAX` 固定从低频限制扫到高频限制，`START_TO_MIN` 固定从高频限制扫到低频限制。Thales 的 `ScanDirection` 描述“先扫向哪个边界”，设备随后还会扫向另一边界；真机调用边界必须下发相反枚举，使起点到第一边界成为零长度段，避免完整频段往返扫描。输出目录在运行时保持本机逻辑路径，只有调用 Windows Thales EIS API 的边界才转换为 Windows 路径。

归属文件：`apps/python_backend/devices/**/real_device.py`、`apps/python_backend/devices/zahner/logic.py`、`apps/python_backend/devices/zahner/simulator_device.py`、`apps/python_backend/runtime/output_paths.py`、`apps/python_backend/runtime/node_executors.py`、`apps/python_backend/runtime/device_manager.py`。

允许变化：设备模块可以独立演进硬件细节、协议处理和错误映射。

当前边界：普通测量驱动、启动规划和高级节点展开复用 `normalize_measurement_parameters` 的别名、数值和范围规则；高级展开再生成实际 chrono 子步骤。`runtime/node_validation.py` 明确运行必需输入，缺失的实验参数不能靠驱动缺省值补齐。属性栏的历史规范字段与界面别名按后端优先级展示、同步编辑，通过契约生成器复用后端别名表，不能另写映射。前端 `NodeConfiguration.ts` 仍负责新建节点预设，安全限、参考模式及扫描策略等可选项仍采用已有后端缺省，不宣称界面预设与后端缺省已合并。

文件名参数：测量文件名由 `build_filename` 根据测量类型、参数和环境自动生成。别名表不再包含未使用的 `outputFileName → filename`，缺省不再注入 `filename=measurement`；共享别名由生成器同步，属性标签同步移除。结果中的 `filename` 仍是实际自动生成的名称。四种高级节点的单文件保存已在写入层实施，设计事实见 `[设备-高级节点单文件]`。

工作流文件名环境标签：判定、数值阈值与整数显示的唯一实现为 `apps/python_backend/runtime/filename_environment.py` 的 `workflow_filename_environment`、`gas_filename_value`；文档只解释并引用该实现，不另立数值定义。`ExecutionControl.filename_temperature_band` 每次执行从空开始，温度工步先清除旧上下文，当前执行的运行确认成功后才保存该步目标及已有 `tolerance`；新执行和中途开始不能借用旧目标。测量前 `NodeExecutor._filename_environment` 分别读取 Furnace 和 MFC，读失败独立省略对应标签。有效炉温在本次温区闭区间内标目标，区间外或无温区时标有效实测值；流量根据有效设定及实测值选择省略、标称设定或实测标签。比较使用取整前读数，最终整数显示采用绝对值半单位进位后恢复符号，气体按名称排序，既有文件名时间保持秒级。节点温控默认容差不变。

禁止事项：禁止让 UI 绕过 `DeviceManager` 直接调用设备模块；禁止继续新增独立测量参数别名表，修改高级展开时须核对既有归一化边界；禁止把 Windows API 路径格式扩散到本机持久化路径。

## [设备-高级节点单文件]

当前规则：`galvanostatic_step_ramp`、`potentiostatic_step_ramp`、`galvanostatic_switching`、`potentiostatic_switching` 四种高级节点以父节点的一次执行（含该次展开的全部子工步）为一个保存单元：在该次执行开始时创建并打开一个 CSV、只写一次表头，每条有效原始测量数据立即追加一行并 `flush()`，全部子工步复用同一个句柄，不反复打开、不读回或重写已有文件。正常结束、用户停止、采样异常或写入异常时统一 `flush()`、`os.fsync()`、关闭。写入、flush、fsync 或关闭错误向上抛出进入现有执行失败流程并安全关闭设备，不打印日志后继续，也不误报保存成功；用户取消不掩盖写入或收尾错误。保存端使用常量内存：只保留计数、总和与极值，累计 `Time (s)` 取父执行开始的单调时钟（含工步之间与切换的时间），工步统计只针对当前工步实测电流。实时绘图回调、每工步统计和报告仍保留。本锚点只覆盖四种高级节点；普通 OCP、CA/CP、LSV、EIS 的文件行为与仪器行为不变，不引入整工作流或跨父节点统一 CSV。写入层不新增写入线程、消息队列、批量缓存、定时刷盘或自动拆分，也不逐点 `os.fsync()`。计数与在线统计在 `writerow` 成功后、`flush()` 之前更新，`dataPoints` 语义为已完成追加的行数；因此一次 `flush()` 失败而收尾 `flush()` 成功时，CSV 行数与归档点数仍一致，异常时不宣称持久化成功。

边界澄清：“常量内存”只指保存端与在线统计（只保留计数、总和与极值）；报告仍按既有契约生成曲线 `points` 数组，其内存随需要展示的点数增长，不把整个实验或整份报告宣传为恒定内存。新 CSV 的流式扫描只消除报告读取时额外的整表 `rows` 副本，不改变前端实时绘图缓存和报告曲线需求。

保存路径：沿用现有命名生成器 `logic._prepare_output_path`（其源码与普通测量一致，`build_filename` 不新增身份分支），在其基础文件名上拼接本次父执行的 `execution_id` 与首个展开工步身份作为后缀，构造时一次性确定，使用排他创建，绝不覆盖已有实验；同一父节点在循环内重复执行时各自一个文件，不串到上一次。从中间工步启动（`startFromUnrolledIndex`）时保留真实 `Step` 编号，文件在该次首个执行的工步打开。

表头：恒流阶梯为 `Time (s), Step time (s), Step, Set current (A), Potential (V), Current (A)`；恒压阶梯把 `Set current (A)` 换为 `Set potential (V)`；两种切换在 `Step` 后插入 `Cycle, Phase`。`Step`/`Cycle` 从 1 开始，切换 `Phase` 为 1/2；设定值取当前工步实际下发值，A/V/s 使用原始精度，不加入功率、面积归一化或其他派生列。

归属文件：`apps/python_backend/devices/zahner/advanced_node_sink.py`、`apps/python_backend/devices/zahner/logic.py`（`measure_chrono` 高级分支）、`apps/python_backend/devices/zahner/real_device.py`、`apps/python_backend/devices/zahner/simulator_device.py`；运行时接线见 `apps/python_backend/runtime/execution_engine.py`、`node_executors.py`、`execution_resources.py`；报告读取见 `apps/python_backend/report_measurements.py`。

允许变化：可调整文件名身份后缀细节和 sink 内部实现；可扩展展开器支持的节点类型，但必须继续以父节点一次执行为保存单元。

禁止事项：禁止为四种高级节点引入整工作流或跨父节点统一 CSV；禁止逐点 `os.fsync()`、写入线程、消息队列、批量缓存、定时刷盘或自动拆分；禁止把普通测量路径改为同一句柄或合并文件；禁止把写入错误降级为日志后继续；禁止舍入或改写原始测量值与设定值，A/V/s 必须保持原始精度。

读取边界：普通测量及旧格式高级子步骤文件仍有 32 MiB 读取上限；当前高级节点 CSV 流式读取不受该整文件上限限制，曲线数组仍随点数增长。

集成现状：运行时接线（`apps/python_backend/runtime/execution_engine.py`、`node_executors.py`、`execution_resources.py`）与报告读取（`apps/python_backend/report_measurements.py` 按 `Step` 流式分派）已由对应模块接入。同一次父执行的子工步复用同一 sink（按 `parentNodeId` 与 `iterationPath`/`blockPath` 判定），工步边界不新建文件；失败或取消步骤保留相应终态及已落盘部分结果，保留 `csvPath` 与本工步已保存点数，报告能找到部分文件。引擎收尾只调用通用资源 `close`，不新增高级节点专属停止状态或分支。

## [设备-炉子程序段]

预设按完整文本名称定位，名称中的斜杠属于名称本身。保存和复制要求非空白文本名称；覆盖必须明确提供程序段。重名操作失败后释放数据库写事务。程序段保存、设备写入和手动跳段校验原始段号，拒绝布尔值和小数段号；时间拒绝布尔值，温度遵守 0.1℃ 精度。

错误归属：前端分别保存监控和程序段操作错误；程序段读取、写入及预设操作失败在程序段页显示，不被监控操作清除。操作返回明确的成功结果，预设调用方仅在成功后继续读取或显示保存成功。历史查询和预设选择以当前请求为准，迟到响应不得覆盖后续选择。前端错误归属不改变后端设备连接事实。

当前规则：AI-518P 真机有 30 个硬件程序段。用户程序、程序编辑器、预设和公开 program API 只能读取、写入或手动跳转到 1-27 段；28-30 段是 `change_temperature` 的内部 scratch 区，用 28 段当前温度、29/30 段目标温度把段程序转换为直接点变温。点变温写入 `0x50`、`0x52`、`0x54` 时必须使用设备的 0.1℃ 原始单位，写入 `0x51` 的程序段时间必须只由 `|当前温度-目标温度| / 设定速率` 计算，不得使用 ETA 或实测等待时间反向改变程序速率。点变温从第 28 段启动；状态读取仍可报告 1-30，以便界面显示当前处于点变温保留段。

校验规则：用户程序段号为 1-27，温度为 25-1100℃，时间为 `-121`、`0` 或 `1-9999` 的整数。前端编辑器保留正在键入的文本，在失焦或按 Enter 时提示单项错误，写入或保存前按设备 0.1℃ 精度校验所有已填写的段。确认设备写入使用校验时的数值。后端 domain 校验继续负责公开写入和预设持久化。

归属文件：`apps/python_backend/devices/furnace/limits.py`、`apps/python_backend/runtime/device_manager.py`、`apps/python_backend/runtime/node_executors.py`、`apps/python_backend/runtime/temperature_control.py`、`apps/python_backend/device_data_service.py`、`apps/python_backend/routers/devices.py`、`apps/shared/contracts/furnace.py`、`apps/frontend/src/modules/furnace/temperatureLimits.ts`、Furnace 程序与状态组件。

允许变化：可以调整点变温算法、等待模型或保留段内部编排，但必须继续把公开程序段和内部 scratch 段分开。

禁止事项：禁止公开 program/preset API 覆盖 28-30 段；禁止把硬件总段数 30 误写成用户可编辑段数；禁止对 scratch 温度寄存器按整摄氏度编码。

## [设备-runtime状态契约]


范围扫描持有扫描锁直至整段完成或取消。独立单地址扫描使用同一把锁，按请求顺序更新设备列表。扫描诊断显示本轮范围、已发现设备数及最近发现地址；开始新一轮扫描时清除上一轮发现的地址。同一模拟连接的通道状态独立于扫描列表，重新发现后读回原设定。

串口失效：MFC 实时轮询必须成功读取流量和设定值才发布有效状态；超时、无效响应及串口失效交给 AppRuntime 发布 `communication_error`，不以零值替代、不更新最近有效通信时间、不新增历史样本。未扫描模块时也检查串口句柄是否仍有效。通信失败保留 MFC 最后有效扫描读数并标为错误，前端必须注明读数过期并禁用控制；正常断开或空扫描仍清空扫描结果。Furnace 通信失败沿用执行错误状态，前端缓存读数仅作为最后读数展示，不能据此声称物理炉子已停止；连接面板端口从后端连接事实派生。恢复由用户检查电源和接口、断开旧会话后重新连接；有效读数恢复可清除通信错误，不自动重复设备命令或恢复实验。

Furnace 工作流归属：温度节点在写设备命令前校验当前活动工作流身份，确认事件再次校验；合法的新工作流可接管仍在运行或暂停的旧 Furnace 生命周期，并以新身份建立起点和累计时间。同一工作流的重复运行确认保持幂等，恢复保留累计时间；迟到的旧工作流运行/停止事件不得改变当前状态。工作流重置只清除工作流状态，不额外停止物理炉子，后续执行不因留存旧 Furnace 身份而失败。

当前规则：设备实时状态统一通过 `RuntimeDeviceStatusEnvelope` 表达，并通过 Socket.IO `deviceStatusUpdate` 与 `/api/devices/{device}/runtime/status` 暴露。每个 envelope 同时携带 `RuntimeDeviceState`、`stateVersion` 和 `updatedAt`；其中 `RuntimeDeviceState` 是后端唯一可信源，包含连接、Furnace 执行生命周期、设备快照、MFC 当前扫描快照、最近有效通信和错误。Furnace/MFC hooks 在应用挂载、Socket 重连和 modal 重新打开时水合完整快照并持续订阅，不依赖打开设备 modal。统一的是 envelope、连接事实、订阅、版本和就绪派生规则；设备业务 payload 保留设备差异。

Furnace 总时间显示只做前端派生：运行中显示 `accumulatedRunSeconds + (Date.now() - currentRunStartedAt) / 1000`，暂停、停止、完成或错误时只显示后端累计值。这个 `Date.now()` interval 只刷新文字，不写回运行状态。MFC 扫描结果是当前 session 的替换快照，空结果也必须清空；历史采样只用于图表和历史查询。

归属文件：`apps/shared/contracts/runtime_device.py`、`packages/types/src/contracts/runtimeDevice.ts`、`apps/python_backend/runtime/app_runtime.py`、`apps/python_backend/routers/devices.py`、`apps/frontend/src/runtimeClient.ts`、`apps/frontend/src/modules/common/useRuntimeDeviceStatusSubscription.ts`、`apps/frontend/src/modules/common/runtimeDeviceSelectors.ts`、`apps/frontend/src/modules/furnace/useFurnace.ts`、`apps/frontend/src/modules/mfc/useMfc.ts`。

允许变化：可以扩展设备类型、能力字段和 payload 字段。

禁止事项：禁止在业务 hook 中硬编码另一套设备状态事件源；禁止用前端临时状态替代后端 `connectionState`、`executionStatus` 或 `scannedDevices`；禁止把物理对象、扫描 session、Promise 或轮询器写入持久化状态。

## [执行-状态机]

执行面积：启动请求的 electrodeAreaCm2 冻结到该次执行的 path_config JSON，并随执行快照发布；实时图表使用执行面积，不使用随后编辑的样品设置。设备命令和原始测量值不作面积换算。

停止机制：每次执行创建独立 `ExecutionControl`，取消令牌只置位、不复用；冻结的 `NodeExecutionContext` 固定执行身份与配置。`ExecutionEngine` 只调度、检查步骤边界和统一判定终态，不分支设备节点。`NodeExecutionSpec.stop_policy` 必须声明 `cooperative` 或 `finish_current`；`node_executors.py` 注册异步处理器，规划阶段校验声明与处理器，缺失时拒绝启动。节点仅维护本地中断和设备清理，不写公共 phase；循环和工作流块展开后沿用相同边界。等待、气路、温度和直流测量协作停止；连接、断开和 EIS 等待当前调用结束，停止后不得进入后续步骤。通用 measurement 节点按实际测量类型解析策略，不能把 EIS 当作可中断直流测量。

停止收口：取消解除步骤边界暂停；重复取消同一活动执行幂等。`run_in_thread` 等待设备线程真正退出，即使其 asyncio 等待者被取消也先发停止令牌并排空线程，禁止提前释放设备给新执行。只有明确取消异常归为 cancelled，停止期间通信或清理失败仍归为 failed。步骤完成事件只更新步骤事实，公共执行终态仅由引擎结束回调发布。正常后端生命周期关闭先请求停止并等待节点退出，再断开设备；执行保留 RUNTIME_SHUTDOWN 失败语义。步骤回调失败时仍关闭活动步骤的快照与数据库记录，旧执行结束回调不能清除新执行任务，通知和邮件使用已冻结的结束事实。无法强制终止的驱动调用仍可能长时间处于 cancelling，不伪造已停止；真机时限由驱动协议、超时和新增节点能力决定。

节点扩展规范见 `doc/reference/workflow-stop.md`。公共机制不包含节点名称特判；新增节点声明自身策略、注册处理器、实现局部停止清理，并验证正常结束、取消和清理失败。现有前端命令通过公共协调器处理请求身份、错误和快照收敛，命令成功与后续同步失败分别处理；失败命令也先复核后端快照，已到终态不写过期停止错误，仍活动时清除待决命令、展示错误并允许重试；轮询读失败继续重试，同一工作区不并发重复刷新，跨工作区/运行时旧响应失效。

停止交互：长按停止的 1 秒计时与动画绘制解耦，终态、输入取消、失去捕获或焦点时清理长按。停止后切换为重置/运行时，松手产生的点击不得执行新动作；进度环仅在停止按钮显示。终态可以查看展开步骤；清空先显式请求后端重置，确认空闲后才清空草稿与样品，失败保留画布。启动、暂停、恢复、取消和重置通过既有 runtimeClient 读取后端快照，与 Socket 共用运行时身份/序号检查；同一运行时重连不清除已接收序号。停止中的快照每 500ms 复核至终态，暂时读失败退避至最多 4 秒后继续复核，Socket 与 HTTP 均不得让旧响应复活执行；终态解除待决控制命令，迟到请求错误不得覆盖后续命令。EIS 仍按现有设备边界等待当前扫描结束。

温度失败诊断：`NodeExecutor` 的温度处理器按启动前检查、命令写入、运行状态确认、目标等待划分失败。目标温度等待窗口耗尽与串口状态读取失败分别分类；取消保留取消语义，取消时停止命令失败仍记录真实命令或确认失败。`ExecutionFailure` 共享契约携带中文标题、说明、建议、启动命令回执结果、原始原因及故障当时事实。命令结果描述启动命令：首条参数写入失败仍是启动未发送，只有启动已尝试而无有效回执才是启动结果未知；不要求瞬态运行寄存器回读等于写入值。结构化失败写入现有步骤 `result` JSON，`AppRuntime` 将同一事实发布到执行快照、结束事件及通知；新执行和重置清空当前失败。设备收到启动回执不等于工作流成功，也不意味着炉子因工作流失败而停止；不自动重复设备命令。

诊断导出：`GET /api/runtime/diagnostics` 由现有运行时读取缓存与 SQLite；指定 `executionId` 只读取该次历史执行，未知身份返回 404。通知和实验记录通过同一 `runtimeClient` 下载本地 JSON，不对外发送。历史步骤失败可以跨重置和重启读取；设备快照明确是导出时状态，通信日志明确是当前进程日志且无法归属单次执行。字段白名单、文本脱敏和条数上限限制导出内容，不收集用户设置、完整路径和原始曲线；不轮询设备、不新增数据库结构。

当前规则：工作流执行是本地单用户状态机，同一时间只允许一个活跃执行。共享契约定义 `idle`、`running`、`paused`、`cancelling`、`completed`、`failed`、`cancelled` 七个 phase。`apps/shared/contracts/workflow.py` 的 `EXECUTION_PHASE_SPECS` 定义分组与允许命令，后端据此构造 `EXECUTION_PHASES`，前端从生成的同名常量构造 `executionPhases` 并补充展示文字和颜色。`running`、`paused`、`cancelling` 是活跃态，`completed`、`failed`、`cancelled` 是终态。暂停、恢复和取消命令必须命中当前 execution id 并符合当前 phase。终态保留 execution id、当前步骤、节点计时、循环进度、结果和测量曲线，只有显式重置才回到 `idle` 并清空这些数据；终态未重置前不得创建下一条 execution 记录。命令请求中的 pending/error 与后端业务 phase 分开保存，不得用乐观前端状态伪造后端 phase。执行启动必须接收后端生成的 `ExecutionPlan`，执行引擎只消费计划中的步骤，不在执行过程中重新展开工作流。执行引擎的 Furnace 温度节点可以负责协议写入和等待，但成功写入运行/停止命令后必须通过 `AppRuntime` 确认设备运行快照。执行创建、取消、重置、运行中快照和刷新接管都以后端为准；快照携带 `nodeTimings`、`loopProgress` 和 `results`，用于恢复每个展开节点的生命周期、当前循环和结果；启动失败必须关闭已创建的 SQLite execution 记录，不能遗留 `running`。正常生命周期关闭时请求停止并将当前执行收口为 `failed`，强制终止可能留下活动记录；后端启动时必须将上一进程遗留的 `running`、`paused`、`cancelling` 执行及其活动步骤收口为 `failed`，不提供跨进程续跑。中断的执行及活动工步保留起始时间，结束时间与耗时记为空；已完成工步保留实测值。

归属文件：`apps/shared/contracts/workflow.py`、`apps/python_backend/runtime/execution_semantics.py`、`apps/python_backend/runtime/execution_engine.py`、`apps/python_backend/runtime/execution_control.py`、`apps/python_backend/runtime/node_executors.py`、`apps/python_backend/runtime/app_runtime.py`、`apps/python_backend/runtime/execution_planner.py`、`apps/python_backend/routers/executions.py`、`apps/frontend/src/state/executionStateModel.ts`、`apps/frontend/src/state/executionStateBridge.ts`、`apps/frontend/src/App.tsx`。

允许变化：可以增强节点执行、取消、暂停、恢复和错误呈现。

禁止事项：禁止用前端本地缓存伪造执行进度、执行状态或刷新恢复事实。

## [执行-计划]

启动校验：`ExecutionPlanner` 先检查顶层循环参数，在展开过程中校验源节点，展开后再检查实际步骤与自动边界，全部通过后才计算 ETA；复用测量归一化及炉温限制，拒绝必需参数缺失、显式空值、非有限数值、非法范围和枚举。高级节点不再静默替换非法步长、时长或截断小数循环次数。工作流块内部问题映射到画布上的块节点，同时保留内部来源；重复循环中的同一问题去重。

设备条件：执行创建在归档和写入执行记录前调用 `AppRuntime.validate_execution_devices`，读取当前连接和扫描快照。实际将执行的温控步骤要求 Furnace 通信就绪且有有效温度读数；气路步骤要求 MFC 通信就绪、扫描已结束、所选地址及气体匹配当前扫描结果、有效量程及目标流量不超限。导入历史工作流也经过同一入口；历史配置不能证明当前设备就绪。只有存在测量步骤时才由已有自动启动边界连接 Zahner，不对不涉及的设备增加连接要求。启动后仍保留节点和驱动的动态检查，通信中断等运行错误仍按原执行失败收口。

提示规则：校验失败返回共享契约 `WorkflowValidationDetails`，错误码为 `WORKFLOW_VALIDATION_FAILED`；前端经 `runtimeClient` 复用运行按钮旁的提示，自动选中第一个问题节点、支持点击各项定位，并复用既有节点错误动画。提示不写执行失败状态，不弹执行失败通知，也不能通过样品信息的长按确认绕过。输入清空保留空值，运行前提交未失焦的输入；修正配置后清除旧提示，再运行重新验证设备。MFC 属性的量程、地址和气体来自当前扫描设备；新建节点不预选虚构通道，输入上限不再固定为 200 sccm。不自动连接 Furnace/MFC、扫描或重发命令。

输入规则：循环起止必须完整配对，包括工作流块内部；`loopCount` 只接受非负整数，缺省为 1，0 表示不执行循环体。非法次数和未配对循环在归档前拒绝，不再静默跳过、截断或回退为一次。

当前规则：`ExecutionPlanner` 是执行规划的唯一入口。`runtime/execution_semantics.py` 的节点注册表统一描述可执行节点的 dispatch、ETA、测量边界、可中断性和时长学习资格；Planner 必须拒绝未注册的源节点或展开步骤。Planner 解析请求中的节点或已保存工作流，调用 `loop_unroller` 完成循环、工作流块和高级节点展开，插入自动测量边界，计算 ETA 和时间线，并校验 `startFromUnrolledIndex`，最终返回 `ExecutionPlan`。工作流预览、ETA 估算和执行启动调用同一规划器，但各 HTTP 请求独立生成计划，不共享缓存对象；当前炉温、时间及历史样本变化可影响不同请求的估算。只有一次执行启动生成的计划原样交给 ExecutionEngine 消费。

计划内容：`ExecutionPlan` 持有深拷贝后的节点快照、展开步骤、展开摘要、ETA、时间线、合法起点和为中途开始测量补回的自动 `startup` 步骤索引。`scheduled_start` 在计划阶段只解析一次绝对 `scheduledAt`，ETA 与执行等待消费同一时间；已过期时间在规划阶段拒绝。`/unroll-preview` 只读取步骤和摘要，`/estimate` 只读取 ETA 和时间线，执行创建把同一节点快照写入 execution 记录后将计划对象交给 `ExecutionEngine`；执行引擎不得重新解析、展开或估算。

归属文件：`apps/python_backend/runtime/execution_planner.py`、`apps/python_backend/loop_unroller.py`、`apps/python_backend/runtime/execution_eta.py`、`apps/python_backend/routers/executions.py`、`apps/python_backend/runtime/execution_engine.py`、`apps/python_backend/runtime/app_runtime.py`。

允许变化：可以扩展计划中的摘要、时间线、边界步骤、起点校验和 ETA 字段；可以扩展展开器支持的节点类型，但必须继续由 Planner 统一组合。

禁止事项：禁止预览、估算、启动或执行引擎各自调用 `unroll_loops` 形成第二份步骤事实；禁止前端自行推导展开步骤、自动边界或起始索引；禁止让 ETA 反向控制设备执行。

## [执行-展开与ETA]

显示统一：后端 `execution_eta` 是时长规则与学习的唯一实现，测量预估和学习入口复用 `normalize_measurement_parameters`，历史规范字段与界面别名遵守执行的相同优先级。时间线保存每步画布来源 `sourceNodeId`、自动边界 `autoBoundary`、开始偏移 `startOffsetSeconds` 和已解析的绝对定时时刻；`eta.steps` 在预览和执行快照中携带同一份计划，运行时补充完成、跳过及实际耗时，不重新规划。

前端 `useWorkflowTime` 仅由 `App` 调用一次，通过既有 `runtimeClient` 防抖请求；底部栏和属性栏消费同一结果与公共 `workflowTimeModel`，不自行请求或计时。输入、自动启动配置或影响温度计划的当前炉温变化使旧结果失效，过期响应不回填。草稿预计开始时间以公共显示时钟为起点，按计划步骤累计前置等待和系统边界；绝对定时只对后端已解析的时刻作时间插值，不重新解析配置或自行改为明天。已过定时或估算失败显示不可用，禁止用当前时间填补缺失的时间线。

节点显示汇总源节点全部真实步骤，循环开始节点依据后端结构化迭代路径覆盖循环体；自动测量边界只进入工作流总量，不计入节点自身耗时。高级节点和工作流块不再按源索引取首个步骤。分钟显示保留剩余秒数，不把 126 秒向上显示为 3 分钟。无执行步骤或中途开始跳过的节点明确显示不执行；运行中使用所选节点自身时间线和实际计时，未来节点预计开始时间累计尚未完成的前置步骤，刷新后仍可恢复；终态只显示已发生的结束及耗时。

运行期计时规则：当前步骤未完成时，公共插值同时用于节点与工作流剩余时间。当前步骤超出预估后不继续扣减尚未执行步骤的时长，标明“已超出预估”；后续节点显示“等待前置节点完成”，不以当前时间假定尚未发生的启动。暂停仅阻止进入后续步骤，当前等待和设备动作未必暂停；已有运行计时继续按后端事实推进，未来节点显示“恢复后开始”，不预测未知恢复时间。停止期间不预测未来节点启动时间。连续温度计划首次读取当前炉温，后续起点承接前序目标温度；实测斜率仍只修正执行等待窗口，不回写界面 ETA。预估不保证真机精确耗时，未连接真机验证。

当前规则：`loop_unroller` 负责展开机制，`ExecutionPlanner` 负责把节点解析、展开、自动测量边界、ETA、时间线和起点校验组合成唯一后端计划。循环上下文统一为结构化 `IterationPathEntry[]`，循环展开路径和 `loopiteration_start` 事件中的 `iteration` 均是从 1 开始的业务序号，前端必须直接显示，不得再次加一。执行快照持久携带当前 `loopProgress`，节点计时携带对应 `iterationPath`，因此刷新或错过增量事件后仍能恢复当前循环的节点状态。流数据和 EIS 缓存使用 `executionId -> 原节点索引 -> 结构化 iteration key`，不能用可截断字符串或当前快照猜测数据所属迭代。进度、ETA 和报告明细都以该计划及其后续执行事实为准。ETA 只用于显示，不控制执行。

展开浏览规则：`UnrollViewModal` 通过 `runtimeClient` 读取 `/unroll-preview`，`unrollViewModel` 只把后端原序列适配为 Finder 式分栏树，不重新展开、排序或编号。根列显示当前执行结构；选择循环或高级节点后在右侧追加子列，选择最终步骤后最右侧追加详情与启动操作。循环和高级节点分组必须显示其成员覆盖的真实步骤号范围，不能因收起而造成序号视觉断档。工作流块在后端计划中已被展开，Finder 导航不得再把它收起成块或增加一列；其子步骤进入所在循环或根层级。后端在块来源记录 `outerLoopDepth`：进入该块时已激活的循环跨块连续，块内的循环按块实例区分。旧记录缺少该字段时沿用迭代路径分组。改变左侧选择会替换其后的路径；窄屏保留横向分栏并自动滚到新列或详情，不回退为另一套上下布局。后端完整计划保留启动和收尾边界，界面仅展示可选工步；只含边界时说明没有可选起点。普通步骤以真实 `unrolledIndex` 选择和启动，编号保留隐藏边界形成的间隔。外层、标题、主体、关闭按钮和背景使用共享 modal 样式，Finder 只维护内部导航布局。`useUnrollPreview` 丢弃过期响应。启动回调显式返回结果，modal 只有在后端启动成功后关闭；缺少运行信息或启动失败时保留所选起点供再次确认。

时间线规则：计划中的 `timeline.steps` 与 `eta.estimatedTotalSeconds` 来自同一次 `estimate_workflow` 计算。运行时复制计划时间线并在每个实际步骤开始或结束后更新快照；它可以依据执行事实修正剩余显示，但不得为了显示而再次展开工作流或另算一套步骤总数。

Furnace ETA 规则：点变温的程序段时间与节点 ETA 是两个独立事实。程序段时间只服从设定速率；ETA 加热按线性速率估算，降温在 500℃ 以下按保守的分温区可实现速率估算，并以进入目标容差带为结束点，禁止在环境温度端点使用趋于无穷的对数外推。运行时可用最近实测温降斜率修正剩余等待；由于起始温度不在节点参数 hash 中，`change_temperature` 不使用整节点的精确参数历史耗时覆盖这套规则。

归属文件：`apps/python_backend/loop_unroller.py`、`apps/python_backend/runtime/execution_planner.py`、`apps/python_backend/runtime/execution_eta.py`、`apps/python_backend/runtime/execution_recorder.py`、`apps/python_backend/routers/executions.py`、`apps/python_backend/runtime/app_runtime.py`、`apps/shared/contracts/workflow.py`、`apps/frontend/src/hooks/useWorkflowTime.ts`、`apps/frontend/src/state/workflowTimeModel.ts`、`apps/frontend/src/components/property/RightPanel.tsx`、`apps/frontend/src/components/UnrollViewModal.tsx`、`apps/frontend/src/components/unrollViewModel.ts`、`apps/frontend/src/types/executionControl.ts`、`apps/frontend/src/components/ProgressBar.tsx`。

允许变化：可以扩展估算规则、节点类型和报告字段。

禁止事项：禁止在前端维护另一套展开事实、过滤后重编号或用可见位置替代 `unrolledIndex`；禁止从顶层画布索引反推工作流块内部循环；禁止路由或执行引擎绕过 Planner 单独展开；禁止让 ETA 反向改变执行行为。

## [工作流-身份]

当前规则：工作流定义是不可变执行配置对象，由规范化后的节点顺序、节点类型和节点参数生成 fingerprint。名称、收藏、备注、创建时间、操作人、项目名、样品名和设备连接注入字段不参与身份判断。工作流块的配置身份只取被引用的 workflowId；当前展开器拒绝嵌套工作流块，不提供递归块能力。

名称和收藏是可独立修改的展示信息。连续切换两次收藏应恢复原状态；修改名称只接受去除首尾空白后仍有内容的文本，并同步名称相似度索引。实验记录页按筛选结果选择工作流。保存名称后的反馈属于提交时的工作流，详情与报告的加载错误仅在对应记录上显示。

归属文件：`apps/python_backend/workflow_identity.py`、`apps/python_backend/routers/workflows.py`、`apps/python_backend/workflow_features.py`。

允许变化：可以扩展 fingerprint 的规范化字段和相似度特征版本，但必须保持身份字段和展示字段分离。

禁止事项：禁止用前端传入的 `workflowId` 覆盖后端按节点计算出的执行归属。

## [数据-SQLite]

v7 新增本机共享的 `serial_port_bindings`，设备类型和转接线标识分别唯一。标识由 USB 厂商号、产品号与完整序列号组成，保留驱动的通道后缀。旧库不从历史串口号推断绑定，重启不自动建立物理连接。

当前规则：SQLite 结构只在 `database_schema.py` 的列定义中维护，新建与旧库补列引用同一定义。`PRAGMA user_version` 保存独立迁移版本。v5 给旧版产生的空名或纯空白炉温预设补上唯一名称，保留程序段、摘要和时间。v4 清除旧版恢复逻辑写入的重启时间及其推算耗时，仅匹配带原恢复错误的失败记录。v3 增加按执行保存实测环境采样的表，升级时按旧执行的明确起止时间回填仍留存的实测值。升级在事务中执行，失败回滚，拒绝未来版本。既有业务表与物理列名保持不变；`/health` 报告 `schema_version`。SQLite 是本地持久化边界，保存工作流定义、执行记录、执行步骤、设备采样、ETA 样本、工作流相似索引，以及 `device_runtime_state` 运行时最后快照和 `device_runtime_events` 后端确认的生命周期事件。桌面端数据库只有一个由 Electron 确定的数据目录；Python 打开数据库后通过 `/health` 报告 `data_dir` 和 `database_path`。运行时恢复只恢复业务记录；进程重启后物理连接、设备对象、扫描 session、Promise 和轮询器一律从空状态开始，重启前仍为活动态的 Furnace 程序标记为错误，不把未知离线时间计入业务时间。

归属文件：`apps/python_backend/database.py`、`apps/python_backend/database_schema.py`。

允许变化：可以增加表、索引和轻量迁移。

禁止事项：禁止从前端直接访问 SQLite；禁止让未记录的本地文件成为执行事实来源。

## [接口-前端契约]

当前规则：前端通信主入口是 `apps/frontend/src/runtimeClient.ts`。共享契约先在 Python contract 中定义，再生成或同步到 `packages/types`。共享包以 ESM 输出类型及运行时常量；API 版本由 `apps/shared/contracts/protocol.py` 独立维护，当前定义以该文件的 `API_VERSION` 为准。设备 REST/Socket 返回完整 runtime envelope；前端在连接、重连和 modal 打开时先水合快照，再将设备事件按 `stateVersion` 丢弃旧消息。完整执行快照按当前连接的 `runtimeId` 与递增 `snapshotSequence` 接收，可水合外部新执行；增量节点与循环事件按当前 `executionId` 过滤，避免相邻执行数据串写。

来源边界：契约生成器还包含手写联合类型，类型包构建不自动重跑生成器；设备 envelope 的生成类型不等同于输出模型强校验。具体生成范围、人工同步点和校验边界见 `doc/architecture/source-of-truth.md`。

归属文件：`apps/frontend/src/runtimeClient.ts`、`apps/shared/contracts/**`、`packages/types/src/contracts/**`。

允许变化：可以扩展 REST 路由、Socket.IO 事件和共享类型。

禁止事项：禁止绕开 `runtimeClient.ts` 复制一套主通信路径；契约变更禁止只改前端或只改后端。

## [接口-事件契约]

当前规则：Socket.IO 自定义事件名称由 `apps/shared/contracts/events.py` 唯一维护，并生成到 `packages/types/src/contracts/events.ts`。Python 后端和前端运行时代码必须引用这些常量，不得重复硬编码跨端事件字符串。节点状态、重置、循环迭代、IVT 流数据和 EIS 结果 payload 由 `apps/shared/contracts/workflow.py` 定义并生成 TypeScript 类型。节点状态事件使用 `executionId`、`nodeId`、`originalIndex`、`unrolledIndex`、`iterationPath`、`status`、`result` 的描述性字段；循环事件携带 `executionId`，`iteration` 是从 1 开始的序号。增量事件用于实时更新，完整执行快照中的 `nodeTimings`、`loopProgress` 和 `results` 用于水合恢复。

归属文件：`apps/shared/contracts/events.py`、`apps/shared/contracts/__init__.py`、`apps/shared/contracts/generate.py`、`packages/types/src/contracts/events.ts`、后端 `main.py`/runtime/路由，以及直接从 `@zahnerflow/types` 导入的前端 runtime client/hooks/state。

允许变化：可以新增事件常量或 payload 字段并重新生成 TypeScript 文件。

禁止事项：禁止只修改生成的 TypeScript 契约；禁止在运行时新增与契约并行的事件名或局部 payload 结构；禁止把未定义的事件作为跨端协议使用。

## [接口-用户设置]

用户资源按完整用户名定位。设置分组的读取、合并和写入在同一事务完成；删除用户同时清除其设置。同名重建使用新的档案 ID，桌面修改设置和删除用户时附上所选档案 ID，迟到的旧档案操作应被拒绝。执行和通知按未登记操作者查询时使用默认设置。

样品会话：filePath.individualName 与可空正数 electrodeAreaCm2 只保留于当前前端会话，用户设置读取时忽略旧值、落盘时清空。启动、用户切换和成功重置清空样品与面积；项目或样品变化清空面积。字段校验由共享设置契约及后端执行路径处理，不增加数据库列。

运行信息校验：`run_metadata.py.validate_run_metadata` 是用户、基础路径、项目名和样品名的唯一检查实现。设置面板经 `runtimeClient.files.validateRunMetadata` 调用只读接口，执行入口在归档和创建记录前调用同一函数；前端与教学模式不复制校验规则或提示拼装。保留既有路径和名称字符约束，检查绝对路径、保留目录名、已有磁盘/目录及可写状态，校验不创建目录。只有未提供的字段沿用用户配置，显式清空不回填旧值。普通缺失名称返回 `MISSING_RUN_METADATA`，保留五秒内长按明确确认后的缺省归档；基础路径为空或非法值返回 `INVALID_RUN_METADATA`，运行提示持续显示且禁用按钮，不能长按绕过。面板及运行回包绑定当前用户和输入，旧结果不得覆盖新配置。文件系统检查是启动时的只读预检，不能保证后续权限、空间或磁盘状态不变化，实际输出仍保留执行期错误处理。

配置身份：设置弹窗的配置必须绑定加载时的用户与工作区代次，只有当前身份一致时才能防抖保存和更新缓存。用户切换先清除旧配置、项目列表和裁剪状态；旧配置加载、保存回包、文件读取、裁剪确认及项目/目录操作回调不得污染新用户。教学会话仍在原组件中隔离并恢复配置身份。

当前规则：用户设置由 `apps/shared/contracts/settings.py` 模型默认值和 `user_settings.py` 形成完整文档；读取、整包保存和 section 保存都经过同一默认值/深合并规则，显式 `false` 不得被前端兼容逻辑改回默认值。section API 只接受已知 section 和字段。`/api/users` 返回数据库真实 `UserProfile[]`，前端不生成临时用户 ID/创建时间，也不为头像额外请求每个用户的完整设置。设置、执行路径读取和邮件通知共用 `user_settings.py`。整包保存成功后返回规范设置，前端只同步本地 `UserContext` 缓存，不再紧接着重复写入 `filePath` section。用户选择变化使旧配置请求失效，并清空上一用户的路径和头像；初始化列表的慢响应也不得覆盖之后的显式选择。

归属文件：`apps/python_backend/routers/users.py`、`apps/python_backend/user_settings.py`、`apps/python_backend/run_metadata.py`、`apps/shared/contracts/settings.py`、`apps/frontend/src/components/shared/UserContext.tsx`、`apps/frontend/src/components/user/UserSettingsModal.tsx`。

允许变化：可以增加已定义的设置字段或 section，并同步后端默认值与前端类型/界面。

禁止事项：禁止在前端加载时改写用户显式布尔值；禁止由 modal 与 context 对同一次保存各发一遍请求；禁止让未知 section 静默进入持久化文档。

## [前端-应用骨架]

编辑边界：`selectCanvasEditable` 从执行阶段与待决命令派生可编辑性，画布 store 的所有用户结构/参数修改入口统一检查。左侧节点库、属性栏与历史加载同步禁用；选择与查看仍然可用。后端完整快照经专用 `hydrateExecutionNodes` 恢复，不走用户编辑入口。无消费者的撤销快照中间件已删除，不维护没有界面入口的历史副本。

当前规则：React 应用骨架由顶栏、左侧节点栏、画布、右侧属性栏、底部状态栏和浮层组成。`App.tsx` 负责组合全局 UI 状态、运行状态接管、设备 modal、模拟控制、实验记录和图表面板。启动校验、运行信息提示和请求反馈归属 `hooks/useWorkflowExecution.ts`；窗口环境归属 `hooks/useDesktopWindow.ts`；开发者模式与模拟设置订阅由设备和应用共用的 hooks 提供。工作站节点分组从所选工作站派生，不保存第二份状态；设备 modal 只接收实际业务 props，不保留未使用的尺寸参数。

归属文件：`apps/frontend/src/App.tsx`、`apps/frontend/src/components/TopBar.tsx`、`apps/frontend/src/components/LeftPanel.tsx`、`apps/frontend/src/components/canvas/Canvas.tsx`、`apps/frontend/src/components/property/RightPanel.tsx`、`apps/frontend/src/components/BottomBar.tsx`。

允许变化：可以继续拆分局部组件和 hooks。

禁止事项：禁止让子组件重新创建全局运行事实源；禁止在组件目录外新增平行 UI 根体系。

## [前端-派生与展示规则]

参数编辑：数值输入允许暂存未完成的小数，失焦或按 `Enter` 时验证有限数并提交，按 `Escape` 还原；显式清空保留空字符串并交给启动校验，其他不完整数值恢复字段默认值，不能把 NaN 写入节点配置。规范字段与界面别名同存时按后端规范值展示，编辑界面字段同步已存在的规范字段与别名；专用温度/MFC 输入和设备选择沿用属性栏的编辑锁。`eis_potentiostatic` 关闭 `enableDcBias` 时，画布统一显示 `OCV` 并禁用直流偏置输入。

Furnace 程序显示：公开程序段使用按段号递增的 DOM 顺序，在响应式网格中按行从左到右显示 C01/t01、C02/t02 等对应段；不同列数不改变段号与寄存器、保存数据的绑定。

当前规则：执行 phase 语义由 `apps/shared/contracts/workflow.py`（`EXECUTION_PHASE_SPECS`）唯一定义并生成至 `@zahnerflow/types`，后端 `execution_semantics.py` 与前端 `executionPhases` 共同消费；`describeExecution` 将其组织为 `is`、`can`、`keeps`、`view`、`identity`、`progress`、`result`、`command` 等可读分组；React 组件只消费这些自然语言字段，不各自解释原始状态字符串。Zustand 执行 store 只保存 `identity`、`nodes`、`progress`、完整 `snapshot` 和独立 `command` 请求状态，不维护可互相矛盾的布尔副本。设备入口是否可用由 runtime device selectors 统一派生。节点是否有 IVT/EIS 图表、属于哪个图表组、显示名称和报告参数摘要由 `NODE_PRESENTATION_SPECS`/`NODE_CONFIGS` 统一定义，RightPanel、Dashboard、DataViewer、MeasurementChart、展开浏览器和报告共同消费；画布节点参数展示复用 `MEASUREMENT_PARAMETER_ALIASES` 回退读取。测量图表面板每次打开时只对真正处于 active 执行中的当前测量节点自动聚焦；用户手动选择类型、节点或批量范围后，本次打开期间保留用户视图，不提供额外的“跟随当前测试”按钮。IVT/EIS 曲线缓存均按 execution、原节点索引和迭代路径隔离，图表实例按 execution 和节点身份重建；节点或执行切换时必须恢复对应缓存或显示空图，不得沿用前一节点的 series。终态继续保留当前 execution id，使各类曲线具有一致生命周期，显式重置时统一清空。参数摘要对有限浮点数统一去除二进制噪声并保留有效数字，不得把小量级科学参数舍入成零。展开预览的行、组与 Finder 导航由 `unrollViewModel` 适配；当前分栏界面按层级浏览，步骤详情保留参数、循环路径和工作流块信息。定时节点的日期转换和 5 分钟至 24 小时选择边界由 `utils/scheduledStart.ts` 统一处理。通知列表和面板开关只保存在 `appStore`，交互确认与提示统一使用 `ConfirmDialog` 与 `appStore.addNotification`（ESLint 禁止原生 `alert`/`confirm`、`console.log` 及下层反向导入 `components/`）。

归属文件：`apps/frontend/src/state/executionStateModel.ts`、`apps/frontend/src/state/executionStateBridge.ts`、`apps/frontend/src/state/appStore.ts`、`apps/frontend/src/modules/common/runtimeDeviceSelectors.ts`、`apps/frontend/src/types/NodeConfiguration.ts`、`apps/frontend/src/components/measurement-dashboard/MeasurementDashboard.tsx`、`apps/frontend/src/components/measurement-dashboard/MeasurementChart.tsx`、`apps/frontend/src/hooks/useMeasurementStream.ts`、`apps/frontend/src/hooks/useEisData.ts`、`apps/frontend/src/components/unrollViewModel.ts`、`apps/frontend/src/utils/iterationPath.ts`、`apps/frontend/src/utils/scheduledStart.ts` 及其消费组件。

允许变化：可以扩展节点展示配置、状态文案和选择器，但同一业务判断必须继续由一个 selector、helper 或配置表输出。

禁止事项：禁止在页面或组件中重新维护节点类型白名单、执行状态分支、设备就绪组合条件、迭代 key、展开分组身份或定时跨日算法；禁止把每次返回新对象的派生函数直接作为 Zustand 订阅 selector。

## [前端-浮层系统]

实验记录与教程目录共用 SplitPaneModal / SplitPaneModalItem，统一容器与列表交互；展开步骤保持主线 Finder 分栏。

当前规则：modal、dropdown、notification、chart modal 等浮层使用统一层级、遮罩、动画和定位边界。只有最顶层浮层响应 Escape 和外部点击；模态窗口限制 Tab 焦点并在关闭后恢复。头像裁剪也使用 `ModalLayer`，预览和 60 像素导出共用同一尺寸与偏移计算。执行步骤 modal 使用同一 `ModalLayer`，内部专用 Finder 分栏只改变内容导航，不建立第二套遮罩或焦点边界。桌面 chrome 高度会影响浮层可用区域和顶部定位。

归属文件：`apps/frontend/src/components/shared/OverlayLayer.tsx`、`apps/frontend/src/styles/_advanced-components.scss`、`apps/frontend/src/styles/_chart-modal.scss`、`apps/frontend/src/styles/_report.scss`、`apps/frontend/src/styles/_user-settings.scss`、`apps/frontend/src/styles/_unroll.scss`。

允许变化：可以为具体 modal 增加专用布局，但必须遵守统一浮层层级和桌面 chrome 变量。

禁止事项：禁止在 modal 内硬编码与桌面窗口状态冲突的顶部偏移；禁止让浮层遮挡或覆盖窗口控制按钮的交互区域。

## [报告-实验记录]

中断实验没有可信的结束时间或总耗时时，预览和导出均显示“未记录”。缺少结束时间的环境图以最后一个实测点为横轴上限。

跨执行对比从记录列表的执行复选框进入。每条曲线保留样品、来源执行与展开工步，EIS 使用 Nyquist 坐标，极化使用有符号的实测电流和电压。采用各执行归档的有效电极面积，原始单位与面积归一化单位分别成图。导出的 CSV 长表对应选择的曲线和图上数值。

环境对照使用记录了采样时刻的炉温 PV 与 MFC 实际流量。有数据的报告自动展示整次实验，点选测量曲线可定位实际工步；时域曲线可由工步起点和局部秒数对齐，EIS 与极化图定位到工步区间。选择工步时单独读取其时段内的归档点。整次与分段展示对大序列保留分桶首尾及极值，库内保留完整采样。已知历史气体名与设备地址共同标识气路。HTML 与 PDF 沿用当前报告的环境图。

面积显示：有执行面积时，电流和功率除以面积，阻抗乘以面积，单位分别为 A/cm²、W/cm²、Ω·cm²；电压、频率和时间不变。无面积的旧记录保留原单位，转换只作用于展示和导出，不改原始文件。

报告曲线规则：从执行步骤已归档的 CSV 读取原始点，按显式标签中的模式和测量类型分图，在同一图叠加不同温度，颜色区分温度、线型或点型区分重复轮次，不平均；无明确温度标签时保留独立步骤分组；OCV绘制电压-时间，LSV 按显式模式区分：发电以正向电流为横轴、左轴电压实线、右轴输出功率虚线（|U×I|）；电解以负向电流为横轴，仅显示电压单轴；无模式标签保留有符号双轴。没有电极面积时保持 A/W 单位，有执行面积时使用电流密度及功率密度，EIS绘制等比例 Nyquist，其余时序测量分列电压和电流图。测量曲线替代产物路径列表，程序内使用可交互 ECharts，支持图例筛选与缩放，不显示悬停提示或工具图标；深色图表采用纯色深底白字；OCV 纵轴为零至最大值的 110%，标注最大 OCV；LSV 原始数据不变，仅按显式模式调整显示符号；LSV 按 |U×I| 和 |I| 在全图原始点中寻找最大功率点与最大电流点，标注按模式显示的功率、电流；电解仅标注最大电流点，不插值；Nyquist 坐标为 Re/-Im、纵轴从零起且保持等比例，不删除归档中的负纵坐标数据；导出时以当前图例和缩放状态在独立实例生成白底深色文字图片，不继承界面主题，PDF按图分页；缺失文件或无效数据显式提示，不插值、不补点、不修改源文件。

错误摘要字段规则：步骤、关键参数、实际耗时、估算耗时与错误说明分别占用独立表格项，不得拼成同一文本块。错误摘要保留出错步骤的关键参数、实际耗时与估算耗时，使用原报告字段；缺失值显示为横线，不用总耗时替代步骤耗时。

报告展示规则：报告顶部基本信息改为三列；移除展开步骤明细表，将错误步骤的真实展示序号、名称和错误说明并入执行摘要。启动程序的错误定位显示为 #0，其他步骤保持现有展开视图编号。预览、HTML 和 PDF 保持内容一致，不改变后端记录与执行索引。

组件边界：报告窗口首次打开才加载，预览由 `ReportPreview` 渲染；界面和 HTML 导出共用 `reportPresentation` 状态与输出展示。PDF 渲染库只在执行 PDF 导出时加载。列表请求使用代次，过期响应不能改变当前选择。Vite 按 React、图表和图形引擎拆包，不改变这些库的职责。物理路径去重发生在前端展示；后端补齐步骤产物时按执行、节点和路径判断是否已有记录，保留不同节点关联同一目录的来源。

当前规则：实验记录以工作流为主轴组织定义、执行、报告和相似地图。报告预览只展示后端执行事实、workflow snapshot 和可追溯的派生展示。报告 3.0 由共享 `ExecutionReport` 定义，`report_service.py` 是数据库读边界的唯一映射：对历史结果别名归一化，出口仅输出驼峰字段，使用 `executionId` 与 `ownerName`；前端直接消费生成类型。每次 execution 的操作者写入自身 snapshot，不从复用工作流的创建者继承。新测量结果使用 `dataPoints`，旧记录保持原样，在读边界转换。测量结果先规范为 `MeasurementOutcome`；普通失败/取消、安全停止分别形成明确状态，其中 `stopped_safety` 是“步骤完成但带安全警告”，必须持久化原因、统计、warning 和实际 artifact，且不进入成功时长学习。报告按物理路径去重输出。实验记录 modal 每次打开都失效并重新加载本地 runs、definition、report 和 map 缓存，避免展示上次打开时的旧事实。

归属文件：`apps/python_backend/runtime/execution_semantics.py`、`apps/python_backend/runtime/execution_recorder.py`、`apps/python_backend/routers/executions.py`、`apps/python_backend/routers/workflows.py`、`apps/python_backend/report_service.py`、`apps/python_backend/report_measurements.py`、`apps/frontend/src/components/report/reportCharts.ts`、`apps/frontend/src/components/report/ReportGeneratorModal.tsx`、`apps/frontend/src/components/report/reportDataBuilder.ts`、`apps/frontend/src/components/report/WorkflowMapView.tsx`。

允许变化：可以扩展筛选、地图、报告导出和预览字段。

禁止事项：禁止把内部身份字段作为普通用户流程的一部分；禁止把未执行步骤伪造成执行结果。

## [启动-运行入口]

依赖与版本：`pnpm-lock.yaml` 和 `uv.lock` 一同纳入版本管理；pnpm 声明下限为 9。`VERSION` 同步器同时更新 uv 锁中的根项目版本，不修改第三方版本；构建前检查该派生版本。前端开启未使用局部变量与参数检查；这些编译检查不等于依赖使用情况审计。

当前规则：日常开发使用 `pnpm desktop:dev` 打开 Electron；旧 `start-all.bat`、`start-simulator.bat` 已移除，不再维护独立浏览器批处理入口。开发与发布构建入口由根 `package.json` 与桌面包脚本定义。普通开发运行 Vite 前端和 Python 后端；前端与桌面开发都先构建共享类型包；桌面联合启动由根入口完成一次构建，再并行启动 Vite 和 Electron；根与子包的构建、打包和分发入口均先执行版本检查；`setup` 直接运行 `pnpm install` 和 `uv sync`，不依赖缺失脚本；桌面打包必须先构建当前 Python 后端产物，再交给 `electron-builder`，不能复用未知版本的旧后端二进制。桌面启动顺序为确定数据目录、启动 Python、等待健康检查成功、再加载前端；前端用户初始化先成功读取 `/api/users`，再校验并恢复 `localStorage` 中的上次用户标识，接口错误必须显式呈现。

归属文件：`package.json`、`apps/desktop/package.json`、`apps/python_backend/zahnerflow-backend.spec`。

允许变化：可以调整脚本命名、构建缓存目录和平台目标。

禁止事项：禁止让发布包缺少前端静态资源、桌面主进程产物或 Python 后端产物。

## [前端-设计规范]

颜色规则：状态颜色及透明派生以 _tokens.scss 中的主题 RGB 变量为源，组件和按钮变体不得另写相同语义颜色。图表系列使用独立 chart 令牌，避免将测量系列色误当成功状态色；导出纸张、数据系列调色板与透明度蒙版不随界面状态色替换。

主题规则：appStore.theme 与 backgroundPalette 是主题及背景选择的状态源，通过 app-storage 持久化；默认亮色与奶杏混色。经典极光对应深色，其余背景对应浅色，首次 React 渲染前应用主题。ParticleBackground 消费同一状态：亮色采用低分辨率网格渐变，目标 24 帧；深色采用极光星座动画。薄荷与樱粉亮色背景透明度为 75%，其他为 100%；页面隐藏、浮层暂停或系统减少动态效果时停止动画。颜色及尺寸规范见 doc/reference/design-system.md，不在本文件重复描述装饰效果。

当前规则：`styles/_tokens.scss` 是颜色、字体、间距、圆角、动效和层级的核心令牌入口；`_base.scss` 只保留基础规则和响应式布局覆盖。`main.scss` 通过 Sass `meta.load-css` 在既有基础、布局、组件三层中加载模块；每个模块显式引入所用占位符。节点库、画布和展开步骤共用 `_node-icons.scss`；无变体按钮也必须具备当前主题的基础外观；亮色的 `_light-theme.scss` 只适配表面和状态反馈，不改变几何。滚动行不叠加独立模糊层。

归属文件：`apps/frontend/src/styles/`、`scripts/check-design.mjs`、`doc/reference/design-system.md`。

允许变化：图表数据系列、设备物理量和装饰渐变可以拥有明确业务语义色；新增 UI 先复用语义令牌，新增令牌必须在核心入口解释用途。

禁止事项：禁止业务 SCSS 重定义核心令牌、重新引入 Sass `@import`、给已统一模块添加原始颜色或建立第二套节点图标颜色表。

验证：`pnpm design:check` 固定核心令牌边界和已统一模块颜色；该检查不替代浏览器视觉检查。

## [接口-命令行接入]

当前规则：`uv run zahnerflow` 是标准库 HTTP 客户端，通过同一后端进行能力发现、工作流查询、计划预览、执行、控制、报告与设备命令。CLI 不导入数据库、运行时或驱动，不自动启动服务。`/api/runtime/capabilities` 组合现有语义表、共享请求模型及手工维护的 DEVICE_CAPABILITIES 提供发现信息，`/api/runtime/snapshot` 与 Socket.IO 由 `AppRuntime.execution_snapshot()` 生成完整状态。共享执行和预览模型在 HTTP 边界验证；无效计划不能先生成工作流归档。

快照规则：每次交付包含进程 `runtimeId` 与递增的 `snapshotSequence`；连接事件先宣布当前进程。前端只接受该进程的新序号，不再以旧执行 ID 阻止外部新执行。App 按新执行身份恢复画布，包含未 reset 的终态，状态栏显示命令来源。`commandSource` 每次执行分别保存在 `workflow_snapshot`，不创建重复 SQL 列。暂停仍阻止进入下一步骤，不冻结正在进行的测量或等待；取消仍遵守现有节点中断语义。

归属文件：`apps/zahnerflow_cli/`、`apps/python_backend/routers/runtime_api.py`、`apps/shared/contracts/workflow.py`、`apps/frontend/src/state/executionStateBridge.ts`、`doc/guides/cli-agent.md`。

CLI 运行文件已指定的项目或样品被命令行改名时，清除文件内绑定的电极面积。沿用同名信息或只补齐空缺名称时，保留文件提供的面积。

命令行观察以完整收到执行快照的时间为准。`watch --duration` 限制整个观察窗口，包括等候首个响应和读取分块响应。普通观察到期正常退出，等待终态到期返回 `WATCH_TIMEOUT`；观察结束不改变实验状态。

允许变化：增加已实现能力的 CLI 命令或更精确的节点参数模型；必须先同步后端契约和发现输出。

禁止事项：禁止 CLI 打开另一份 SQLite、另起设备服务或自行展开计划；禁止把通用 config 对象 Schema 宣称为完整设备参数规范。

## [文档-架构与来源]

功能全景研究：`doc/research/feature-network/` 独立保存 2026-10-08 main 基线的功能覆盖、源码证据、验证边界和交互图；图以用户实验流程为主干，内部能力默认隐藏。分析基线 SHA 与文档提交分开记录，不复用版本演进账本作为当前功能验收证据；不改变应用版本或产品行为。

发布分析数据：项目保存 `doc/reference/release-baselines.json` 的用户指定身份与产物证据、`doc/research/release-evolution/commit-facts.json` 的逐提交记录和版本快照。行为流程及绘图实现已迁至个人技能 `git-release-evolution`，原强制发布分析流程已移除。迁移来源与字段缺口见 `doc/research/release-evolution/README.md`；应用版本定义仍为 `VERSION`。

当前规则：`doc/README.md` 是项目文档架构、类别归属、目录和新增流程的唯一入口；`doc/architecture/source-of-truth.md` 登记定义、生成、人工同步、运行事实与展示之间的关系。根 README 负责导航，INSTALL 负责当前操作说明，`.memory/design.md` 负责现行设计，专题正文按目录入口归入 guides、reference、research 或现有教程文件；已删除的 insight 不再作为现行类别。所有代码代理统一使用 AGENTS.md。目录使用文本 tree，架构与来源图使用 Mermaid，并标明箭头含义。历史报告和未落地研究不作为当前实现事实。

归属文件：`doc/README.md`、`doc/architecture/source-of-truth.md`、各分类目录入口、`README.md`、`INSTALL.md`、`AGENTS.md`、`.memory/rules.md`。

允许变化：按独立读者任务增加专题；修改定义时同步来源登记、消费者、相关设计锚点和生成器。研究派生报告必须标明输入、脚本和本地证据可用性。

禁止事项：禁止在新目录重复维护相同事实；禁止把生成文件、界面预设、持久化快照或研究摘要误当作其上游定义；禁止将人工同步描述为自动生成；禁止仅移动报告而遗漏生成脚本的输出路径。

专题范围：Thales / Term 反编译研究已迁出至同级 `thales-reverse-engineering/` 独立目录；本项目文档与代理规则不管理该目录。

## [前端-微教程]

当前规则：顶栏新建用户按钮右侧提供新手教程入口。目录沿用实验记录的共享 SplitPaneModal，左侧分类目录，右侧课程概述与学习阶段时间线。每门课程必填 outline，引用 tutorialOutlines.ts 中的总结性阶段说明；相邻操作按学习目的合并，左侧不显示步骤或阶段数。教程弹窗限定最大 660×660px，按视口收缩，桌面目录约占 26%。实际演示仍读取 steps 的完整动作与验收条件，不能把说明阶段当成执行脚本。开始演示时收起目录，在当前已挂载的 App 上显示教学控制、光标与聚光标注。主页面、Canvas、Toolbar、RightPanel、用户配置、执行预览、图表和实验记录沿用真实组件及处理链，不创建 iframe、第二个 React 根或业务控件副本。

数据边界：tutorialSession 在进入前等待用户既有防抖编辑与请求结束，保留原画布、执行、草稿、应用偏好、用户配置、属性页签和滚动位置；在目录关闭前准备课程前置数据。runtimeClient 保留同一个真实 Socket 和消费者订阅，会话内切换到 TutorialRuntime；教学写入只到内存对象和内存 Storage，曲线缓存切换独立 Map。退出时先停止脚本、释放指针和关闭教学打开的真实浮层，取消未完成的教学规划请求，再恢复原数据和存储入口。恢复持久化 store 时仍处于内存 Storage，不向真实 localStorage 回写快照。UserSettingsModal 的防抖保存校验工作区代次，旧教学设置不得在恢复原用户时重新保存。

通信规则：教学执行与记录使用项目 Python 模拟器采集的教学场景与事件；未知请求直接报错。执行步骤预览与 ETA 使用实际后端 ExecutionPlanner；运行信息的面板检查和教学启动检查均调用实际后端只读校验接口，不复制规则。真实 Socket 连接持续存在；教学期间真实事件暂存，恢复后按顺序消费。真实运行事件触发退出教学，运行中或有待决命令时不能进入教学。设备命令与持久化请求不转发到真实后端。

交互规则：步骤用语义属性定位真实控件，合成点击、输入失焦、拖拽、右键和长按，核对真实状态、参数、图表数据或可见结果后推进。不得操作被遮挡或禁用的目标。光标与标注由教学层绘制；拖拽影像克隆真实节点 DOM。捕获阶段拦截用户对业务界面的物理输入，只允许教学控制；暂停在原子操作完成后生效，隐藏页面暂停，Tab 在教学控制间移动，Escape 退出。取消拖拽只发送一次结束事件，退出长按释放指针；重播重建教学会话数据，不重建 App。控制条按目标位置避让并置于遮罩上方。目标逐帧检查实际位置、可见性、关闭状态和遮挡，菜单关闭或目标卸载立即移除高亮。教学按主题使用 62% 遮罩覆盖目标外区域：亮色用白色，深色用黑色；不提供局部放大、镜像窗或控件缩放，真实控件保持原有样式、尺寸和布局。教学视觉基线固定为遮罩、目标描边、光标、说明面板与顶部状态条，具体参数和维护约束见 doc/tutorial-style.md。

来源：课程步骤及验收条件在 tutorialLessons.ts；质子导体 SOP 综合课程在 protonSopLessons.ts，分升温、预处理、发电和电解四章，来源及未给定参数边界见 doc/tutorial-proton-sop.md。课程可声明 initialNodes 作为隔离会话前置状态，播放时仍必须通过真实组件操作，同类型节点按实例 ID 检查参数。综合课程只进行配置与真实计划核对，不执行未补齐参数的完整实验，不用单 OCP 回放冒充复合测量；实验信息课程预置工作站和 OCP，不教授工作站选择；通过真实 Toolbar 展示缺少用户、项目、样品时的阻断提示，补齐后运行隔离样例。设备课程在 deviceLessons.ts，使用现有管式炉和 MFC 组件演示连接、扫描、程序读取及控制；Python 模拟器路由采集的教学响应和设备状态在 tutorialDeviceScenario.json，仅允许已采集动作回放。管式炉和 MFC hook 参与会话保存恢复，包括状态版本、历史与日志；回放状态版本按会话单调递增。课程映射见 doc/tutorial-devices.md。其他教学数据在 tutorialScenario.json；应用行为由各真实业务组件定义。目录不再加载视频，也不随应用发布教学视频；验收录屏只作为忽略目录中的开发证据。来源登记见 doc/architecture/source-of-truth.md。

归属文件：apps/frontend/src/components/tutorial/、tutorialEnvironment.ts、runtimeClient.ts、App.tsx、UserContext.tsx、UserSettingsModal.tsx、曲线缓存 hooks、RightPanel.tsx、styles/_tutorial.scss。

允许变化：增加教程、真实控件上的操作脚本、模拟器场景、分步说明与验收条件；会话参与者可以保存和恢复界面状态，不提供教学业务组件分支。

禁止事项：禁止 iframe 或重新挂载 App；禁止教学业务控件副本；禁止教学调用真实执行、停止、设备或持久化接口；禁止固定坐标和绕过遮挡、禁用校验；禁止用 store 赋值冒充正在教授的动作。仅初始化课程前置数据允许直接赋值。

教学配置隔离：UserSettingsModal 注册工作区参与者，进入教学时以文件路径页及空配置缓存开始，退出恢复先前标签、缓存、项目列表、错误和裁剪状态；原有用户配置加载通过教学传输读取虚拟用户；样品与面积随会话隔离、执行请求冻结及退出恢复。
