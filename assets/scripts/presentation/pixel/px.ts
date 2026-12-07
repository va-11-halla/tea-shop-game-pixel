/**
 * 像素网格：整个界面的对齐单位。
 *
 * 设计分辨率仍是 1080×1920（竖屏），但所有美术都以「1 美术像素 = PX 设计像素」绘制，
 * 于是整个画面天然是 180×320 的像素画布，放大 6 倍铺满屏幕。
 * 任何坐标、切角、线宽都必须先过 `sn()` 对齐网格，否则像素会被半像素采样切出毛边。
 */

/** 设计像素 / 美术像素。改这个值等于换「分辨率档位」，所有素材会一起变粗或变细。 */
export const PX = 6;

/** 逻辑像素画布尺寸：180×320。 */
export const ART_W = 1080 / PX;
export const ART_H = 1920 / PX;

/** 设计像素 → 美术像素（不取整）。 */
export function toArt(v: number): number {
    return v / PX;
}

/** 美术像素 → 设计像素。 */
export function toDesign(v: number): number {
    return v * PX;
}

/** 把设计坐标吸到美术像素网格上。 */
export function sn(v: number): number {
    return Math.round(v / PX) * PX;
}

/** 把设计尺寸吸到网格上，最小 1 个美术像素，避免出现 0 宽的高光条。 */
export function snSize(v: number): number {
    return Math.max(PX, Math.round(v / PX) * PX);
}

/** 两个设计坐标之间的网格数量（用于分段火候环、进度条格数）。 */
export function gridSteps(span: number): number {
    return Math.max(1, Math.round(span / PX));
}

/**
 * 像素风的「圆」：用整数美术像素半径算一串矩形块。
 *
 * 直接交给 Graphics.circle 画出来是抗锯齿的圆，跟像素素材贴在一起会像两个时代的界面。
 * 这里返回每一行的起止 x（美术像素），调用方逐行画矩形，得到的才是阶梯状像素圆。
 */
export function pixelDiscRows(radius: number): { y: number; from: number; to: number }[] {
    const r = Math.max(1, Math.round(radius));
    const rows: { y: number; from: number; to: number }[] = [];
    for (let y = -r; y <= r; y++) {
        const span = Math.sqrt(Math.max(0, r * r - y * y));
        const half = Math.floor(span + 0.15);
        if (half <= 0) continue;
        rows.push({ y, from: -half, to: half });
    }
    return rows;
}

/** 阶梯圆环的一段：返回该角度上应该点亮的美术像素格子（极坐标 → 网格）。 */
export function pixelRingCells(count: number, radius: number): { x: number; y: number }[] {
    const cells: { x: number; y: number }[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < count * 3; i++) {
        const angle = (i / (count * 3)) * Math.PI * 2 - Math.PI / 2;
        const x = Math.round(Math.cos(angle) * radius);
        const y = Math.round(Math.sin(angle) * radius);
        const key = `${x},${y}`;
        if (seen.has(key)) continue;
        seen.add(key);
        cells.push({ x, y });
        if (cells.length >= count) break;
    }
    return cells;
}
