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
import { SURFACE, EDGE, ROLE, tier } from './theme';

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

/** 后墙：三档渐变 + 墙板缝 + 两条暗霓虹灯管（L0 环境层，全部压到最暗）。 */
function drawWall(c: PixelCanvas): void {
    c.gradientRect(0, 0, ART_W, SCENE.counterY, INK, mix(NIGHT, INK, 0.25), 5);
    // 墙板缝
    for (let y = 24; y < SCENE.counterY; y += 16) {
        c.hline(0, ART_W - 1, y, mix(NIGHT, INK, 0.5), 130);
        for (let x = ((y / 16) % 2) * 8; x < ART_W; x += 16) c.vline(x, y, y + 15, mix(NIGHT, INK, 0.55), 90);
    }
    // 竖向霓虹灯管：只留一点「通电」的暗示，不能抢玩法
    for (const x of [4, ART_W - 5]) {
        c.vline(x, 20, 150, tier(PINK_DIM, 'ambient'), 110);
        c.vline(x, 44, 128, tier(PINK, 'ambient'), 55);
    }
    // 吊灯打在墙上的光池：几层同心抖动椭圆，透明度极低，只为了让中段不是死黑
    for (let i = 6; i >= 1; i--) {
        c.ellipse(90, 148, i * 13, i * 10, mix(tier(AMBER_DIM, 'ambient'), NIGHT, 0.55), 14);
    }
    // 墙脚线
    c.hline(0, ART_W - 1, SCENE.counterY - 4, tier(LINE, 'ambient'));
    c.hline(0, ART_W - 1, SCENE.counterY - 3, mix(INK, LINE, 0.18), 220);
}

/** 窗外：雨夜城市。整体降到 L0，只保留「窗外有光」这一层信息。 */
function drawWindow(c: PixelCanvas): void {
    const { x, y, w, h } = SCENE.window;
    c.rect(x, y, w, h, mix(tier(CYAN_DIM, 'ambient'), INK, 0.35));
    // 天空 / 楼群剪影
    c.gradientRect(x, y, w, h - 10, mix(tier(CYAN_DIM, 'ambient'), INK, 0.15), mix(INK, CYAN_DIM, 0.28), 3);
    for (let i = 0; i < 22; i++) {
        const bw = 3 + Math.floor(hash(i * 3.1) * 5);
        const bx = x + Math.floor(hash(i * 7.7) * (w - bw));
        const bh = 5 + Math.floor(hash(i * 1.9) * 14);
        c.rect(bx, y + h - bh, bw, bh, mix(INK, tier(CYAN_DIM, 'ambient'), 0.55));
        for (let wy = y + h - bh + 1; wy < y + h - 2; wy += 2) {
            for (let wx = bx + 1; wx < bx + bw - 1; wx += 2) {
                if (hash(wx * 3 + wy * 5) > 0.62) {
                    c.plot(wx, wy, i % 3 === 0 ? tier(AMBER, 'ambient') : tier(CYAN, 'ambient'), 105);
                }
            }
        }
    }
    // 雨丝
    for (let i = 0; i < 34; i++) {
        const rx = x + Math.floor(hash(i * 11.3) * w);
        const ry = y + Math.floor(hash(i * 5.1) * (h - 6));
        c.vline(rx, ry, Math.min(y + h - 1, ry + 2), tier(GLASS_DIM, 'ambient'), 70);
    }
    // 铝合金窗框：暗金属，只有左上一点反光
    c.frame(x - 1, y - 1, w + 2, h + 2, tier(STEEL_DARK, 'ambient'));
    c.hline(x, x + w - 1, y, mix(tier(LINE_HI, 'ambient'), INK, 0.35));
    c.vline(x + Math.floor(w / 2), y, y + h - 1, tier(STEEL_DARK, 'ambient'));
    c.hline(x, x + w - 1, y + Math.floor(h / 2), tier(STEEL_DARK, 'ambient'));
}

/** 后墙酒架：一排排瓶子。压成 L0，只留剪影与一点点颜色。 */
function drawShelf(c: PixelCanvas): void {
    const { x, y, w } = SCENE.shelf;
    const boardColor = mix(tier(WOOD_DARK, 'ambient'), INK, 0.35);
    for (let row = 0; row < 3; row++) {
        const sy = y + row * 14;
        c.rect(x, sy + 11, w, 3, boardColor);
        c.hline(x, x + w - 1, sy + 11, mix(tier(WOOD_HI, 'ambient'), INK, 0.4), 170);
        c.hline(x, x + w - 1, sy + 13, INK);
        for (let i = 0; i < 6; i++) {
            const bx = x + 2 + i * 9;
            const bh = 5 + Math.floor(hash((row + 1) * 13 + i * 3) * 4);
            const tint = [AMBER, PINK, CYAN, VIOLET, LIME_DIM, AMBER_DIM][(i + row) % 6];
            c.rect(bx, sy + 11 - bh, 4, bh, mix(tier(tint, 'ambient'), INK, 0.42));
            c.vline(bx + 1, sy + 12 - bh, sy + 10, mix(tier(tint, 'ambient'), INK, 0.22), 110);
            c.plot(bx + 3, sy + 11 - bh, tier(tint, 'ambient'), 150);
        }
        // 架子后面的灯带：暖光但只到「看得见」的程度
        c.hline(x, x + w - 1, sy + 10, tier(AMBER_DIM, 'ambient'), 80);
    }
}

