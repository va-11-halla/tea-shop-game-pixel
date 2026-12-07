import { PixelCanvas } from './raster';
import { ART_H, ART_W } from './px';
import {
    AMBER,
    AMBER_DIM,
    CYAN,
    CYAN_DIM,
    DEEP,
    DIM,
    GLASS_DIM,
    GREY,
    INK,
    LIME_DIM,
    LINE,
    LINE_HI,
    NIGHT,
    PANEL,
    PANEL_HI,
    PINK,
    PINK_DIM,
    STEEL_DARK,
    VIOLET,
    WHITE,
    WOOD,
    WOOD_DARK,
    WOOD_HI,
    mix,
    shade,
} from './palette';

/** 整数哈希：给窗户、雨丝、瓷砖用固定随机，保证每次生成长得一样。 */
function hash(n: number): number {
    let x = Math.sin(n * 12.9898) * 43758.5453;
    x -= Math.floor(x);
    return x;
}

/** 背景版式（美术像素坐标，180×320，y 向下）。世界几何也从这里读，保证贴图与玩法对齐。 */
export const SCENE = {
    /** 顶部状态条高度（设计 78）。 */
    hudH: 13,
    /** 招牌带：店名霓虹所在的高度。 */
    signY: 16,
    signH: 26,
    /** 吧台正面（前景木台）起始高度：传送带最低点在这之上。 */
    counterY: 236,
    counterH: 84,
    /** 后墙窗户。 */
    window: { x: 8, y: 26, w: 46, h: 34 },
    /** 后墙酒架。 */
    shelf: { x: 118, y: 44, w: 54, h: 42 },
    /** 吊灯位置。 */
    lamps: [26, 154],
} as const;

/** 后墙：三档渐变 + 竖向霓虹灯管 + 墙面噪点。 */
function drawWall(c: PixelCanvas): void {
    c.gradientRect(0, 0, ART_W, SCENE.counterY, INK, NIGHT, 5);
    // 墙板缝
    for (let y = 24; y < SCENE.counterY; y += 16) {
        c.hline(0, ART_W - 1, y, mix(NIGHT, INK, 0.45), 190);
        for (let x = ((y / 16) % 2) * 8; x < ART_W; x += 16) c.vline(x, y, y + 15, mix(NIGHT, INK, 0.35), 120);
    }
    // 竖向霓虹灯管
    for (const x of [4, ART_W - 5]) {
        c.vline(x, 20, 150, PINK_DIM, 150);
        c.vline(x, 40, 130, PINK, 90);
    }
    // 墙脚线
    c.hline(0, ART_W - 1, SCENE.counterY - 4, LINE, 200);
    c.hline(0, ART_W - 1, SCENE.counterY - 3, shade(LINE, -0.4), 220);
}

/** 窗外：雨夜城市。整块是「亮着的窗口」，给暗色画面一个高对比区域。 */
function drawWindow(c: PixelCanvas): void {
    const { x, y, w, h } = SCENE.window;
    c.rect(x, y, w, h, mix(CYAN_DIM, INK, 0.55));
    // 天空 / 楼群剪影
    c.gradientRect(x, y, w, h - 10, mix(CYAN_DIM, INK, 0.2), mix(CYAN_DIM, INK, 0.7), 3);
    for (let i = 0; i < 26; i++) {
        const bw = 3 + Math.floor(hash(i * 3.1) * 5);
        const bx = x + Math.floor(hash(i * 7.7) * (w - bw));
        const bh = 5 + Math.floor(hash(i * 1.9) * 16);
        c.rect(bx, y + h - bh, bw, bh, mix(INK, CYAN_DIM, 0.35));
        for (let wy = y + h - bh + 1; wy < y + h - 2; wy += 2) {
            for (let wx = bx + 1; wx < bx + bw - 1; wx += 2) {
                if (hash(wx * 3 + wy * 5) > 0.55) c.plot(wx, wy, i % 3 === 0 ? AMBER : CYAN, 190);
            }
        }
    }
    // 雨丝
    for (let i = 0; i < 40; i++) {
        const rx = x + Math.floor(hash(i * 11.3) * w);
        const ry = y + Math.floor(hash(i * 5.1) * (h - 6));
        c.vline(rx, ry, Math.min(y + h - 1, ry + 2), GLASS_DIM, 130);
    }
    // 铝合金窗框
    c.frame(x - 1, y - 1, w + 2, h + 2, STEEL_DARK);
    c.hline(x, x + w - 1, y, LINE_HI);
    c.vline(x + Math.floor(w / 2), y, y + h - 1, STEEL_DARK);
    c.hline(x, x + w - 1, y + Math.floor(h / 2), STEEL_DARK);
}

