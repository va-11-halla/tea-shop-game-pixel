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
import { SCENE, backgroundRaster } from '../../assets/scripts/presentation/pixel/sceneBuilders';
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
import { PX } from '../../assets/scripts/presentation/pixel/px';
import {
    AMBER,
    AMBER_DIM,
    BONE,
    CYAN,
    CYAN_DIM,
    DIM,
    GREEN,
    INK,
    LINE,
    LINE_HI,
    PINK,
    RED,
    STEEL_DARK,
    WHITE,
    mix,
} from '../../assets/scripts/presentation/pixel/palette';
import {
    BELT,
    CARD,
    CARD_CHIP,
    PANTRY,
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

    rect(screen, cx - outerArt, cy - halfArt, outerArt * 2, trackArt, mix(STEEL_DARK, INK, 0.35));
    rect(screen, cx - outerArt, cy + halfArt - trackArt, outerArt * 2, trackArt, mix(STEEL_DARK, INK, 0.35));
    rect(screen, cx - outerArt, cy - halfArt + trackArt, trackArt, halfArt * 2 - trackArt * 2, mix(STEEL_DARK, INK, 0.35));
    rect(screen, cx + halfArt - trackArt, cy - halfArt + trackArt, trackArt, halfArt * 2 - trackArt * 2, mix(STEEL_DARK, INK, 0.35));
    screen.frame(cx - outerArt, cy - outerArt, outerArt * 2, outerArt * 2, mix(LINE_HI, INK, 0.25));
    screen.frame(cx - innerArt, cy - innerArt, innerArt * 2, innerArt * 2, mix(STEEL_DARK, INK, 0.45));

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
            mix(LINE, INK, 0.5),
        );
    }

    // 存取区高亮
    for (const phase of [0.125, 0.375, 0.625, 0.875]) {
        for (let i = -8; i <= 8; i++) {
            const p = beltPoint(phase + i * 0.0009);
            rect(screen, artX(p.x) - 1, artY(p.y) - 1, 2, 2, AMBER, 70);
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
        dst.rect(x, y, 1, 1, on ? color : mix([30, 34, 54], INK, 0.2), on ? 255 : 235);
    }
}

function drawTickets(screen: PixelCanvas): void {
    const orders = [
        { dish: 'dish_red_bean_soup', mood: 'normal', ratio: 0.78, steps: ['红豆沙', '椰奶'] },
        { dish: 'dish_mango_pomelo', mood: 'happy', ratio: 0.52, steps: ['芒果丁', '椰奶', '西米'] },
        { dish: 'dish_taro_cake', mood: 'angry', ratio: 0.2, steps: ['芋头糕'] },
    ];
    orders.forEach((order, i) => {
        const center = cardCenter(i, orders.length);
        const accent = [CYAN, PINK, AMBER][i % 3];
        designRect(screen, center.x, center.y, CARD.width, CARD.height, mix(INK, [20, 24, 44], 0.75), 240);
        designFrame(screen, center.x, center.y, CARD.width, CARD.height, mix(accent, INK, 0.55));
        // 顶部霓虹条
        designRect(
            screen,
            center.x,
            center.y + CARD.height / 2 - PX * 1.5,
            CARD.width - PX * 2,
            PX * 2,
            accent,
            220,
        );
        // 顾客 + 成品
        blitCentered(screen, customerRaster(order.mood), center.x - CARD.width / 2 + PX * 5, center.y + PX * 8);
        blitCentered(screen, dishRaster(order.dish), center.x + CARD.width / 2 - PX * 6, center.y + PX * 8);
        // 组合行
        const startX = center.x - CARD.width / 2 + CARD_CHIP.left + CARD_CHIP.width / 2;
        designRect(screen, startX, center.y - PX * 4, CARD_CHIP.width, CARD_CHIP.height, mix([58, 62, 84], INK, 0.2));
        for (let s = 0; s < 3; s++) {
            const x = startX + (s + 1) * (CARD_CHIP.width + CARD_CHIP.gap);
            const ready = s < order.steps.length - 1;
            designRect(screen, x, center.y - PX * 4, CARD_CHIP.width, CARD_CHIP.height, ready ? mix([36, 74, 54], INK, 0.15) : mix([36, 40, 60], INK, 0.1));
            designFrame(screen, x, center.y - PX * 4, CARD_CHIP.width, CARD_CHIP.height, ready ? GREEN : LINE);
        }
        // 耐心条
        const barW = CARD.width - PX * 6;
        const barX = center.x - barW / 2;
        const barY = center.y - CARD.height / 2 + PX * 5;
        designRect(screen, center.x, barY + PX, barW, PX * 3, mix(INK, LINE, 0.25));
        designRect(screen, barX + (barW * order.ratio) / 2, barY + PX, barW * order.ratio, PX, order.ratio > 0.5 ? GREEN : order.ratio > 0.25 ? AMBER : RED);
    });
}

