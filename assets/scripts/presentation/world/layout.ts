/**
 * 像素版局内布局（设计分辨率 1080×1920，原点在画布中心，y 向上）。
 *
 * 与旧版最大的区别：所有坐标都从「美术像素网格」推出来 —— 数值大多写成美术像素 × PX，
 * 于是界面天然对齐 6px 网格，不会出现半个像素的高光条。
 *
 * 这里只有数据与命中判断，不依赖引擎，node --test 可以直接验证。
 */
import { CONVEYOR_SLOT_COUNT, CONTACT_WINDOW_SLOTS, PORT, pointOnSquare } from '../../domain/conveyor/conveyor';
import { STATION_CONTACTS, STATION_SLOT_CAPACITY, type StationRole } from '../../domain/station/workstation';
import { PX } from '../pixel/px';

export type LayoutMode = 'proto' | 'iso';

let mode: LayoutMode = 'proto';

export interface Point {
    x: number;
    y: number;
}

/**
 * 传送带：中心 (cx,cy)，half 为中心线到边的距离，track 为履带宽度。
 *
 * 像素版把环放大到 840（外沿 942），左右各留 69px 边距 —— 环心因此腾出一块
 * 720×720 的「操作岛」，跑堂站在上面，上下也因此不再有整条空带。
 */
export const BELT = { cx: 0, cy: 0, half: 420, track: 102, slotRadius: PX * 7 };

/**
 * 相位 → 屏幕坐标（走道中心线）。
 *
 * 相位 0 在下方中点（投料口），沿「下 → 左 → 上 → 右」增加（与 domain 的 pointOnSquare 同源）。
 * 14 格一圈，每格间距 = 周长 / 14 ≈ 183px，物品贴图 84px，视觉上刚好不挤。
 */
export function beltPoint(phase: number): Point {
    const p = pointOnSquare(phase, BELT.half);
    return { x: BELT.cx + p.x, y: BELT.cy + p.y };
}

/** 相位处的单位切向（物品摆放方向、履带箭头用）。 */
export function beltTangent(phase: number): Point {
    const eps = 0.002;
    const a = beltPoint(phase - eps);
    const b = beltPoint(phase + eps);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
}

/** 带面上的点：radius 以中心线为 1（0.8 是内沿，1.2 是外沿）。 */
export function beltPointAt(phase: number, radius: number): Point {
    const p = pointOnSquare(phase, BELT.half * radius);
    return { x: BELT.cx + p.x, y: BELT.cy + p.y };
}

export const PORT_POINTS = {
    input: beltPoint(PORT.input),
    output: beltPoint(PORT.output),
};

/** 出餐卡：三张并排（340×3 + 12×2 = 1044），顶到状态条下方、底贴传送带上沿。 */
export const CARD = { width: 340, height: 244, gap: 12, y: 638, maxCount: 3 };

/**
 * 卡片内的半身像窗口。
 *
 * 半身像是 26×30 美术像素（156×180 设计像素），1:1 贴上去 —— 像素画一旦缩放
 * 就会糊，所以窗口按原尺寸开，卡片宽度也跟着它定。
 */
export const CARD_BUST = { width: 156, height: 180, left: 4, bottom: 12 };

/** 卡片内部组合行：容器块 + 每味小料块（四格刚好铺满右栏 156）。 */
export const CARD_CHIP = { width: 36, height: 34, gap: 4, containerWidth: 36, left: 176 };

/** 工作站：四角贴住传送带内侧（环放大后 inset 同步外推，保持「压在带沿上」的关系）。 */
export const STATION = { w: PX * 32, h: PX * 26, inset: 286 };

/** 火候环（美术像素半径）：内圈第一段，外圈第二段。 */
export const STATION_SLOT = {
    lap1: { r: 4 },
    lap2: { r: 6 },
    /** 双槽台的左右错位。 */
    offset: 44,
    /** 点击判定半径（小于 offset，两个槽不会互相抢）。 */
    hitRadius: 46,
    /** 槽中心相对台子中心的纵向偏移。 */
    liftY: PX * 3,
};

/** 料槽：台面下方一小排，最多 4 份。 */
export const STATION_STOCK = { chip: PX * 5, gap: PX, y: -PX * 9, max: 4 };

