/**
 * 像素素材 / 版式预览工具（node 直接跑，不需要引擎）。
 *
 *   npx tsx tools/dev/preview-pixel.ts
 *
 * 产出三张 PNG（放在 temp/pixel-preview/）：
 * - sprites.png    素材墙：小料罐 / 甜品 / 机器 / 图标 / 人物，放大 4 倍逐格摆放
 * - screen.png     整屏模拟：背景 + 传送带环 + 四台机器 + 带上的货 + 出餐票 + 吧台
 * - background.png 纯背景，检查墙面 / 窗 / 酒架 / 吧台层次
 *
 * 之所以能在 node 里跑：绘制代码全部在 `presentation/pixel/raster.ts` / `artBuilders.ts` /
 * `sceneBuilders.ts`，它们不 import `cc`；引擎相关的只有 `canvas.ts`（贴图上传）。
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { PixelCanvas } from '../../assets/scripts/presentation/pixel/raster';
import { backgroundRaster } from '../../assets/scripts/presentation/pixel/sceneBuilders';
import {
    SPRITE_SIZE,
    containerRaster,
    customerRaster,
    dishRaster,
    iconRaster,
    ingredientRaster,
    stationRaster,
} from '../../assets/scripts/presentation/pixel/artBuilders';
import type { IconName } from '../../assets/scripts/presentation/pixel/artBuilders';
import {
    BUST_SIZE,
    CAST,
    CHIBI_SIZE,
    OUTFITS,
    bustRaster,
    castIndexOf,
    chibiRaster,
    type BustMood,
    type ChibiPose,
} from '../../assets/scripts/presentation/pixel/characters';
import { PX } from '../../assets/scripts/presentation/pixel/px';
import { AMBER, AMBER_DIM, BONE, GREEN, INK, RED, STEEL_DARK, WHITE, mix } from '../../assets/scripts/presentation/pixel/palette';
import { EDGE, ROLE, SURFACE, TEXT_COLOR, tier } from '../../assets/scripts/presentation/pixel/theme';
import {
    BELT,
    BIN,
    CARD,
    CARD_BUST,
    CARD_CHIP,
    PANTRY,
    PORTER_HOME,
    PORT_LABEL_OFFSET,
    PORT_POINTS,
    POWERUP,
    TICKER_Y,
    STATION,
    beltPoint,
    beltTangent,
    cardCenter,
    containerCenter,
    pantryButtonWidth,
    pantryCenter,
    powerUpCenter,
    stationSlotCenter,
    tabCenter,
    tabWidth,
} from '../../assets/scripts/presentation/world/layout';

// ---------------------------------------------------------------- PNG 编码

const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c >>> 0;
    }
    return table;
})();

function crc32(bytes: Uint8Array): number {
    let c = 0xffffffff;
    for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBytes = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, Buffer.from(data)])), 0);
    return Buffer.concat([len, typeBytes, Buffer.from(data), crc]);
}

/** 最小 PNG 编码：8bit RGBA、无滤波。 */
function encodePng(canvas: PixelCanvas): Buffer {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(canvas.w, 0);
    header.writeUInt32BE(canvas.h, 4);
    header[8] = 8;
    header[9] = 6;
    header[10] = 0;
    header[11] = 0;
    header[12] = 0;
    const raw = Buffer.alloc((canvas.w * 4 + 1) * canvas.h);
    for (let y = 0; y < canvas.h; y++) {
        raw[y * (canvas.w * 4 + 1)] = 0;
        Buffer.from(canvas.data.buffer, y * canvas.w * 4, canvas.w * 4).copy(raw, y * (canvas.w * 4 + 1) + 1);
    }
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(raw, { level: 9 })),
        chunk('IEND', new Uint8Array(0)),
    ]);
}

// ---------------------------------------------------------------- 合成工具

