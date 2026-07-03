/**
 * Metro Flip Strategies
 * 从 metro.abetterplace2.live 提取的磁贴翻转动画策略
 *
 * 核心机制：
 * - 4 种 CSS 3D 翻转方向（Y 轴左右 / X 轴上下）
 * - 每个磁贴运行时随机选择方向
 * - Web Animations API 连续循环（正面→背面→正面）
 * - 三阶段交错启动，避免同时翻转
 * - 每完成一轮翻转，刷新为新的照片对
 */

// ============================================================
// 1. 翻转方向定义
// ============================================================

export const FLIP_DIRECTIONS = [
  'autoFlipYRight',
  'autoFlipYLeft',
  'autoFlipXDown',
  'autoFlipXUp',
];

/** 获取随机翻转方向 */
export function randomFlipDirection() {
  return FLIP_DIRECTIONS[Math.floor(Math.random() * FLIP_DIRECTIONS.length)];
}

/**
 * 根据方向名称计算动画起止角度
 */
function getFlipAngles(direction) {
  switch (direction) {
    case 'autoFlipYRight':
      return {
        startAngle: 'rotateY(0deg)',
        midAngle: 'rotateY(180deg)',
        endAngle: 'rotateY(360deg)',
      };
    case 'autoFlipYLeft':
      return {
        startAngle: 'rotateY(0deg)',
        midAngle: 'rotateY(-180deg)',
        endAngle: 'rotateY(-360deg)',
      };
    case 'autoFlipXDown':
      return {
        startAngle: 'rotateX(0deg)',
        midAngle: 'rotateX(180deg)',
        endAngle: 'rotateX(360deg)',
      };
    case 'autoFlipXUp':
      return {
        startAngle: 'rotateX(0deg)',
        midAngle: 'rotateX(-180deg)',
        endAngle: 'rotateX(-360deg)',
      };
    default:
      return {
        startAngle: 'rotateY(0deg)',
        midAngle: 'rotateY(180deg)',
        endAngle: 'rotateY(360deg)',
      };
  }
}

/** 获取背面图片的初始 transform */
export function getBackFaceTransform(direction) {
  switch (direction) {
    case 'autoFlipYLeft':
      return 'rotateY(-180deg)';
    case 'autoFlipXDown':
      return 'rotateX(180deg)';
    case 'autoFlipXUp':
      return 'rotateX(-180deg)';
    default:
      return 'rotateY(180deg)';
  }
}

// ============================================================
// 2. 交错启动策略
// ============================================================

/**
 * 为所有磁贴分配交错启动阶段
 *
 * Phase 0: ~20% 磁贴 → 0~1s 内立即启动
 * Phase 1: ~40% 磁贴 → 1~3s 内随机启动
 * Phase 2: ~40% 磁贴 → 3~12s 后启动（供首屏浏览）
 *
 * Fisher-Yates shuffle 打乱分配顺序，使不同阶段的磁贴在页面上交错分布
 */
export function assignStaggerPhases(totalTiles) {
  const phases = [];
  const p20 = Math.ceil(totalTiles * 0.2);
  const p60 = p20 + Math.ceil(totalTiles * 0.4);

  for (let i = 0; i < totalTiles; i++) {
    if (i < p20) phases.push(0);
    else if (i < p60) phases.push(1);
    else phases.push(2);
  }

  // Fisher-Yates shuffle
  for (let i = phases.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [phases[i], phases[j]] = [phases[j], phases[i]];
  }

  return phases;
}

/**
 * 计算单个磁贴的启动延迟（秒）
 */
export function getStaggerDelay(phase) {
  switch (phase) {
    case 0:
      return Math.random() * 1;       // 0~1s
    case 1:
      return 1 + Math.random() * 2;    // 1~3s
    case 2:
      return 3 + Math.random() * 9;    // 3~12s
    default:
      return Math.random() * 12;
  }
}

// ============================================================
// 3. 翻转动画循环
// ============================================================

/**
 * 生成单轮翻转的时间参数
 *
 * 每轮时序：
 * 		正面维持 → 翻转 → 背面维持 → 翻转回 → 正面维持 → ...
 *   [holdA]   [flipT]   [holdB]    [flipB]    [holdA]
 *
 * 持留和翻转持续期均引入随机性，制造自然无序感
 */
function getFlipTiming() {
  const holdA = 3 + Math.random() * 9;     // 正面持留 3~12s
  const holdB = 3 + Math.random() * 9;     // 背面持留 3~12s
  const flipT = 1.6 + Math.random() * 0.6; // 翻到背面 1.6~2.2s
  const flipB = 1.6 + Math.random() * 0.6; // 翻回正面 1.6~2.2s

  const total = flipT + holdA + flipB + holdB;
  return {
    holdA, holdB, flipT, flipB, total,
    pFlip: flipT / total,
    pHold: (flipT + holdA) / total,
    pFlipB: (flipT + holdA + flipB) / total,
  };
}

/**
 * 使用 Web Animations API 驱动一次完整的翻转循环
 *
 * 核心策略：
 * - 不设置 CSS inline transform，避免主线程强制样式计算
 * - 使用 `fill: 'forwards'` 保持末帧状态
 * - 通过 `anim.finished` Promise + `requestAnimationFrame` 在下一帧处理照片刷新
 *   （让合成器当前帧稳定后再接收新指令）
 */
export function animateSingleFlip(inner, direction, firstCycle, staggerDelay, onRefresh) {
  const { startAngle, midAngle, endAngle } = getFlipAngles(direction);
  const { total, pFlip, pHold, pFlipB } = getFlipTiming();

  const anim = inner.animate(
    [
      {
        transform: startAngle,
        offset: 0,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1.0)',
      },
      { transform: midAngle, offset: pFlip },
      {
        transform: midAngle,
        offset: pHold,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1.0)',
      },
      { transform: endAngle, offset: pFlipB },
      { transform: endAngle, offset: 1 },
    ],
    {
      duration: total * 1000,
      delay: firstCycle ? staggerDelay * 1000 : 0,
      fill: 'forwards',
    }
  );

  anim.finished.then(() => {
    requestAnimationFrame(() => {
      if (onRefresh) onRefresh();
      animateSingleFlip(inner, direction, false, 0, onRefresh);
    });
  });
}

/**
 * 预加载下一轮的两张新照片，加载完成后直接替换 src
 *
 * 关键策略：
 * - 预加载完成后 src 指向已缓存图片，浏览器从缓存解码 → 无空白帧
 * - 不做 opacity 淡入淡出，避免高刷屏上黑色背景闪烁
 */
export function preloadAndSwap(frontImg, backImg, newFrontUrl, newBackUrl) {
  let preloaded = 0;
  const trySwap = () => {
    preloaded++;
    if (preloaded < 2) return;
    frontImg.src = newFrontUrl;
    backImg.src = newBackUrl;
  };

  const pf = new Image();
  const pb = new Image();
  pf.onload = trySwap;
  pb.onload = trySwap;
  pf.onerror = trySwap;
  pb.onerror = trySwap;
  pf.src = newFrontUrl;
  pb.src = newBackUrl;
}
