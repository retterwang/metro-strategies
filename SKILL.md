# metro-strategies

从 [metro.abetterplace2.live](https://metro.abetterplace2.live) 摄影马赛克页面提取的三种核心策略模块。

## 模块结构

```
src/
├── flip-strategies.js      # 翻转策略 — 3D 翻转动画
├── selection-strategies.js  # 随机策略 — 照片选取与去重
└── layout-strategies.js     # 排布策略 — 网格布局与磁贴排布
demo/
└── index.html               # 综合演示页
styles/
└── demo.css                 # 演示样式
```

## 策略详解

### 翻转策略 (flip-strategies.js)

| 子策略 | 说明 |
|--------|------|
| 4 向翻转 | autoFlipYRight / YLeft / XDown / XUp，每磁贴随机 |
| 连续循环 | Web Animations API，正面→背面→正面→... |
| 交错启动 | Phase 1(~20%):0~1s, Phase 2(~40%):1~3s, Phase 3(~40%):3~12s |
| 照片刷新 | 翻转完成后预加载新照片，替换 src 无空白帧 |

关键时序：持留 3~12s + 翻转 1.6~2.2s，随机化制造自然无序感。

### 随机策略 (selection-strategies.js)

| 子策略 | 说明 |
|--------|------|
| 邻域排除 | 排除相邻磁贴当前展示的照片（正面+背面） |
| 形状匹配 | 2×1 横排仅接受宽高比 ≥ 4:3 的横版照 |
| 全局使用量评分 | 优先选整屏使用次数最少的照片 |
| 排布历史评分 | 同使用量内优先选最久未排的 |
| 前 1/3 随机 | 从最低使用量组前 1/3 中随机选 |
| 降级兜底 | 无候选时先忽略方向匹配，最后完全随机 |

### 排布策略 (layout-strategies.js)

| 子策略 | 说明 |
|--------|------|
| 自适应网格 | 根据视口计算 cols × rows，tile 正好铺满 |
| 加权形状池 | 1×1(wt:5) / 2×1(wt:3) / 2×2(wt:1)，无竖排 |
| 贪心填充 | 左→右、上→下行扫描，不留空洞 |
| 分片 DOM | 每批 30 磁贴，用 requestIdleCallback 异步构建 |
| 响应式重排 | resize 防抖 400ms 后重建 |

## 使用方式

```js
import { calcGrid, placeTiles } from './path/to/src/layout-strategies.js';
import { pickPhoto } from './path/to/src/selection-strategies.js';
import { animateSingleFlip, assignStaggerPhases } from './path/to/src/flip-strategies.js';

// 1. 计算网格
const grid = calcGrid(window.innerWidth, window.innerHeight);

// 2. 排布磁贴
const { tileData, occupied } = placeTiles(grid, pickPhoto);
// ...
```

或直接打开 `demo/index.html` 查看。