/** 把 src 贴到 dst 的 (x,y)（美术像素，左上角），可整体缩放（整数倍最近邻）。 */
function blit(dst: PixelCanvas, src: PixelCanvas, x: number, y: number, scale = 1): void {
    for (let sy = 0; sy < src.h; sy++) {
        for (let sx = 0; sx < src.w; sx++) {
            const i = (sy * src.w + sx) * 4;
            const a = src.data[i + 3];
            if (a === 0) continue;
            const color: [number, number, number] = [src.data[i], src.data[i + 1], src.data[i + 2]];
            for (let dy = 0; dy < scale; dy++) {
                for (let dx = 0; dx < scale; dx++) dst.plot(x + sx * scale + dx, y + sy * scale + dy, color, a);
            }
        }
    }
}

/** 设计坐标（中心原点、y 朝上）→ 美术像素坐标（左上原点）。 */
function artX(x: number): number {
    return Math.round(x / PX + 180 / 2);
}
function artY(y: number): number {
    return Math.round(160 - y / PX);
}

/** 按中心点贴图。 */
function blitCentered(dst: PixelCanvas, src: PixelCanvas, cx: number, cy: number): void {
    blit(dst, src, artX(cx) - Math.floor(src.w / 2), artY(cy) - Math.floor(src.h / 2));
}

/** 按中心点贴图，并整体乘一档颜色（模拟 Sprite.color 的 tint）。 */
function blitTinted(dst: PixelCanvas, src: PixelCanvas, cx: number, cy: number, tint: readonly [number, number, number]): void {
    const copy = new PixelCanvas(src.w, src.h);
    copy.data.set(src.data);
    for (let i = 0; i < copy.data.length; i += 4) {
        copy.data[i] = Math.round((copy.data[i] * tint[0]) / 255);
        copy.data[i + 1] = Math.round((copy.data[i + 1] * tint[1]) / 255);
        copy.data[i + 2] = Math.round((copy.data[i + 2] * tint[2]) / 255);
    }
    blitCentered(dst, copy, cx, cy);
}

function rect(dst: PixelCanvas, x: number, y: number, w: number, h: number, c: readonly [number, number, number], a = 255): void {
    dst.rect(Math.round(x), Math.round(y), Math.round(w), Math.round(h), c, a);
}

/** 设计坐标矩形 → 美术矩形。 */
function designRect(dst: PixelCanvas, cx: number, cy: number, w: number, h: number, c: readonly [number, number, number], a = 255): void {
    const left = artX(cx) - Math.round(w / PX / 2);
    const top = artY(cy) - Math.round(h / PX / 2);
    rect(dst, left, top, Math.round(w / PX), Math.round(h / PX), c, a);
}

function designFrame(dst: PixelCanvas, cx: number, cy: number, w: number, h: number, c: readonly [number, number, number], a = 255): void {
    const left = artX(cx) - Math.round(w / PX / 2);
    const top = artY(cy) - Math.round(h / PX / 2);
    dst.frame(left, top, Math.round(w / PX), Math.round(h / PX), c, a);
}

/** 整数倍放大，供查看。 */
function upscale(src: PixelCanvas, factor: number): PixelCanvas {
    const out = new PixelCanvas(src.w * factor, src.h * factor);
    blit(out, src, 0, 0, factor);
    return out;
}

// ---------------------------------------------------------------- 素材墙

const INGREDIENTS = [
    'ing_red_bean',
    'ing_coconut_milk',
    'ing_soy_milk',
    'ing_almond_tea',
    'ing_taro_ball',
    'ing_sago',
    'ing_grass_jelly',
    'ing_lotus_seed',
    'ing_tremella',
    'ing_red_date',
    'ing_sesame_ball',
    'ing_taro_cake',
    'ing_osmanthus_syrup',
    'ing_cream',
    'ing_ginger_syrup',
    'ing_condensed_milk',
    'ing_mango',
    'ing_mango_cube',
    'ing_watermelon',
    'ing_watermelon_cube',
    'ing_pear',
    'ing_pear_slice',
    'ing_lychee',
];

const DISHES = [
    'dish_red_bean_soup',
    'dish_double_skin',
    'dish_almond_dew',
    'dish_osmanthus_pudding',
    'dish_grass_jelly',
    'dish_taro_sago',
    'dish_mango_pomelo',
    'dish_tremella_soup',
    'dish_watermelon_ice',
    'dish_lychee_plate',
    'dish_pear_frost',
    'dish_mango_sago_cake',
    'dish_crispy_taro',
    'dish_sesame_ball',
    'dish_taro_cake',
    'dish_taro_cream',
];

