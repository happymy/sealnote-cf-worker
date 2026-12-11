# DESIGN.md — memoV2 视觉世界

## 方向（用户选定，pin）
**C · 深色终端**：GitHub Dark 气质的锐利终端风——默认深色、等宽字体点缀真实数据、绿色强调、直角/微圆角。Operate 模式：克制、精确、品牌藏在细节里。

## 调色板（唯一真源，全部组件从此取色）
| Token | 值 | 用途 |
|---|---|---|
| --bg | #0d1117 | 页面/输入底 |
| --panel | #161b22 | 侧栏/卡片/弹层 |
| --border | #21262d | 默认描边 |
| --border-strong | #30363d | hover/强描边 |
| --fg | #e6edf3 | 主文字 |
| --muted | #8b949e | 次级文字（对比 ≥4.5:1） |
| --green | #3fb950 | 强调：active、保存、焦点环、光标 |
| --blue | #58a6ff | 信息/链接 |
| --amber | #d29922 | 隐藏分类标识/警告 |
| --red | #f85149 | 危险/错误 |

## 字体与排印
- UI 正文：system-ui 无衬线；**等宽（ui-monospace/Consolas）只用于真实数据**：时间戳、计数、密钥/链接、状态指示、标签 chip——不做「科技感装扮」。
- 标题 17px/600；正文 14px；meta 12px mono。行高 1.6（编辑区）。

## 形态语言
- 圆角 ≤3px（卡片 6px），直角为主；描边 1px solid var(--border)。
- 无渐变文字、无玻璃拟态、无硬偏移阴影；深度靠底色分层（bg < panel）。
- 图标：内联 SVG，1.5px stroke、currentColor、统一线性风格（禁用 emoji 当图标）。
- 焦点环：outline 1px var(--green)；选区、滚动条、caret 全部按调色板定制。

## 布局
- 顶栏（panel 底、下边框）：绿点+标题+模式徽章 ｜ 状态指示 ｜ 注销。
- 侧栏 300px：搜索框 → 分类过滤/回收站分段按钮 → 条目列表（active：绿色 tint + 左侧 2px green bar）→ 底部数据操作图标排（导出/导入/备份/恢复）。
- 编辑区：无边框大标题输入 → 分类/标签字段（mono 小 label）→ 工具行（置顶/收藏/预览/恢复上一版 图标按钮）→ 正文 textarea（mono）或预览 → 底栏（保存/删除 ｜ 分享 ｜ 自动保存指示）。
- 移动端 <720px：单列；打开条目全屏编辑 + 顶栏返回键。

## 动效（一个作者化时刻）
- Toast 入场：translateY+opacity，ease-out 180ms；其余交互只用背景色过渡（120ms）。
- 登录/保存进行中：按钮内 spinner + mono 状态文案。

## 组件规范
- 按钮：primary=绿底深字；ghost=描边透明底 hover border-strong；danger=红字红描边；icon-only 带 title+aria-label。
- Toast：右下堆叠，panel 底、左图标按类型着色，3s 自动消失，点击关闭。
- 弹层（分享）：backdrop rgba(1,4,9,.7)，panel 卡片，Esc 关闭。
- 空状态：muted mono 文案 + 一句操作提示。