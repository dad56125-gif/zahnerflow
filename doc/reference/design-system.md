# ZahnerFlow 设计规范

状态：当前规则。归属：前端样式维护者。来源：`apps/frontend/src/styles/`、`scripts/check-design.mjs` 及下表组件。来源复核：2026-10-23；本次不代表重新视觉验收。

本规范保留现有主工作台布局、组件尺寸和排版。暗色延续玻璃界面；亮色采用动态网格渐变背景与半透明浅色表面，以明确而克制的明度差、柔和边界和轻阴影区分工具栏、侧栏、画布与悬浮卡片。节点库默认使用更亮的独立卡片表面，悬停加强背景与边界，按下和键盘焦点使用蓝色，禁用不提升阴影。

当前主题入口：个人偏好中的雾蓝、薄荷、樱粉、奶杏混色与经典极光胶囊。`appStore.setBackgroundPalette` 同时设置配色和主题：经典极光使用深色，其余使用亮色；顶栏无独立主题开关。启动前恢复 `app-storage`，背景与图表订阅同一状态。

| 维度 | 固定规则 | 实现入口 |
| --- | --- | --- |
| 色彩 | 蓝色表示主要操作；绿/橙/红分别表示成功、警告和失败。设备与测量类型使用有业务名称的专用色 | `_tokens.scss` |
| 文本 | Oxanium 数字/拉丁文字、Noto Sans SC 中文；主文、次文、弱化文字依次使用 `--text-primary/secondary/muted` | `_tokens.scss`、`_base.scss` |
| 间距 | 常规排版使用 `--space-*`；流式控件大小使用 `--size-*`；不得为视觉接近的控件另建一组尺寸 | `_tokens.scss` |
| 面板 | 暗色使用玻璃容器；亮色使用 `--surface-*` 定义工具栏、侧栏、画布、卡片与输入表面，控件保持中性灰表面，外层背景采用动态网格渐变，经典极光使用深色星点连线 | `_placeholders.scss`、`_light-theme.scss` |
| 按钮 | `.btn` 提供完整默认外观，尺寸和语义通过 `btn--sm/md`、`btn--primary/secondary/...` 组合 | `_buttons.scss` |
| 节点图标 | 一个 SVG 组件、一份几何样式、一份语义配色，库/画布/弹窗共用 | `NodeIconSvg.tsx`、`_node-icons.scss` |
| 弹窗 | 统一 `ModalLayer`，标题/内容/操作区分明；使用画布边界与桌面 chrome 变量定位 | `OverlayLayer.tsx` |
| 交互 | 可见焦点、键盘可达、禁用原因、等待和失败反馈；只有最顶层浮层响应 Escape | 共享浮层与具体组件 |
| 长列表 | 容器滚动，普通行不逐行加 backdrop-filter；展开计划使用 Finder 横向分栏与按步骤号定位，无旧分页限制 | `_scroll-rendering.scss`、`_unroll.scss` |

核心令牌只在 `_tokens.scss` 定义，响应式布局覆盖集中在 `_base.scss`。业务模块可以定义自身布局参数，但不能重定义核心令牌。静态颜色、间距、圆角等写在 SCSS；运行计算得到的图像尺寸、图表坐标、拖动偏移可以使用内联 style。

Sass 入口保留 `base → layout → components` 的 CSS 层顺序，通过 `meta.load-css` 加载模块。每个使用 mixin 或 placeholder 的模块显式 `@use './placeholders' as *`。不得重新引入旧 `@import` 或跨模块隐式依赖。

`pnpm design:check` 已纳入根 lint：禁止旧导入、检查核心令牌重定义，并对展开窗口、头像裁剪和共享节点图标执行无原始颜色检查。现存图表曲线、硬件状态和装饰渐变仍有业务专色；检查没有宣称全仓库所有颜色字面量都已消除。

变更验证应同时检查主工作台、已有设置弹窗、被修改的弹窗及紧凑窗口。结构检查和构建不能替代截图审阅，浏览器检查也不能证明 Electron 桌面窗口或真机设备行为已验证。

历史视觉试版、过期主题入口和旧展开布局不再复制到当前规范；完整记录可用 `git show 237547c92d4950d857d8cf3c9296e3b55e32e637:doc/reference/design-system.md` 查看。