const ICONS: IconName[] = ['coin', 'clock', 'bolt', 'trash', 'pause', 'star', 'check', 'cross', 'skull', 'arrow', 'lock'];

function spriteWall(): PixelCanvas {
    const cell = 20;
    const cols = 12;
    const rows = Math.ceil((INGREDIENTS.length + DISHES.length) / cols) + 6;
    const wall = new PixelCanvas(cols * cell, rows * cell);
    wall.rect(0, 0, wall.w, wall.h, mix(INK, [18, 22, 40], 0.8));

    let index = 0;
    const put = (src: PixelCanvas, count: number): void => {
        const col = index % cols;
        const row = Math.floor(index / cols);
        blitCenteredCell(wall, src, col * cell + cell / 2, row * cell + cell / 2);
        index++;
        void count;
    };
    for (const id of INGREDIENTS) put(ingredientRaster(id), index);
    for (const id of DISHES) put(dishRaster(id), index);
    for (const kind of ['bowl', 'plate'] as const) put(containerRaster(kind), index);

    // 机器（点火 / 熄灭各一帧）
    for (const role of ['stove', 'fryer', 'boiler', 'prepare']) {
        for (const lit of [true, false]) put(stationRaster(role, lit, 1), index);
    }
    for (const icon of ICONS) put(iconRaster(icon), index);
    for (const mood of ['normal', 'happy', 'angry', 'rage']) put(customerRaster(mood), index);
    return wall;
}

function blitCenteredCell(dst: PixelCanvas, src: PixelCanvas, cx: number, cy: number): void {
    blit(dst, src, Math.round(cx - src.w / 2), Math.round(cy - src.h / 2));
}

// ---------------------------------------------------------------- 整屏模拟

function drawBeltRing(screen: PixelCanvas): void {
    const half = BELT.half;
    const track = BELT.track;
    const outer = half + track / 2;
    const inner = half - track / 2;
    const cx = artX(0);
    const cy = artY(0);
    const halfArt = Math.round(half / PX);
    const outerArt = Math.round(outer / PX);
    const innerArt = Math.round(inner / PX);
    const trackArt = Math.round(track / PX);

    const body = mix(STEEL_DARK, INK, 0.12);
    rect(screen, cx - outerArt, cy - outerArt, outerArt * 2, trackArt, body);
    rect(screen, cx - outerArt, cy + innerArt, outerArt * 2, trackArt, body);
    rect(screen, cx - outerArt, cy - innerArt, trackArt, innerArt * 2, body);
    rect(screen, cx + innerArt, cy - innerArt, trackArt, innerArt * 2, body);
    screen.frame(cx - outerArt, cy - outerArt, outerArt * 2, outerArt * 2, mix(EDGE.bright, INK, 0.4));
    screen.frame(cx - innerArt, cy - innerArt, innerArt * 2, innerArt * 2, mix(EDGE.quiet, INK, 0.2));
    screen.frame(cx - innerArt - 2, cy - innerArt - 2, (innerArt + 2) * 2, (innerArt + 2) * 2, INK, 170);
    void halfArt;

    // 分格线
    for (let i = 0; i < 28; i++) {
        const phase = i / 28;
        const p = beltPoint(phase);
        const t = beltTangent(phase);
        const nx = -t.y;
        const ny = t.x;
        screen.line(
            artX(p.x - nx * track * 0.5),
            artY(p.y - ny * track * 0.5),
            artX(p.x + nx * track * 0.5),
            artY(p.y + ny * track * 0.5),
            mix(EDGE.quiet, INK, 0.15),
        );
    }

    // 存取区高亮
    for (const phase of [0.125, 0.375, 0.625, 0.875]) {
        for (let i = -8; i <= 8; i++) {
            const p = beltPoint(phase + i * 0.0009);
            rect(screen, artX(p.x) - 1, artY(p.y) - 1, 2, 2, tier(ROLE.focus, 'structure'), 90);
        }
    }
}