const STATION_CENTERS: Readonly<Record<StationRole, Point>> = {
    // 接触相位 0.125 = 左下、0.375 = 左上、0.625 = 右上、0.875 = 右下。
    fryer: { x: -STATION.inset, y: -STATION.inset },
    boiler: { x: -STATION.inset, y: STATION.inset },
    stove: { x: STATION.inset, y: STATION.inset },
    prepare: { x: STATION.inset, y: -STATION.inset },
};

/** 四台按接触顺序排列（绘制顺序也用它）。 */
export const STATION_LAYOUT: readonly { role: StationRole; center: Point }[] = STATION_CONTACTS.map((contact) => ({
    role: contact.role,
    center: STATION_CENTERS[contact.role],
}));

export function stationCenter(role: StationRole): Point {
    return STATION_CENTERS[role];
}

/** 第 index 个工作区中心（双槽台左右分开）。 */
export function stationSlotCenter(role: StationRole, index: number): Point {
    const base = STATION_CENTERS[role];
    const capacity = STATION_SLOT_CAPACITY[role];
    const dx = capacity <= 1 ? 0 : (index - (capacity - 1) / 2) * STATION_SLOT.offset;
    return { x: base.x + dx, y: base.y + STATION_SLOT.liftY };
}

/**
 * 命中的工作区；没有命中返回 null。
 *
 * 双槽台两槽中心相距 44，而判定半径给到了 46 —— 判定圆是相互重叠的，
 * 所以必须取「最邻近的那一个」，否则点右边那个槽永远先命中左边。
 */
export function stationSlotAt(x: number, y: number): { role: StationRole; index: number } | null {
    let best: { role: StationRole; index: number } | null = null;
    let bestDist = Infinity;
    for (const layout of STATION_LAYOUT) {
        const capacity = STATION_SLOT_CAPACITY[layout.role];
        for (let index = 0; index < capacity; index++) {
            const c = stationSlotCenter(layout.role, index);
            const dist = Math.hypot(x - c.x, y - c.y);
            if (dist < bestDist) {
                bestDist = dist;
                best = { role: layout.role, index };
            }
        }
    }
    return best && bestDist <= STATION_SLOT.hitRadius ? best : null;
}

/** 第 index 份料槽的格子中心：count 份等宽排在台面下沿。 */
export function stationStockCenter(role: StationRole, index: number, count: number): Point {
    const base = STATION_CENTERS[role];
    const total = count * STATION_STOCK.chip + Math.max(0, count - 1) * STATION_STOCK.gap;
    return {
        x: base.x - total / 2 + STATION_STOCK.chip / 2 + index * (STATION_STOCK.chip + STATION_STOCK.gap),
        y: base.y + STATION_STOCK.y,
    };
}

/** 台名位置：贴在自己台子朝圆心的一侧。 */
export function stationTitlePoint(role: StationRole): Point {
    const base = STATION_CENTERS[role];
    const signY = role === 'fryer' || role === 'prepare' ? 1 : -1;
    return { x: base.x, y: base.y + signY * (STATION.h / 2 + PX * 3) };
}

/** 存取区采样点：带子上挨着某张台的那一段（半宽 = 接触窗口的一半）。 */
export function stationZonePoints(role: StationRole, segments = 12): Point[] {
    const contact = STATION_CONTACTS.find((c) => c.role === role);
    const phase = contact ? contact.phase : 0.125;
    const half = CONTACT_WINDOW_SLOTS / 2 / CONVEYOR_SLOT_COUNT;
    return Array.from({ length: segments + 1 }, (_, i) => beltPoint(phase - half + (half * 2 * i) / segments));
}

export function cardCenter(index: number, count: number): Point {
    return { x: (index - (count - 1) / 2) * (CARD.width + CARD.gap), y: CARD.y };
}

/**
 * 底部吧台（小料区）：两只容器 + 当前分类页的小料 + 分类页签。
 * 整块坐在前景木吧台上（背景图里已经画好台面），这里只排内容。
 */