/** 后墙酒架：一排排瓶子，暖冷交错，是「酒吧」这个题材最容易读出来的形状。 */
function drawShelf(c: PixelCanvas): void {
    const { x, y, w } = SCENE.shelf;
    const boardColor = mix(WOOD_DARK, INK, 0.2);
    for (let row = 0; row < 3; row++) {
        const sy = y + row * 14;
        c.rect(x, sy + 11, w, 3, boardColor);
        c.hline(x, x + w - 1, sy + 11, mix(WOOD_HI, INK, 0.35));
        c.hline(x, x + w - 1, sy + 13, INK);
        for (let i = 0; i < 6; i++) {
            const bx = x + 2 + i * 9;
            const bh = 5 + Math.floor(hash((row + 1) * 13 + i * 3) * 4);
            const tint = [AMBER, PINK, CYAN, VIOLET, LIME_DIM, AMBER_DIM][(i + row) % 6];
            c.rect(bx, sy + 11 - bh, 4, bh, mix(tint, INK, 0.55));
            c.vline(bx + 1, sy + 12 - bh, sy + 10, mix(tint, WHITE, 0.35), 200);
            c.plot(bx + 3, sy + 11 - bh, mix(tint, WHITE, 0.5));
        }
        // 架子后面的暖色灯带
        c.hline(x, x + w - 1, sy + 10, AMBER_DIM, 140);
    }
}

/** 吊灯：灯罩 + 光锥（抖动半透明）+ 光晕点。 */
function drawLamps(c: PixelCanvas): void {
    for (const lampX of SCENE.lamps) {
        c.vline(lampX, 8, 16, STEEL_DARK);
        // 灯罩
        c.rect(lampX - 5, 16, 11, 2, mix(STEEL_DARK, LINE_HI, 0.4));
        c.rect(lampX - 4, 18, 9, 2, mix(AMBER, PINK, 0.3));
        c.hline(lampX - 4, lampX + 4, 20, mix(AMBER, WHITE, 0.6));
        // 光锥
        for (let i = 0; i < 14; i++) {
            const half = 2 + i * 0.9;
            const alpha = Math.max(0, 54 - i * 3);
            c.hline(lampX - half, lampX + half, 21 + i, AMBER, alpha);
        }
    }
}

/** 招牌带：一圈霓虹框，店名文字由表现层用 Label 叠上去。 */
function drawSignBand(c: PixelCanvas): void {
    const y = SCENE.signY + 6;
    const w = 104;
    const x = Math.round((ART_W - w) / 2);
    c.rect(x, y, w, 15, mix(INK, PANEL, 0.5), 235);
    c.frame(x, y, w, 15, shade(PINK, -0.45));
    c.hline(x + 1, x + w - 2, y + 1, PINK, 220);
    c.hline(x + 1, x + w - 2, y + 13, PINK_DIM, 190);
    for (let i = 2; i < w - 2; i += 3) {
        c.plot(x + i, y + 2, mix(PINK, WHITE, 0.45), 210);
    }
    // 两侧小灯
    for (const lx of [x - 6, x + w + 4]) {
        c.disc(lx, y + 7, 2, PINK_DIM);
        c.disc(lx, y + 7, 1, PINK);
        c.plot(lx, y + 6, WHITE, 200);
    }
}

/** 地面：暗色瓷砖 + 霓虹倒影 + 传送带外圈警戒线。 */
function drawFloor(c: PixelCanvas): void {
    const top = SCENE.counterY - 4;
    c.gradientRect(0, top, ART_W, SCENE.counterH, mix(DEEP, INK, 0.3), INK, 3);
    for (let y = top + 4; y < ART_H; y += 12) {
        for (let x = (y % 24 === 0 ? 0 : 12); x < ART_W; x += 24) {
            c.frame(x, y, 22, 10, mix(INK, LINE, 0.28), 150);
        }
    }
    // 霓虹倒影：粉 / 青两道横条，抖动过渡
    c.ditherRect(0, top, ART_W, 6, mix(INK, DEEP, 0.5), PINK_DIM, 0.16);
    c.ditherRect(0, top + 6, ART_W, 5, mix(INK, DEEP, 0.5), CYAN_DIM, 0.12);
    // 下半场（前台）压暗，把视觉重心推回传送带
    c.ditherRect(0, top + 10, ART_W, ART_H - top - 10, mix(INK, DEEP, 0.4), INK, 0.55);
}

