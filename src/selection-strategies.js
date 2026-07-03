/**
 * Metro Selection Strategies
 * 从 metro.abetterplace2.live 提取的照片选取与随机化策略
 *
 * 核心机制：
 * - 邻域排除：禁止选择相邻磁贴当前展示的照片
 * - 形状匹配：横排磁贴只接受宽高比 ≥ 4:3 的横向照片
 * - 全局使用量评分：优先选使用次数最少的照片
 * - 排布历史评分：同使用次数内优先选最久未排的
 * - 最低使用量组的前三分之一中随机选
 * - 无候选时逐步降级兜底
 */

// ============================================================
// 1. 照片方向检测
// ============================================================

/**
 * 照片方向分类
 */
export function classifyOrientation(naturalWidth, naturalHeight) {
  const ratio = naturalWidth / naturalHeight;
  if (ratio > 1.15) return 'landscape';
  if (ratio < 0.87) return 'portrait';
  return 'square';
}

/**
 * 批量探测照片方向
 *
 * 策略：
 * - 每张照片加载一个 100px 缩略图，仅获取宽高比
 * - 并发控制（默认 8 路并行，逐批处理）
 * - 支持 onerror 降级为 square
 */
export function probeAllOrientations(photoNames, toUrl, parallel = 8) {
  const orientation = {};
  const ratio = {};

  let idx = 0;

  function probeNext() {
    if (idx >= photoNames.length) return Promise.resolve();
    const batch = [];
    for (let i = 0; i < parallel && idx < photoNames.length; i++, idx++) {
      const p = photoNames[idx];
      batch.push(
        new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            orientation[p] = classifyOrientation(img.naturalWidth, img.naturalHeight);
            ratio[p] = img.naturalWidth / img.naturalHeight;
            resolve();
          };
          img.onerror = () => {
            orientation[p] = 'square';
            ratio[p] = 0;
            resolve();
          };
          img.src = toUrl(p, 100);
        })
      );
    }
    return Promise.all(batch).then(probeNext);
  }

  return probeNext().then(() => ({ orientation, ratio }));
}

// ============================================================
// 2. 照片选取策略
// ============================================================

/**
 * 获取指定位置相邻磁贴的照片集合
 *
 * 邻域范围：目标磁贴四周（含对角线）的所有单元格
 * 排除目标磁贴自身占用的区域
 */
export function getNeighborPhotos(grid, occupied, r, c, w, h, tileCurrentPhotos) {
  const neighborSet = new Set();
  for (let dr = -1; dr <= h; dr++) {
    for (let dc = -1; dc <= w; dc++) {
      const nr = r + dr;
      const nc = c + dc;
      // 跳过目标磁贴自身
      if (dr >= 0 && dr < h && dc >= 0 && dc < w) continue;
      if (nr >= 0 && nr < grid.rows && nc >= 0 && nc < grid.cols) {
        const cell = occupied[nr][nc];
        if (typeof cell === 'object' && cell !== null) {
          // 优先使用运行时实时照片
          let fp = cell.front;
          let bp = cell.back;
          if (cell.tile && tileCurrentPhotos && tileCurrentPhotos.has(cell.tile)) {
            const cp = tileCurrentPhotos.get(cell.tile);
            fp = cp.front;
            bp = cp.back;
          }
          neighborSet.add(fp);
          neighborSet.add(bp);
        }
      }
    }
  }
  return neighborSet;
}

/**
 * 选取一张照片（双层筛选 + 全局去重）
 *
 * 算法流程：
 * 1. 排除相邻照片和自身正面照片
 * 2. 按磁贴形状筛选方向：
 *    - 1×1: 全部方向
 *    - 2×1 横排: 仅 landscape 且宽高比 ≥ 4:3
 *    - 2×2: 全部方向
 * 3. 对候选按 [全局使用量, 排布历史时间] 升序评分
 * 4. 从最低使用量分组的前三分之一中随机选
 * 5. 无候选时逐步降级兜底
 */