export const PANTRY = {
    /** 分类页签一行：紧贴吧台上沿。 */
    tabY: -510,
    tabHeight: 44,
    tabWidth: 156,
    tabGap: 8,
    /** 小料 / 容器一行：紧接页签之下，占满 252..278（art）。 */
    y: -630,
    height: 156,
    gap: 8,
    containerX: [-448, -336],
    containerWidth: 104,
    left: -224,
    right: 512,
    maxSlots: 8,
    maxWidth: 128,
} as const;

export function pantryButtonWidth(count: number): number {
    const slots = Math.max(1, Math.min(count, PANTRY.maxSlots));
    const rowWidth = PANTRY.right - PANTRY.left;
    return Math.min(PANTRY.maxWidth, (rowWidth - (slots - 1) * PANTRY.gap) / slots);
}

export function pantryCenter(index: number, count: number): Point {
    const width = pantryButtonWidth(count);
    return { x: PANTRY.left + width / 2 + index * (width + PANTRY.gap), y: PANTRY.y };
}

export function containerCenter(index: number): Point {
    return { x: PANTRY.containerX[index] ?? PANTRY.containerX[0], y: PANTRY.y };
}

function inRect(cx: number, cy: number, w: number, h: number, x: number, y: number, pad = 0): boolean {
    return Math.abs(x - cx) <= w / 2 + pad && Math.abs(y - cy) <= h / 2 + pad;
}

export function pantryIndexAt(x: number, y: number, count: number): number {
    const width = pantryButtonWidth(count);
    for (let i = 0; i < count && i < PANTRY.maxSlots; i++) {
        const c = pantryCenter(i, count);
        if (inRect(c.x, c.y, width, PANTRY.height, x, y, 2)) return i;
    }
    return -1;
}

export function containerIndexAt(x: number, y: number): number {
    for (let i = 0; i < PANTRY.containerX.length; i++) {
        const c = containerCenter(i);
        if (inRect(c.x, c.y, PANTRY.containerWidth, PANTRY.height, x, y, 2)) return i;
    }
    return -1;
}

export function tabCenterX(): number {
    return (PANTRY.left + PANTRY.right) / 2;
}

export function tabWidth(count: number): number {
    const tabs = Math.max(1, count);
    const rowWidth = PANTRY.right - PANTRY.left;
    return Math.min(PANTRY.tabWidth, (rowWidth - (tabs - 1) * PANTRY.tabGap) / tabs);
}

export function tabCenter(index: number, count: number): Point {
    const width = tabWidth(count);
    const total = count * width + Math.max(0, count - 1) * PANTRY.tabGap;
    const left = tabCenterX() - total / 2;
    return { x: left + width / 2 + index * (width + PANTRY.tabGap), y: PANTRY.tabY };
}

export function tabIndexAt(x: number, y: number, count: number): number {
    const width = tabWidth(count);
    for (let i = 0; i < count; i++) {
        const c = tabCenter(i, count);
        if (inRect(c.x, c.y, width, PANTRY.tabHeight, x, y, 2)) return i;
    }
    return -1;
}

/**
 * 道具按钮：加时 / 加速。
 *
 * 一对按钮必须整只落在画布内：上一版 x = −382 时左沿在 −545，屏幕外 5px 是切掉的。
 * 现在整对从 −528 起，右侧留给垃圾桶，中间空出来给提示文字。
 */
export const POWERUP = { x: -374, y: -768, width: 156, height: 108, gap: 14, count: 2 };

export function powerUpCenter(index: number): Point {
    const total = POWERUP.count * POWERUP.width + (POWERUP.count - 1) * POWERUP.gap;
    return { x: POWERUP.x - total / 2 + POWERUP.width / 2 + index * (POWERUP.width + POWERUP.gap), y: POWERUP.y };
}

export function powerUpIndexAt(x: number, y: number): number {
    for (let i = 0; i < POWERUP.count; i++) {
        const c = powerUpCenter(i);
        if (inRect(c.x, c.y, POWERUP.width, POWERUP.height, x, y)) return i;
    }
    return -1;
}

/** 垃圾桶。 */
export const BIN = { x: 396, y: -770, size: 96 };
export const BIN_DROP_PAD = { x: 40, y: 40 };

/** 提示 / 飘字 / 教程：统一落在吧台台唇的 LED 走马灯凹槽里（art 302..314）。 */
export const TICKER_Y = -888;