function drawStations(screen: PixelCanvas): void {
    const roles: { role: string; x: number; y: number }[] = [
        { role: 'boiler', x: -STATION.inset, y: STATION.inset },
        { role: 'stove', x: STATION.inset, y: STATION.inset },
        { role: 'fryer', x: -STATION.inset, y: -STATION.inset },
        { role: 'prepare', x: STATION.inset, y: -STATION.inset },
    ];
    for (const item of roles) {
        const content: { dish?: string; heat?: number }[] = [{ dish: 'dish_taro_sago', heat: 26 }, { dish: 'dish_crispy_taro', heat: 78 }];
        const capacity = item.role === 'fryer' || item.role === 'boiler' ? 1 : 2;
        for (let i = 0; i < capacity; i++) {
            const c = stationSlotCenter(item.role as never, i);
            // 火候环：内圈 16 点、外圈 24 点
            const data = content[i];
            const ratio1 = Math.min(1, (data?.heat ?? 0) / 50);
            const ratio2 = Math.max(0, Math.min(1, ((data?.heat ?? 0) - 50) / 50));
            ring(screen, c.x, c.y, PX * 4, ratio1, 16, mix(GREEN, AMBER, ratio1), true);
            ring(screen, c.x, c.y, PX * 6, ratio2, 24, mix(AMBER, RED, ratio2), ratio2 > 0);
            if (data?.dish) blitCentered(screen, dishRaster(data.dish), c.x, c.y + PX);
            else blitCentered(screen, containerRaster('bowl'), c.x, c.y + PX);
        }
    }
    for (const item of roles) {
        blitCentered(screen, stationRaster(item.role, true, 1), item.x, item.y);
    }
}

/** 像素点环。 */
function ring(
    dst: PixelCanvas,
    cx: number,
    cy: number,
    radius: number,
    ratio: number,
    cells: number,
    color: readonly [number, number, number],
    lit: boolean,
): void {
    const count = Math.round(ratio * cells);
    for (let i = 0; i < cells; i++) {
        const angle = (i / cells) * Math.PI * 2 - Math.PI / 2;
        const x = artX(cx + Math.cos(angle) * radius);
        const y = artY(cy + Math.sin(angle) * radius);
        const on = lit && i < count;
        dst.rect(x, y, 1, 1, on ? color : mix(INK, EDGE.quiet, 0.35), on ? 255 : 235);
    }
}