/** 前景木吧台：厚台面 + 木纹 + 霓虹灯带 + 铆钉。 */
function drawCounter(c: PixelCanvas): void {
    const y = SCENE.counterY;
    const h = SCENE.counterH;
    // 台面
    c.rect(0, y, ART_W, 8, WOOD);
    c.hline(0, ART_W - 1, y, WOOD_HI);
    c.hline(0, ART_W - 1, y + 1, mix(WOOD_HI, WHITE, 0.25));
    c.hline(0, ART_W - 1, y + 7, shade(WOOD, -0.45));
    // 木纹
    for (let i = 0; i < 26; i++) {
        const gx = Math.floor(hash(i * 4.3) * ART_W);
        c.hline(gx, Math.min(ART_W - 1, gx + 6 + Math.floor(hash(i) * 8)), y + 3 + (i % 3), shade(WOOD, -0.25), 120);
    }
    // 立面
    c.gradientRect(0, y + 8, ART_W, h - 8, shade(WOOD, -0.35), INK, 3);
    for (let x = 0; x < ART_W; x += 30) c.vline(x, y + 8, ART_H - 1, shade(WOOD, -0.55), 160);
    // 霓虹灯带
    c.hline(0, ART_W - 1, y + 10, PINK, 170);
    c.hline(0, ART_W - 1, y + 11, PINK_DIM, 150);
    c.hline(0, ART_W - 1, y + 12, CYAN_DIM, 90);
    // 铆钉
    for (let x = 4; x < ART_W; x += 12) {
        c.plot(x, y + 5, mix(WOOD_HI, WHITE, 0.5), 200);
        c.plot(x + 1, y + 5, shade(WOOD, -0.5), 200);
    }
}

/** 顶部状态条底板：霓虹下沿 + 两颗指示点。 */
function drawHudBar(c: PixelCanvas): void {
    c.rect(0, 0, ART_W, SCENE.hudH, mix(INK, PANEL, 0.35), 245);
    c.hline(0, ART_W - 1, SCENE.hudH - 1, CYAN_DIM, 200);
    c.hline(0, ART_W - 1, SCENE.hudH, mix(CYAN_DIM, INK, 0.4), 160);
    c.hline(0, ART_W - 1, 0, shade(PANEL_HI, -0.2), 180);
    const dots = [5, ART_W - 6];
    for (const dx of dots) {
        c.disc(dx, 6, 2, PINK_DIM);
        c.disc(dx, 6, 1, PINK);
    }
}

/** 把整张背景画出来（只画一次，之后整局复用）。 */
export function backgroundRaster(): PixelCanvas {
        const c = new PixelCanvas(ART_W, ART_H);
        drawWall(c);
        drawFloor(c);
        drawWindow(c);
        drawShelf(c);
        drawLamps(c);
        drawSignBand(c);
        drawHudBar(c);
        drawCounter(c);
        // 四周暗角：像素画用「一圈圈变暗」而不是 alpha 渐变贴图
        for (let i = 0; i < 8; i++) {
            c.frame(-1 + i, -1 + i, ART_W + 2 - i * 2, ART_H + 2 - i * 2, INK, 26 + i * 4);
        }
    return c;
}

/** 全屏覆盖层：扫描线 + 轻微噪点 + 顶部 / 底部压暗。盖在世界之上，HUD 之下。 */
export function crtOverlayRaster(): PixelCanvas {
        const c = new PixelCanvas(ART_W, ART_H);
        for (let y = 0; y < ART_H; y += 2) {
            for (let x = 0; x < ART_W; x++) c.plot(x, y, [0, 0, 0], 46);
        }
        // 偶发亮点（荧光粉噪点），给静态画面一点「通电」感
        for (let i = 0; i < 260; i++) {
            const x = Math.floor(hash(i * 2.7) * ART_W);
            const y = Math.floor(hash(i * 9.3) * ART_H);
            c.plot(x, y, i % 5 === 0 ? CYAN : PINK, 22);
        }
        // 上下压暗
        for (let i = 0; i < 10; i++) c.hline(0, ART_W - 1, i, INK, 70 - i * 6);
        for (let i = 0; i < 12; i++) c.hline(0, ART_W - 1, ART_H - 1 - i, INK, 80 - i * 6);
    return c;
}

/** 纯色 1×1 白色像素：做进度条、分隔线、遮罩的通用底片（靠 node 颜色与尺寸拉伸）。 */
export function whitePixelRaster(): PixelCanvas {
        const c = new PixelCanvas(1, 1);
        c.plot(0, 0, [255, 255, 255]);
    return c;
}

/** 传送带地砖（6×6）：金属履带 + 中央高光，沿环铺满。 */
export function beltTileRaster(): PixelCanvas {
        const c = new PixelCanvas(6, 6);
        c.rect(0, 0, 6, 6, mix(STEEL_DARK, INK, 0.35));
        c.hline(0, 5, 1, mix(LINE_HI, INK, 0.3));
        c.hline(0, 5, 4, shade(STEEL_DARK, -0.3));
        c.vline(0, 0, 5, shade(STEEL_DARK, -0.5));
        c.plot(3, 2, GREY, 160);
    return c;
}

/** 未点亮的霓虹管（本关用不到的台子边上那条）。 */
export function deadNeonRaster(): PixelCanvas {
        const c = new PixelCanvas(8, 3);
        c.rect(0, 0, 8, 3, mix(DIM, INK, 0.45));
        c.hline(0, 7, 1, mix(DIM, INK, 0.2));
    return c;
}