function drawPantry(screen: PixelCanvas): void {
    // 页签
    const tabs = ['底料 4', '小料 4', '果料 4', '浇头 4'];
    tabs.forEach((_, i) => {
        const c = tabCenter(i, tabs.length);
        const w = tabWidth(tabs.length);
        designRect(screen, c.x, c.y, w, PANTRY.tabHeight, i === 0 ? mix(AMBER_DIM, INK, 0.2) : mix([30, 34, 56], INK, 0.1));
        designFrame(screen, c.x, c.y, w, PANTRY.tabHeight, i === 0 ? AMBER : LINE);
    });
    // 容器
    for (let i = 0; i < 2; i++) {
        const c = containerCenter(i);
        designRect(screen, c.x, c.y, PANTRY.containerWidth, PANTRY.height, mix([52, 46, 70], INK, 0.15));
        designFrame(screen, c.x, c.y, PANTRY.containerWidth, PANTRY.height, mix([176, 156, 200], INK, 0.2));
        blitCentered(screen, containerRaster(i === 0 ? 'bowl' : 'plate'), c.x, c.y + PX * 3);
    }
    // 小料
    const slots = ['ing_red_bean', 'ing_coconut_milk', 'ing_soy_milk', 'ing_almond_tea', 'ing_taro_ball', 'ing_sago', 'ing_grass_jelly', 'ing_lotus_seed'];
    const width = pantryButtonWidth(slots.length);
    slots.forEach((id, i) => {
        const c = pantryCenter(i, slots.length);
        designRect(screen, c.x, c.y, width, PANTRY.height, mix([34, 40, 66], INK, 0.15));
        designFrame(screen, c.x, c.y, width, PANTRY.height, mix(LINE, CYAN_DIM, 0.3));
        blitCentered(screen, ingredientRaster(id), c.x, c.y + PX * 3.5);
    });
    // 道具 + 垃圾桶
    for (let i = 0; i < 2; i++) {
        const c = powerUpCenter(i);
        designRect(screen, c.x, c.y, 150, 72, mix([28, 34, 58], INK, 0.1));
        designFrame(screen, c.x, c.y, 150, 72, i === 0 ? mix(AMBER, INK, 0.45) : mix(CYAN, INK, 0.45));
        blitCentered(screen, iconRaster(i === 0 ? 'clock' : 'bolt'), c.x - PX * 8, c.y);
    }
    designRect(screen, 392, -868, 104, 104, mix([26, 34, 46], INK, 0.1));
    designFrame(screen, 392, -868, 104, 104, mix(GREEN, INK, 0.45));
    blitCentered(screen, iconRaster('trash'), 392, -868);
}

/** 整屏模拟：把各层按真实设计坐标叠一遍，用来检查版式有没有打架。 */
function mockScreen(): PixelCanvas {
    const screen = new PixelCanvas(180, 320);
    blit(screen, backgroundRaster(), 0, 0);
    // 招牌带文字位置（用色块示意）
    rect(screen, 62, SCENE.signY + 9, 56, 8, mix(PINK, INK, 0.55), 210);
    // HUD
    rect(screen, 12, 3, 30, 6, mix(CYAN, INK, 0.35));
    rect(screen, 140, 3, 26, 6, mix(AMBER, INK, 0.35));
    drawBeltRing(screen);
    drawStations(screen);
    // 带上的货
    blitCentered(screen, ingredientRaster('ing_red_bean'), beltPoint(0.06).x, beltPoint(0.06).y);
    blitCentered(screen, containerRaster('bowl'), beltPoint(0.30).x, beltPoint(0.30).y);
    blitCentered(screen, dishRaster('dish_mango_pomelo'), beltPoint(0.44).x, beltPoint(0.44).y);
    blitCentered(screen, ingredientRaster('ing_sago'), beltPoint(0.70).x, beltPoint(0.70).y);
    drawTickets(screen);
    drawPantry(screen);
    // 中央徽标
    const r = 78 / PX / 2;
    for (let i = 0; i < 28; i++) {
        const angle = (i / 28) * Math.PI * 2;
        rect(screen, artX(Math.cos(angle) * r * 2 * 0.5) - 1, Math.round(160 + Math.sin(angle) * r) , 1, 1, AMBER, 220);
    }
    return screen;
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

console.log(`已输出：`);
console.log(`  ${wallPath}`);
console.log(`  ${bgPath}`);
console.log(`  ${screenPath}`);
void DIM;
void WHITE;
void BONE;
void mix;
void SPRITE_SIZE;
void cardCenter;
void pantryCenter;