export function pickPhoto(
  params
) {
  const {
    r, c, w, h,         // 磁贴在网格中的位置和尺寸
    frontPhoto,          // 正面照片（禁止选中）
    photoNames,          // 全部照片名称列表
    photoOrientation,    // 方向缓存 { name: 'landscape'|'portrait'|'square' }
    photoRatio,          // 宽高比缓存 { name: number }
    photoUsage,          // 使用次数计数 { name: count }
    placementHistory,    // 排布历史记录（照片名称按使用顺序排列）
    grid,                // 网格信息 { cols, rows }
    occupied,            // 占用表
    tileCurrentPhotos,   // WeakMap { tileDOM → { front, back } }
  } = params;

  // Step 1: 构建禁止列表
  const forbidden = getNeighborPhotos(grid, occupied, r, c, w, h, tileCurrentPhotos);
  if (frontPhoto) forbidden.add(frontPhoto);

  // Step 2: 按方向筛选候选
  const candidates = [];
  for (const p of photoNames) {
    if (forbidden.has(p)) continue;
    const orient = photoOrientation[p] || 'square';

    if (w === 2 && h === 1) {
      // 2×1 横排模块：仅接受宽高比 ≥ 4:3 的横向照片
      const pr = photoRatio[p] || 0;
      if (orient !== 'landscape' || pr < 4 / 3) continue;
    }
    // 2×2 大方块和 1×1：接受全部方向
    candidates.push(p);
  }

  // Step 3: 无候选时降级
  if (candidates.length === 0) {
    // 降级 1: 忽略方向匹配，仅排除相邻
    for (const p of photoNames) {
      if (!frontPhoto || p !== frontPhoto) return p;
    }
    // 降级 2: 完全随机
    return photoNames[Math.floor(Math.random() * photoNames.length)];
  }

  // Step 4: 评分排序
  const scored = candidates.map((p) => ({
    photo: p,
    usage: photoUsage[p] || 0,
    recency: placementHistory ? placementHistory.lastIndexOf(p) : -1,
  }));
  scored.sort((a, b) => a.usage - b.usage || a.recency - b.recency);

  // Step 5: 从最低使用量分组前三分之一中随机选
  const minUsage = scored[0].usage;
  const minUsagePool = scored.filter((s) => s.usage === minUsage);
  const poolSize = Math.max(1, Math.ceil(minUsagePool.length / 3));
  const pick = minUsagePool[Math.floor(Math.random() * poolSize)];

  if (!pick) {
    // 兜底：从总候选前三分之一随机
    const fallbackPool = scored.slice(0, Math.max(1, Math.ceil(scored.length / 3)));
    return fallbackPool[Math.floor(Math.random() * fallbackPool.length)].photo;
  }

  return pick.photo;
}

/**
 * 刷新磁贴照片对（翻转完成后调用）
 *
 * 预加载两张新照片后再替换 src，确保无空白帧
 */
export function refreshTilePhotos(params) {
  const {
    r, c, w, h,
    photoNames, photoOrientation, photoRatio,
    photoUsage, placementHistory,
    grid, occupied, tileCurrentPhotos,
    inner, frontImg, backImg, toUrl, thumbSize,
  } = params;

  const newFront = pickPhoto({
    r, c, w, h, frontPhoto: null,
    photoNames, photoOrientation, photoRatio,
    photoUsage, placementHistory,
    grid, occupied, tileCurrentPhotos,
  });
  const newBack = pickPhoto({
    r, c, w, h, frontPhoto: newFront,
    photoNames, photoOrientation, photoRatio,
    photoUsage, placementHistory,
    grid, occupied, tileCurrentPhotos,
  });

  // 更新使用量和历史
  photoUsage[newFront] = (photoUsage[newFront] || 0) + 1;
  photoUsage[newBack] = (photoUsage[newBack] || 0) + 1;
  if (placementHistory) {
    placementHistory.push(newFront);
    placementHistory.push(newBack);
  }

  // 更新运行时照片缓存
  if (tileCurrentPhotos) {
    tileCurrentPhotos.set(inner, { front: newFront, back: newBack });
  }

  // 预加载后交换
  let loaded = 0;
  const trySwap = () => {
    loaded++;
    if (loaded < 2) return;
    frontImg.src = toUrl(newFront, thumbSize);
    backImg.src = toUrl(newBack, thumbSize);
  };

  const pf = new Image();
  const pb = new Image();
  pf.onload = trySwap;
  pb.onload = trySwap;
  pf.onerror = trySwap;
  pb.onerror = trySwap;
  pf.src = toUrl(newFront, thumbSize);
  pb.src = toUrl(newBack, thumbSize);
}
