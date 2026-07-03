/**
 * Metro Layout Strategies
 * 从 metro.abetterplace2.live 提取的网格排布与磁贴布局策略
 *
 * 核心机制：
 * - 自适应网格：根据视口计算 tileSize、列数、行数
 * - 加权随机形状池：1×1 (wt:5)、2×1 (wt:3)、2×2 (wt:1)，无竖排
 * - 贪心填充：从左到右、从上到下逐行填充，不留空洞
 * - 分片 DOM：每批 30 个磁贴，requestIdleCallback 异步构建
 * - 响应式重排：resize 防抖后重建布局，方向缓存保留
 */

// ============================================================
// 1. 网格计算
// ============================================================

/**
 * 根据视口尺寸计算网格参数
 *
 * 策略：
 * - tileW = min(140, vw / 5)，保证大屏 tile 不会过大
 * - cols = max(5, floor(vw / tileW))
 * - tileSize = floor(vw / cols)，确保磁贴正好铺满整行
 * - rows = ceil(vh / tileSize) + 3，额外多 3 行防止底部空洞
 */
export function calcGrid(vw, vh) {
  const tileW = Math.min(140, Math.floor(vw / 5));
  const cols = Math.max(5, Math.floor(vw / tileW));
  const tileSize = Math.floor(vw / cols);
  const rows = Math.ceil(vh / tileSize) + 3;
  return { cols, rows, tileSize, total: cols * rows };
}

// ============================================================
// 2. 形状定义与加权随机选择
// ============================================================

/**
 * 形状定义：{ w, h, wt }
 * - wt(weight) 越大出现概率越高
 * - 无竖排形状（无 1×2）
 *
 * 加权随机选择算法：逐 shape 累加权重，随机数落在哪个区间即选哪个
 */
export function pickShape(canPlaceFunc) {
  const shapePool = [];

  // 2×1 横排 — 权重 3
  if (canPlaceFunc(2, 1)) shapePool.push({ w: 2, h: 1, wt: 3 });

  // 2×2 大方块 — 权重 1
  if (canPlaceFunc(2, 2)) shapePool.push({ w: 2, h: 2, wt: 1 });

  // 1×1 小方块 — 权重 5（兜底，总是可用）
  shapePool.push({ w: 1, h: 1, wt: 5 });

  const totalWt = shapePool.reduce((s, sh) => s + sh.wt, 0);
  let rnd = Math.random() * totalWt;
  for (const sh of shapePool) {
    rnd -= sh.wt;
    if (rnd <= 0) return { w: sh.w, h: sh.h };
  }
  return { w: 1, h: 1 };
}

// ============================================================
// 3. 磁贴排布算法
// ============================================================

/**
 * 检查指定位置是否可以放置指定尺寸的磁贴
 *
 * 条件：
 * 1. 不超出网格边界
 * 2. 所有占用单元格均为空
 */
export function canPlace(occupied, cols, rows, r, c, w, h) {
  if (c + w > cols || r + h > rows) return false;
  for (let dr = 0; dr < h; dr++)
    for (let dc = 0; dc < w; dc++)
      if (occupied[r + dr][c + dc]) return false;
  return true;
}

/**
 * 创建初始占用表
 */
export function createOccupiedGrid(rows, cols) {
  const grid = [];
  for (let r = 0; r < rows; r++) {
    grid[r] = new Array(cols).fill(false);
  }
  return grid;
}

/**
 * 贪心排布所有磁贴
 *
 * 算法：
 * - 逐行扫描，从左到右
 * - 每遇到空闲单元格，加权随机选形状并放置
 * - 放置后更新占用表和 tileData
 */
export function placeTiles(grid, pickPhotoFunc) {
  const { cols, rows } = grid;
  const occupied = createOccupiedGrid(rows, cols);
  const tileData = [];

  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < cols) {
      if (occupied[r][c]) {
        c++;
        continue;
      }

      // 加权随机选形状
      const { w, h } = pickShape((tw, th) => canPlace(occupied, cols, rows, r, c, tw, th));

      // 选取正/背面照片
      const frontPhoto = pickPhotoFunc(r, c, w, h, null);
      const backPhoto = pickPhotoFunc(r, c, w, h, frontPhoto);

      // 标记占用
      for (let dr = 0; dr < h; dr++)
        for (let dc = 0; dc < w; dc++)
          occupied[r + dr][c + dc] = { front: frontPhoto, back: backPhoto, w, h };

      tileData.push({ r, c, w, h, frontPhoto, backPhoto });
      c += w;
    }
  }

  return { tileData, occupied };
}