export function isBinHit(x: number, y: number): boolean {
    return inRect(BIN.x, BIN.y, BIN.size, BIN.size, x, y);
}

export function isBinDropHit(x: number, y: number): boolean {
    return inRect(BIN.x, BIN.y, BIN.size + BIN_DROP_PAD.x * 2, BIN.size + BIN_DROP_PAD.y * 2, x, y);
}

/** 暂停按钮：坐在顶部状态条右端。 */
export const PAUSE_BUTTON = { x: 476, y: 921, width: 72, height: 48 };

export function isPauseButtonHit(x: number, y: number): boolean {
    return inRect(PAUSE_BUTTON.x, PAUSE_BUTTON.y, PAUSE_BUTTON.width, PAUSE_BUTTON.height, x, y, 4);
}

/** 顶部状态条：像素版的四段式读数。 */
export const HUD = {
    y: 921,
    coinX: -488,
    moneyX: -452,
    targetX: -140,
    levelX: 120,
    clockX: 250,
    timeX: 336,
} as const;

/** 居中弹窗。 */
export const MODAL = { width: 800, height: 620, radius: 0, padding: 44, buttonHeight: 92, buttonGap: 22, buttonBottom: 72 };

export function modalButtonWidth(count: number): number {
    return (MODAL.width - MODAL.padding * 2 - (count - 1) * MODAL.buttonGap) / count;
}

export function modalButtonCenters(count: number): Point[] {
    const innerWidth = MODAL.width - MODAL.padding * 2;
    const width = modalButtonWidth(count);
    const y = -MODAL.height / 2 + MODAL.buttonBottom + MODAL.buttonHeight / 2;
    return Array.from({ length: count }, (_, i) => ({
        x: -innerWidth / 2 + width / 2 + i * (width + MODAL.buttonGap),
        y,
    }));
}

export function modalButtonAt(x: number, y: number, count: number): number {
    const width = modalButtonWidth(count);
    const centers = modalButtonCenters(count);
    for (let i = 0; i < count; i++) {
        if (inRect(centers[i].x, centers[i].y, width, MODAL.buttonHeight, x, y)) return i;
    }
    return -1;
}

/** 带上物品的起手判定半径（物品 84px 宽，取 52 既点得中又不会抢邻格）。 */
export const BELT_ITEM_HIT_RADIUS = 52;

/** 环心舞台半径（跑堂站的地方，不参与玩法）：art 26 ≈ 背景里的地台 rx 30。 */
export const STAGE_RADIUS = PX * 26;

/** 跑堂的站位：环心中央，脚底正好压在舞台上（世界 −18 → art 163）。 */
export const PORTER_HOME = { x: 0, y: -18 } as const;

/**
 * 端口文字：往环心方向挪 66，落在环心岛的上下边缘内。
 *
 * 往外挪会撞车：投料口外面是吧台页签，出餐口外面是出餐票下沿，两头都只剩 4px。
 */
export const PORT_LABEL_OFFSET = 66;

// ---------------------------------------------------------------- 兼容旧接口
// 像素版不区分正交 / 等距：两种场景跑同一套像素表现，只是覆盖层的强弱不同。
// 这些开关保留下来，是为了让场景里的 `formalArt` 勾选继续有效。

export function setLayoutMode(next: LayoutMode): void {
    mode = next;
}

export function layoutMode(): LayoutMode {
    return mode;
}

/** 像素版不做机型等比缩放：带子最外沿 371 < 21:9 的可视半宽 411，怎么都装得下。 */
export function worldScaleValue(): number {
    return 1;
}

export function setWorldScale(_k: number): void {
    // 故意留空：像素网格一旦缩放就不是整数倍，反而会毁掉像素感。
}

export function setViewport(_visibleWidth: number): void {
    // 同上：画布固定按 1080 宽排版。
}

export function visibleHalfWidth(): number {
    return 540;
}

export function clampLabelX(x: number, width: number, margin = 8): number {
    const min = -540 + width / 2 + margin;
    const max = 540 - width / 2 + 0 - margin;
    if (min > max) return 0;
    return Math.min(Math.max(x, min), max);
}
