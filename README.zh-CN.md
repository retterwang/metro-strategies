# Metro Strategies

[English](README.md) | 简体中文

从 [metro.abetterplace2.live](https://metro.abetterplace2.live) 摄影马赛克项目中提取的三种核心策略模块，以解耦的 JavaScript 模块形式提供。

原项目用一块自排布的照片磁贴网格填满视口：磁贴会 3D 翻转并不断换入新照片。其中有价值的
不是 DOM 管道，而是三套可复用的策略 —— **磁贴怎么翻**、**哪张照片放在哪里**、**网格怎么排**。
这里把三者各自独立出来，便于单独阅读、测试与复用。

## 模块

| 模块 | 文件 | 说明 |
|------|------|------|
| **翻转策略** | `src/flip-strategies.js` | 磁贴 3D 翻转动画 — 4 种翻转方向、Web Animations API 连续循环、交错启动、照片刷新周期 |
| **随机策略** | `src/selection-strategies.js` | 照片选择与去重算法 — 邻域排除、形状匹配、全局使用量评分、排布历史评分、降级兜底策略 |
| **排布策略** | `src/layout-strategies.js` | 网格布局与磁贴排布 — 自适应网格计算、加权随机形状池、贪心填充、分片 DOM 构建、响应式重排 |

## 用法

```js
import { createGrid, placeTiles } from './src/layout-strategies.js';
import { pickPhoto } from './src/selection-strategies.js';
import { startFlipCycle } from './src/flip-strategies.js';

// 1. 计算网格
const grid = createGrid(window.innerWidth, window.innerHeight);

// 2. 排布磁贴
const tiles = placeTiles(grid, photoList, photosMeta);

// 3. 构建 DOM 并启动翻转
startFlipCycle(container, tiles, photosMeta);
```

也可直接打开 `demo/index.html` 查看完整示例。

## 策略详解

### 翻转策略 (`flip-strategies.js`)

- **4 种翻转方向**: `autoFlipYRight`、`autoFlipYLeft`、`autoFlipXDown`、`autoFlipXUp`，每个磁贴随机选择
- **Web Animations API**: 使用 `element.animate()` 实现平滑合成器动画，无需 CSS `@keyframes`
- **交错启动**: 三阶段分布（Phase 1: ~20% 立即启动, Phase 2: ~40% 1~3s 内, Phase 3: ~40% 3~12s 后），Fisher-Yates 随机打乱
- **连续循环**: 每轮翻转完成后通过 `anim.finished` + `requestAnimationFrame` 无缝衔接下一轮
- **照片刷新**: 翻转回正面后预加载并替换为新照片，避免空白帧

### 随机策略 (`selection-strategies.js`)

- **邻域排除**: 从所选位置四周（含对角线）的相邻磁贴中获取正/背照片，加入禁止列表
- **形状匹配**: 2×1 横排磁贴仅接受宽高比 ≥ 4:3 的横向照片；1×1 和 2×2 接受所有方向
- **全局使用量评分**: 每张照片在整个页面的使用次数，优先选最少使用的
- **排布历史评分**: 同使用次数内优先选最久未排过的照片
- **随机选择**: 从最低使用次数分组的前三分之一中随机选取，兼顾多样性与随机性
- **降级兜底**: 无候选时先忽略方向匹配，最后随机返回

### 排布策略 (`layout-strategies.js`)

- **自适应网格**: 根据视口宽高计算 tileSize、列数和行数（+3 行确保底部无空洞）
- **加权随机形状池**: 1×1 (wt:5)、2×1 (wt:3)、2×2 (wt:1)，无竖排
- **贪心填充**: 从左到右、从上到下逐行填充，不留空洞
- **分片 DOM**: 每批 30 个磁贴通过 `requestIdleCallback` 异步构建，首屏优先
- **响应式重排**: resize 防抖后重建布局，保持已排照片方向缓存

## 运行 Demo

直接在浏览器打开 `demo/index.html`，或通过任意静态服务器：

```bash
npx serve .
```

## 项目结构

```
├── src/
│   ├── flip-strategies.js        # 翻转策略
│   ├── selection-strategies.js   # 随机/选择策略
│   └── layout-strategies.js      # 排布策略
├── demo/index.html               # 可运行示例
├── styles/demo.css               # 示例样式
└── package.json
```

## License

MIT © Retter Wang