// ============================================================
// 4. 分片 DOM 构建
// ============================================================

/**
 * 创建单个磁贴的 DOM 结构
 */
export function createTileElement(td, tileSize, flipDirection, toUrl, thumbSize) {
  const tile = document.createElement('div');
  tile.className = 'metro-tile';
  tile.style.gridColumn = `${td.c + 1} / span ${td.w}`;
  tile.style.gridRow = `${td.r + 1} / span ${td.h}`;

  const inner = document.createElement('div');
  inner.className = 'metro-tile-inner';

  // 正面
  const front = document.createElement('div');
  front.className = 'metro-tile-front';
  const frontImg = document.createElement('img');
  const actualThumb = td.w === 2 && td.h === 2 ? 600 : thumbSize;
  frontImg.src = toUrl(td.frontPhoto, actualThumb);
  frontImg.alt = '';
  front.appendChild(frontImg);

  // 背面
  const back = document.createElement('div');
  back.className = 'metro-tile-back';
  back.style.transform = getBackFaceTransform(flipDirection);
  const backImg = document.createElement('img');
  backImg.dataset.src = toUrl(td.backPhoto, actualThumb);
  backImg.alt = '';
  back.appendChild(backImg);

  inner.appendChild(front);
  inner.appendChild(back);
  tile.appendChild(inner);

  return { tile, inner, frontImg, backImg, actualThumb };
}

/**
 * 背面图片 transform 辅助函数
 */
function getBackFaceTransform(direction) {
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

/**
 * 分片构建所有磁贴 DOM
 *
 * 策略：
 * - tileData 按行优先排列 → 前几个 batch 自动覆盖首屏
 * - 每批 BATCH_SIZE=30 个，通过 requestIdleCallback 调度
 * - 所有磁贴 DOM 就绪后 resolve
 */
export function buildTilesDOM(container, tileData, grid, occupied, {
  BATCH_SIZE = 30,
  toUrl,
  thumbSize = 400,
  flipDirection,
  imageObserver,
  frontLoadPromises = [],
  batchFlips = [],
  staggerPhases,
  onTileBuilt,
} = {}) {
  return new Promise((resolve) => {
    let tileIndex = 0;

    function buildNextBatch() {
      const end = Math.min(tileIndex + BATCH_SIZE, tileData.length);
      const frag = document.createDocumentFragment();

      for (; tileIndex < end; tileIndex++) {
        const td = tileData[tileIndex];
        const dir = flipDirection
          ? flipDirection
          : ['autoFlipYRight', 'autoFlipYLeft', 'autoFlipXDown', 'autoFlipXUp'][
              Math.floor(Math.random() * 4)
            ];

        const { tile, inner, frontImg, backImg, actualThumb } = createTileElement(
          td, null, dir, toUrl, thumbSize
        );

        // 正面加载 Promise
        const loadPromise = new Promise((resolveImg) => {
          frontImg.onload = () => { frontImg.classList.add('loaded'); resolveImg(); };
          frontImg.onerror = () => { frontImg.classList.add('loaded'); resolveImg(); };
        });
        frontLoadPromises.push(loadPromise);

        // 将 tile DOM 引用存入 occupied
        for (let dr = 0; dr < td.h; dr++)
          for (let dc = 0; dc < td.w; dc++)
            if (occupied[td.r + dr]) occupied[td.r + dr][td.c + dc].tile = inner;

        frag.appendChild(tile);

        // 观察背面图片（懒加载）
        if (backImg.dataset.src && imageObserver) {
          imageObserver.observe(backImg);
        }

        // 记录翻转信息
        if (staggerPhases) {
          const phase = staggerPhases[tileIndex];
          const staggerDelay =
            phase === 0
              ? Math.random() * 1
              : phase === 1
              ? 1 + Math.random() * 2
              : 3 + Math.random() * 9;
          batchFlips.push({ inner, flipDirection: dir, staggerDelay, frontImg, backImg, thumbSize: actualThumb, td });
        }

        if (onTileBuilt) onTileBuilt(td, inner, frontImg, backImg);
      }

      container.appendChild(frag);

      if (tileIndex < tileData.length) {
        if (window.requestIdleCallback) {
          requestIdleCallback(buildNextBatch, { timeout: 100 });
        } else {
          setTimeout(buildNextBatch, 50);
        }
      } else {
        resolve();
      }
    }

    buildNextBatch();
  });
}