function drawTickets(screen: PixelCanvas): void {
    const orders = [
        { dish: 'dish_red_bean_soup', orderId: 3, mood: 'normal' as BustMood, ratio: 0.78, steps: ['红豆沙', '椰奶'] },
        { dish: 'dish_mango_pomelo', orderId: 9, mood: 'normal' as BustMood, ratio: 0.52, steps: ['芒果丁', '椰奶', '西米'] },
        { dish: 'dish_taro_cake', orderId: 14, mood: 'angry' as BustMood, ratio: 0.2, steps: ['芋头糕'] },
    ];
    orders.forEach((order, i) => {
        const center = cardCenter(i, orders.length);
        const left = center.x - CARD.width / 2;
        const bottom = center.y - CARD.height / 2;
        const urgent = order.ratio < 0.28;

        // 投影 + 票面 + 亮顶边 / 暗底边（与 OrderCards.drawTicket 同源）
        designRect(screen, center.x + PX, center.y - PX, CARD.width, CARD.height, INK, 170);
        designRect(screen, center.x, center.y, CARD.width, CARD.height, SURFACE.card, 246);
        designRect(screen, center.x, center.y + CARD.height / 2 - PX / 2, CARD.width - PX * 2, PX, EDGE.bright, 200);
        designRect(screen, center.x, center.y - CARD.height / 2 + PX / 2, CARD.width - PX * 2, PX, tier([80, 90, 120], 'structure'));
        designFrame(screen, center.x, center.y, CARD.width, CARD.height, urgent ? ROLE.danger : EDGE.normal);

        // 左栏：半身像窗口 + 立绘
        const bx = left + CARD_BUST.left;
        const by = bottom + CARD_BUST.bottom;
        designRect(screen, bx + CARD_BUST.width / 2, by + CARD_BUST.height / 2, CARD_BUST.width + PX * 2, CARD_BUST.height + PX * 2, mix(SURFACE.card, INK, 0.42));
        designFrame(screen, bx + CARD_BUST.width / 2, by + CARD_BUST.height / 2, CARD_BUST.width + PX * 2, CARD_BUST.height + PX * 2, EDGE.quiet);
        blitCentered(screen, bustRaster(CAST[castIndexOf(order.orderId)], order.mood), bx + CARD_BUST.width / 2, by + CARD_BUST.height / 2);

        // 分隔线
        designRect(screen, left + CARD_CHIP.left - PX * 2, center.y, PX, CARD.height - PX * 8, mix(EDGE.quiet, INK, 0.15), 200);

        // 菜名占位
        rect(screen, artX(left + CARD_CHIP.left + 4), artY(center.y + PX * 15) + 1, 22, 6, TEXT_COLOR.primary, 220);
        // 成品缩略
        blitCentered(screen, dishRaster(order.dish), left + CARD.width - PX * 7, center.y + PX * 13);

        // 组合行：容器 + 每味小料
        const rowY = center.y - PX * 3;
        const chipW = CARD_CHIP.width;
        const chipH = CARD_CHIP.height;
        const startX = left + CARD_CHIP.left + chipW / 2;
        designRect(screen, startX, rowY, chipW, chipH, SURFACE.cardChip);
        designFrame(screen, startX, rowY, chipW, chipH, EDGE.quiet);
        for (let k = 0; k < 3; k++) {
            const x = startX + (k + 1) * (chipW + CARD_CHIP.gap);
            const ready = k < order.steps.length - 1;
            designRect(screen, x, rowY, chipW, chipH, ready ? mix(ROLE.readyDim, INK, 0.62) : SURFACE.cardChip);
            designFrame(screen, x, rowY, chipW, chipH, ready ? ROLE.ready : EDGE.quiet);
        }

        // 耐心条
        const barW = CARD.width - CARD_CHIP.left - PX * 6;
        const barX = left + CARD_CHIP.left;
        const barY = bottom + PX * 3;
        designRect(screen, barX + barW / 2, barY + PX, barW, PX * 2, mix(INK, EDGE.normal, 0.28));
        designRect(screen, barX + (barW * order.ratio) / 2, barY + PX, barW * order.ratio, PX * 2, order.ratio > 0.5 ? ROLE.ready : order.ratio > 0.25 ? ROLE.warn : ROLE.danger);
    });
}

function drawPantry(screen: PixelCanvas): void {
    // 页签：未选中=结构层，选中=交互层 + 焦点色描边与底部指示条
    const tabs = ['底料 4', '小料 4', '果料 4', '浇头 4'];
    tabs.forEach((_, i) => {
        const c = tabCenter(i, tabs.length);
        const w = tabWidth(tabs.length);
        const active = i === 0;
        designRect(screen, c.x, c.y, w, PANTRY.tabHeight, active ? SURFACE.slot : SURFACE.structure);
        designFrame(screen, c.x, c.y, w, PANTRY.tabHeight, active ? ROLE.focus : EDGE.quiet);
        if (active) designRect(screen, c.x, c.y - PANTRY.tabHeight / 2 + PX, w - PX * 2, PX, ROLE.focus);
    });
    // 容器：中性槽 + 虚线提示
    for (let i = 0; i < 2; i++) {
        const c = containerCenter(i);
        designRect(screen, c.x, c.y, PANTRY.containerWidth, PANTRY.height, SURFACE.slot);
        designFrame(screen, c.x, c.y, PANTRY.containerWidth, PANTRY.height, EDGE.normal);
        blitCentered(screen, containerRaster(i === 0 ? 'bowl' : 'plate'), c.x, c.y + PX * 7);
    }
    // 小料：交互面，可用/不可用只差底与描边一档
    const slots = ['ing_red_bean', 'ing_coconut_milk', 'ing_soy_milk', 'ing_almond_tea', 'ing_taro_ball', 'ing_sago', 'ing_grass_jelly', 'ing_lotus_seed'];
    const width = pantryButtonWidth(slots.length);
    slots.forEach((id, i) => {
        const c = pantryCenter(i, slots.length);
        const usable = i !== 5;
        designRect(screen, c.x, c.y, width, PANTRY.height, usable ? SURFACE.slot : SURFACE.slotOff);
        designFrame(screen, c.x, c.y, width, PANTRY.height, usable ? EDGE.normal : EDGE.quiet);
        blitCentered(screen, ingredientRaster(id), c.x, c.y + PX * 7.5);
    });
    // 道具：结构层，只有图标带色
    for (let i = 0; i < 2; i++) {
        const c = powerUpCenter(i);
        designRect(screen, c.x, c.y, POWERUP.width, POWERUP.height, SURFACE.structure);
        designFrame(screen, c.x, c.y, POWERUP.width, POWERUP.height, EDGE.quiet);
        blitCentered(screen, iconRaster(i === 0 ? 'clock' : 'bolt'), c.x, c.y + PX * 6);
    }
    // 垃圾桶：结构层
    designRect(screen, BIN.x, BIN.y, BIN.size, BIN.size, SURFACE.structure);
    designFrame(screen, BIN.x, BIN.y, BIN.size, BIN.size, EDGE.quiet);
    blitTinted(screen, iconRaster('trash'), BIN.x, BIN.y + PX * 3, tier([168, 178, 200], 'structure'));
}