/** 吊灯：灯罩 + 光锥。是背景里最亮的地方，但仍然低于任何前景面板。 */
function drawLamps(c: PixelCanvas): void {
    for (const lampX of SCENE.lamps) {
        c.vline(lampX, 8, 16, tier(STEEL_DARK, 'ambient'));
        // 灯罩
        c.rect(lampX - 5, 16, 11, 2, mix(tier(STEEL_DARK, 'ambient'), tier(LINE, 'structure'), 0.4));
        c.rect(lampX - 4, 18, 9, 2, tier(mix(AMBER, PINK, 0.3), 'ambient'));
        c.hline(lampX - 4, lampX + 4, 20, tier(mix(AMBER, WHITE, 0.5), 'ambient'));
        // 光锥：透明度砍一半，避免在墙上糊出一块亮斑
        for (let i = 0; i < 14; i++) {
            const half = 2 + i * 0.9;
            const alpha = Math.max(0, 26 - i * 1.5);
            c.hline(lampX - half, lampX + half, 21 + i, tier(AMBER, 'ambient'), alpha);
        }
    }
}

/**
 * 招牌带：店名霓虹。
 *
 * 改成「一条细长的灯箱」：一块暗底、两道 1px 灯管、四周留白，
 * 面积比原来小、边框从 3px 粗描边改成 1px，让它在信息层级上明确的低于出餐票。
 */
function drawSignBand(c: PixelCanvas): void {
    const y = SCENE.signY + 6;
    const w = 104;
    const x = Math.round((ART_W - w) / 2);
    const rail = tier(ROLE.decor, 'ambient');
    c.rect(x, y, w, 15, mix(INK, SURFACE.structure, 0.45), 235);
    c.frame(x, y, w, 15, mix(rail, INK, 0.25));
    // 上下两道灯管：上亮下暗
    c.hline(x + 1, x + w - 2, y + 1, rail, 200);
    c.hline(x + 1, x + w - 2, y + 13, mix(rail, INK, 0.35), 170);
    // 灯箱两侧的小黑挡板，代替原来那两颗亮灯
    c.vline(x, y, y + 14, mix(INK, rail, 0.18));
    c.vline(x + w - 1, y, y + 14, mix(INK, rail, 0.18));
}

/** 地面：暗色瓷砖 + 极淡的霓虹倒影。 */
function drawFloor(c: PixelCanvas): void {
    const top = SCENE.counterY - 4;
    c.gradientRect(0, top, ART_W, SCENE.counterH, mix(INK, DEEP, 0.35), INK, 3);
    for (let y = top + 4; y < ART_H; y += 12) {
        for (let x = (y % 24 === 0 ? 0 : 12); x < ART_W; x += 24) {
            c.frame(x, y, 22, 10, mix(INK, LINE, 0.2), 120);
        }
    }
    // 霓虹倒影：压到几乎看不见，只当色偏
    c.ditherRect(0, top, ART_W, 6, mix(INK, DEEP, 0.5), tier(PINK_DIM, 'ambient'), 0.08);
    c.ditherRect(0, top + 6, ART_W, 5, mix(INK, DEEP, 0.5), tier(CYAN_DIM, 'ambient'), 0.06);
    c.ditherRect(0, top + 10, ART_W, ART_H - top - 10, mix(INK, DEEP, 0.4), INK, 0.55);
}

/** 前景木吧台：L0 环境层，只做「厚度」和木纹，霓虹灯带压成一道暗线。 */
function drawCounter(c: PixelCanvas): void {
    const y = SCENE.counterY;
    const h = SCENE.counterH;
    const face = tier(WOOD, 'ambient');
    const faceHi = tier(WOOD_HI, 'ambient');
    // 台面（唯一略亮的一条，形成「台沿」）
    c.rect(0, y, ART_W, 3, mix(tier(WOOD_HI, 'structure'), INK, 0.3));
    c.hline(0, ART_W - 1, y, mix(faceHi, INK, 0.15));
    c.hline(0, ART_W - 1, y + 2, mix(face, INK, 0.3));
    // 木纹
    for (let i = 0; i < 26; i++) {
        const gx = Math.floor(hash(i * 4.3) * ART_W);
        c.hline(gx, Math.min(ART_W - 1, gx + 6 + Math.floor(hash(i) * 8)), y + 4 + (i % 3), mix(face, INK, 0.28), 110);
    }
    // 立面
    c.gradientRect(0, y + 6, ART_W, h - 6, mix(face, INK, 0.2), INK, 3);
    for (let x = 0; x < ART_W; x += 30) c.vline(x, y + 6, ART_H - 1, mix(face, INK, 0.45), 140);
    // 霓虹灯带：只留一道 1px 的暗线，证明这吧台通着电
    c.hline(0, ART_W - 1, y + 7, tier(ROLE.decor, 'ambient'), 120);
    c.hline(0, ART_W - 1, y + 8, mix(tier(ROLE.decor, 'ambient'), INK, 0.5), 90);
    // 铆钉
    for (let x = 4; x < ART_W; x += 12) {
        c.plot(x, y + 1, mix(faceHi, INK, 0.05), 170);
        c.plot(x + 1, y + 1, mix(face, INK, 0.55), 170);
    }
}

/** 顶部状态条底板（L3 信息层）：一条干净的深色带 + 1px 下沿，不放任何装饰。 */
function drawHudBar(c: PixelCanvas): void {
    c.rect(0, 0, ART_W, SCENE.hudH, SURFACE.hud, 250);
    c.hline(0, ART_W - 1, 0, mix(EDGE.quiet, INK, 0.25), 190);
    c.hline(0, ART_W - 1, SCENE.hudH - 1, EDGE.normal, 200);
    c.hline(0, ART_W - 1, SCENE.hudH, mix(EDGE.normal, INK, 0.6), 150);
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