/** 用色块示意一行文字（预览工具没有点阵字体，只看版式）。 */
function textBar(dst: PixelCanvas, cx: number, cy: number, w: number, h: number, c: readonly [number, number, number], a = 220): void {
    designRect(dst, cx, cy, w, h, c, a);
}

/** 整屏模拟：把各层按真实设计坐标叠一遍，用来检查版式有没有打架。 */
function mockScreen(): PixelCanvas {
    const screen = new PixelCanvas(180, 320);
    blit(screen, backgroundRaster(), 0, 0);
    // 招牌：灯箱店名 + 副标题 + 两端灯牌文字（色块示意）
    textBar(screen, 0, 843, 300, 60, mix(ROLE.decorDim, TEXT_COLOR.primary, 0.4));
    textBar(screen, 0, 792, 132, 14, mix(ROLE.decorDim, TEXT_COLOR.tertiary, 0.6), 200);
    textBar(screen, -450, 822, 60, 20, mix(AMBER_DIM, TEXT_COLOR.primary, 0.35));
    textBar(screen, 450, 822, 138, 42, mix(mix(ROLE.decor, TEXT_COLOR.primary, 0.35), WHITE, 0.2));
    // HUD：左「金币 + 金额」、中「目标」、右「时钟 + 倒计时」，中间两条 1px 分区线
    rect(screen, 0, 0, 180, 13, SURFACE.hud, 250);
    for (const zoneX of [-214, 208]) rect(screen, artX(zoneX), 3, 1, 7, EDGE.quiet, 130);
    rect(screen, 0, 12, 180, 1, EDGE.normal, 200);
    // 金币 + 金额（左）、目标（中）、时钟 + 倒计时（右）
    blitCentered(screen, iconRaster('coin'), -488, 921);
    rect(screen, artX(-452), 4, 24, 5, ROLE.value, 235);
    rect(screen, artX(-176), 4, 56, 5, TEXT_COLOR.secondary, 170);
    blitCentered(screen, iconRaster('clock'), 226, 921);
    rect(screen, artX(286), 4, 24, 5, TEXT_COLOR.secondary, 215);
    drawBeltRing(screen);
    drawStations(screen);
    // 带上的货
    blitCentered(screen, ingredientRaster('ing_red_bean'), beltPoint(0.06).x, beltPoint(0.06).y);
    blitCentered(screen, containerRaster('bowl'), beltPoint(0.30).x, beltPoint(0.30).y);
    blitCentered(screen, dishRaster('dish_mango_pomelo'), beltPoint(0.44).x, beltPoint(0.44).y);
    blitCentered(screen, ingredientRaster('ing_sago'), beltPoint(0.70).x, beltPoint(0.70).y);
    // 端口标签（往环心方向 60）
    textBar(screen, PORT_POINTS.input.x, PORT_POINTS.input.y + PORT_LABEL_OFFSET, 96, 30, mix(ROLE.focus, TEXT_COLOR.primary, 0.25));
    textBar(screen, PORT_POINTS.output.x, PORT_POINTS.output.y - PORT_LABEL_OFFSET, 96, 30, mix(ROLE.ready, TEXT_COLOR.primary, 0.2));
    drawTickets(screen);
    drawPantry(screen);
    // 环心跑堂（脚底压在舞台上）
    blitCentered(screen, chibiRaster(OUTFITS[0], 'idle', 0, -1), PORTER_HOME.x, PORTER_HOME.y + (CHIBI_SIZE.h * PX) / 2);
    // 提示文字：吧台台唇里的 LED 走马灯
    textBar(screen, 0, TICKER_Y, 760, 34, BONE, 210);
    return screen;
}

/**
 * 角色墙：Q 版跑堂的全部姿态 × 朝向，加一排顾客半身像（三种情绪）。
 * 单独出一张图，因为它们的画布比普通素材大，挤进 20px 的素材格会互相压。
 */
function characterSheet(): PixelCanvas {
    const cellW = CHIBI_SIZE.w + 6;
    const cellH = CHIBI_SIZE.h + 6;
    const cols = 12;
    const poses: { pose: ChibiPose; frame: number; facing: 1 | -1 }[] = [
        { pose: 'idle', frame: 0, facing: -1 },
        { pose: 'idle', frame: 1, facing: -1 },
        { pose: 'walk', frame: 0, facing: -1 },
        { pose: 'walk', frame: 1, facing: -1 },
        { pose: 'walk', frame: 2, facing: -1 },
        { pose: 'walk', frame: 3, facing: -1 },
        { pose: 'reach', frame: 0, facing: -1 },
        { pose: 'carry', frame: 0, facing: -1 },
        { pose: 'toss', frame: 0, facing: -1 },
        { pose: 'idle', frame: 0, facing: 1 },
        { pose: 'reach', frame: 0, facing: 1 },
        { pose: 'carry', frame: 0, facing: 1 },
    ];
    const moods: BustMood[] = ['normal', 'happy', 'angry'];
    const rows = 1 + OUTFITS.length + Math.ceil((CAST.length * moods.length) / cols);
    const sheet = new PixelCanvas(cols * cellW, rows * (cellH + 2));
    sheet.rect(0, 0, sheet.w, sheet.h, mix(INK, [18, 22, 40], 0.85));

    poses.forEach((spec, i) => {
        const src = chibiRaster(OUTFITS[0], spec.pose, spec.frame, spec.facing);
        blit(sheet, src, (i % cols) * cellW + 3, Math.floor(i / cols) * (cellH + 2) + 3, 1);
    });

    // 其余两套配色各来一个站姿
    OUTFITS.slice(1).forEach((outfit, row) => {
        const y = (row + 1) * (cellH + 2) + 3;
        const src = chibiRaster(outfit, 'idle', 0, -1);
        blit(sheet, src, 3, y, 1);
    });

    const bustRow = 1 + OUTFITS.length;
    CAST.forEach((member, i) => {
        moods.forEach((mood, mi) => {
            const index = i * moods.length + mi;
            const col = index % cols;
            const row = bustRow + Math.floor(index / cols);
            blit(sheet, bustRaster(member, mood), col * cellW + 3, row * (cellH + 2) + 3, 1);
        });
    });
    void BUST_SIZE;
    return sheet;
}

// ---------------------------------------------------------------- 输出

const outDir = join(process.cwd(), 'temp', 'pixel-preview');
mkdirSync(outDir, { recursive: true });

const wallPath = join(outDir, 'sprites.png');
writeFileSync(wallPath, encodePng(upscale(spriteWall(), 4)));

const bgPath = join(outDir, 'background.png');
writeFileSync(bgPath, encodePng(upscale(backgroundRaster(), 3)));

const screenPath = join(outDir, 'screen.png');
writeFileSync(screenPath, encodePng(upscale(mockScreen(), 3)));

const charPath = join(outDir, 'characters.png');
writeFileSync(charPath, encodePng(upscale(characterSheet(), 4)));

console.log(`已输出：`);
console.log(`  ${wallPath}`);
console.log(`  ${bgPath}`);
console.log(`  ${screenPath}`);
console.log(`  ${charPath}`);
void WHITE;
void mix;
void SPRITE_SIZE;
void cardCenter;
void pantryCenter;
