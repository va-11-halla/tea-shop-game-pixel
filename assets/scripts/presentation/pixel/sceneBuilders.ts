import { PixelCanvas } from './raster';
import { ART_H, ART_W } from './px';
import {
    AMBER_DIM,
    BONE,
    CYAN,
    CYAN_DIM,
    DEEP,
    DIM,
    GREY,
    INK,
    LIME_DIM,
    LINE,
    LINE_HI,
    NIGHT,
    PINK,
    PINK_DIM,
    STEEL_DARK,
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

/**
 * 背景版式（美术像素坐标，180×320，y 向下）。世界几何也从这里读，保证贴图与玩法对齐。
 *
 * 版式是三段：**招牌横梁 / 出餐票 / 传送带环 + 环心操作岛 / 吧台**。
 * 上一版把招牌画成一条细灯箱、吧台上面留了一大片空木台，屏幕上下各有一条 200px 的死区；
 * 这一版把横梁做成实心灯箱铺满整宽，环心挖出一块「备料岛」，吧台内容整体上提到
 * 环底之下，于是从状态条到屏幕底边没有一处是空的。
 */
export const SCENE = {
    /** 顶部状态条高度（设计 78）。 */
    hudH: 13,
    /** 招牌横梁：HUD 下沿到出餐票上沿，整宽 180。 */
    signY: 13,
    signH: 20,
    /** 灯箱本体（横梁中间那块，店名写在这里）。 */
    lightbox: { x: 30, y: 14, w: 120, h: 18 },
    /** 两端 LED 矩阵牌：左「营业中」、右「OPEN」。 */
    board: { w: 26, h: 18, y: 14, leftX: 2, rightX: 152 },
    /** 吧台正面（前景木台）起始高度：传送带外沿之下。 */
    counterY: 241,
    counterH: 79,
    /** 台唇里的 LED 走马灯凹槽（提示 / 飘字 / 教程都落在这条带子里）。 */
    ticker: { y: 302, h: 12 },
    /** 环心操作岛（传送带内圈里的地台）。 */
    island: { x: 28, y: 98, w: 124, h: 124 },
    /** 岛上的备料台：只占两台机器中间那段，不压到角上的机器。 */
    prep: { x: 60, y: 104, w: 60, h: 22 },
    /** 舞台：跑堂站位的圆形地台，圆心对齐跑堂脚底（art 164 = 世界 y −24）。 */
    stage: { cx: 90, cy: 166, rx: 30, ry: 9 },
} as const;

/** 后墙：三档渐变 + 墙板缝（大部分会被出餐票与传送带盖住，只留边上一圈）。 */
function drawWall(c: PixelCanvas): void {
    c.gradientRect(0, 0, ART_W, SCENE.counterY, INK, mix(NIGHT, INK, 0.25), 5);
    for (let y = 24; y < SCENE.counterY; y += 16) {
        c.hline(0, ART_W - 1, y, mix(NIGHT, INK, 0.5), 130);
        for (let x = ((y / 16) % 2) * 8; x < ART_W; x += 16) c.vline(x, y, y + 15, mix(NIGHT, INK, 0.55), 90);
    }
    // 两侧竖向霓虹灯管：只在屏幕左/右的窄条里露一点
    for (const x of [3, ART_W - 4]) {
        c.vline(x, 36, 200, tier(PINK_DIM, 'ambient'), 110);
        c.vline(x, 60, 170, tier(PINK, 'ambient'), 45);
    }
}

/**
 * 招牌横梁：一整条实心灯箱，横贯屏幕。
 *
 * 之前这块是一条 104px 宽的细灯箱 + 一片什么都没有的暗底，红色空框就是这么来的。
 * 现在三块面板并排站满整宽：左「营业中」灯牌 → 中店名灯箱（霓虹灯管勾边）→ 右「OPEN」灯牌，
 * 横梁下沿再挂一道灯带。玩家一眼能看出「这是店招」，而不是「这里忘了画东西」。
 */
function drawMarquee(c: PixelCanvas): void {
    const y = SCENE.signY;
    const h = SCENE.signH;
    const box = SCENE.lightbox;
    const board = SCENE.board;

    // 底板：比 HUD 亮一档，中间略亮（灯光从横梁自己身上洒下来）
    c.gradientRect(0, y, ART_W, h, mix(SURFACE.structure, INK, 0.02), mix(SURFACE.structure, INK, 0.34), 5);
    c.hline(0, ART_W - 1, y, mix(EDGE.normal, INK, 0.15), 235);
    c.hline(0, ART_W - 1, y + h - 1, mix(EDGE.quiet, INK, 0.25), 235);
    c.hline(0, ART_W - 1, y + h, INK, 200);

    // 中间灯箱：玻璃底 + 一层柔光 + 霓虹灯管勾边
    c.rect(box.x, box.y, box.w, box.h, mix(INK, PINK_DIM, 0.12));
    c.gradientRect(box.x + 1, box.y + 1, box.w - 2, box.h - 2, mix(INK, PINK_DIM, 0.24), mix(INK, PINK_DIM, 0.06), 4);
    // 店名背后的柔光：椭圆而不是点阵，像素风里点阵在 1px 尺度会变成噪点
    c.ellipse(box.x + box.w / 2, box.y + box.h / 2 + 1, box.w / 2 - 6, box.h / 2 - 2, mix(PINK, BONE, 0.45), 34);
    c.ellipse(box.x + box.w / 2, box.y + box.h / 2 + 1, box.w / 3, box.h / 3, mix(PINK, BONE, 0.5), 30);
    c.frame(box.x - 1, box.y - 1, box.w + 2, box.h + 2, PINK, 30);
    c.frame(box.x, box.y, box.w, box.h, mix(PINK, INK, 0.45));
    c.frame(box.x + 1, box.y + 1, box.w - 2, box.h - 2, PINK, 150);
    // 灯箱两端挡板：两根比横梁亮一档的钢柱
    for (const px of [box.x - 2, box.x + box.w]) {
        c.rect(px, y + 1, 2, h - 2, mix(EDGE.normal, INK, 0.15));
        c.vline(px, y + 1, y + h - 2, mix(EDGE.bright, INK, 0.1), 220);
        c.vline(px + 1, y + 1, y + h - 2, INK, 130);
    }

    // 两端灯牌：暗玻璃 + 一圈细管，牌面留给「营业中 / OPEN」文字
    for (const [bx, accent] of [
        [board.leftX, AMBER_DIM],
        [board.rightX, PINK_DIM],
    ] as const) {
        c.rect(bx, board.y, board.w, board.h, mix(INK, DEEP, 0.4));
        c.gradientRect(bx + 1, board.y + 1, board.w - 2, board.h - 2, mix(INK, accent, 0.16), mix(INK, DEEP, 0.5), 3);
        c.frame(bx, board.y, board.w, board.h, mix(accent, INK, 0.4));
        c.frame(bx + 1, board.y + 1, board.w - 2, board.h - 2, accent, 110);
        // 牌角四颗固定螺丝
        for (const [sx, sy] of [
            [bx + 2, board.y + 2],
            [bx + board.w - 3, board.y + 2],
            [bx + 2, board.y + board.h - 3],
            [bx + board.w - 3, board.y + board.h - 3],
        ] as const) {
            c.plot(sx, sy, mix(EDGE.bright, INK, 0.25), 200);
        }
    }

    // 下沿灯带：横梁自己发一条光，把「招牌」和下面的出餐票分开
    c.hline(0, ART_W - 1, y + h - 1, mix(PINK, INK, 0.55), 150);
    c.hline(0, ART_W - 1, y + h, PINK, 60);
}


/**
 * 环心操作岛：传送带围起来的那块地。
 *
 * 跑堂就站在这儿，所以它不是「洞」，而是「吧台后场」：
 * 上方一条备料台、中间一条防滑通道、下方一块圆形舞台（圆心对齐跑堂脚底），
 * 舞台两侧各摆一件后场家什（左碗碟架、右冰桶杯子塔），四角再交给机器。
 * 地砖用冷灰、舞台用暖木 —— 冷暖一比，环心就有了「地」，不再是一块黑。
 */
function drawIsland(c: PixelCanvas): void {
    const { x, y, w, h } = SCENE.island;
    const st = SCENE.stage;
    const p = SCENE.prep;
    const floor = mix(INK, STEEL_DARK, 0.34);

    // 地面：冷灰地砖
    c.rect(x, y, w, h, floor);
    for (let ty = y + 2; ty < y + h - 1; ty += 12) {
        for (let tx = x + ((ty / 12) % 2 === 0 ? 0 : 6); tx < x + w - 1; tx += 12) {
            c.frame(tx, ty, 11, 11, mix(INK, LINE_HI, 0.1), 120);
        }
    }
    // 四边的坎：一圈浅压边，把岛和履带分开
    c.frame(x, y, w, h, mix(INK, EDGE.quiet, 0.3), 215);
    c.frame(x + 1, y + 1, w - 2, h - 2, mix(floor, STEEL_DARK, 0.28), 150);

    // 舞台光池：先铺暖光再画台子，光从台上洒出来
    c.ellipse(st.cx, st.cy + 1, st.rx + 8, st.ry + 4, mix(INK, AMBER_DIM, 0.2), 105);
    c.ellipse(st.cx, st.cy + 1, st.rx + 4, st.ry + 2, mix(INK, AMBER_DIM, 0.26), 110);

    // 备料台：台面（亮）+ 立面（暗）+ 柜门缝 + 台面上一排瓶子杯子
    c.rect(p.x, p.y, p.w, p.h, mix(WOOD_DARK, INK, 0.18));
    c.rect(p.x, p.y, p.w, 9, mix(tier(WOOD, 'structure'), INK, 0.2));
    c.hline(p.x, p.x + p.w - 1, p.y, mix(tier(WOOD_HI, 'ambient'), INK, 0.18));
    c.hline(p.x, p.x + p.w - 1, p.y + 8, mix(WOOD_DARK, INK, 0.55));
    c.hline(p.x, p.x + p.w - 1, p.y + p.h - 2, INK, 160);
    for (let gx = p.x + 15; gx < p.x + p.w - 5; gx += 15) c.vline(gx, p.y + 10, p.y + p.h - 3, mix(INK, WOOD_DARK, 0.55), 170);
    // 台面上的瓶瓶罐罐（立在台面 9px 里，不会越到履带上）
    for (let i = 0; i < 7; i++) {
        const bx = p.x + 3 + i * 8;
        const tint = [AMBER_DIM, CYAN_DIM, PINK_DIM, LIME_DIM, CYAN_DIM, AMBER_DIM, PINK_DIM][i % 7];
        const bh = 5 + Math.floor(hash(i * 3.7) * 3);
        c.rect(bx, p.y + 1, 4, bh, mix(tier(tint, 'ambient'), INK, 0.26));
        c.rect(bx, p.y + 1, 4, 1, mix(tier(tint, 'ambient'), INK, 0.02), 220);
        c.plot(bx, p.y + 1, mix(BONE, INK, 0.4), 170);
    }

    // 跑堂通道：备料台到舞台之间的防滑垫
    const matTop = p.y + p.h;
    const matBottom = st.cy - st.ry - 2;
    c.rect(82, matTop, 16, matBottom - matTop, mix(INK, WOOD_DARK, 0.52), 235);
    for (let my = matTop + 1; my < matBottom; my += 3) c.hline(83, 96, my, mix(INK, AMBER_DIM, 0.5), 95);
    c.vline(82, matTop, matBottom - 1, mix(INK, AMBER_DIM, 0.5), 170);
    c.vline(97, matTop, matBottom - 1, mix(INK, AMBER_DIM, 0.5), 170);

    // 左侧：碗碟架（三层）
    const rackX = 31;
    const rackW = 22;
    c.rect(rackX, 134, rackW, 44, mix(INK, DEEP, 0.3), 205);
    c.vline(rackX, 134, 177, mix(EDGE.quiet, INK, 0.35));
    c.vline(rackX + rackW - 1, 134, 177, mix(EDGE.quiet, INK, 0.35));
    for (const sy of [141, 153, 165]) {
        for (let i = 0; i < 4; i++) {
            c.rect(rackX + 2 + i * 5, sy - 3, 4, 3, mix(GREY, INK, 0.4), 225);
            c.plot(rackX + 2 + i * 5, sy - 3, mix(BONE, INK, 0.1), 210);
        }
        c.hline(rackX, rackX + rackW - 1, sy, mix(EDGE.quiet, INK, 0.22), 215);
    }

    // 右侧：冰桶 + 一摞杯子
    c.rect(128, 144, 17, 2, mix(EDGE.bright, INK, 0.3));
    c.rect(129, 146, 15, 22, mix(STEEL_DARK, INK, 0.18));
    for (const by of [151, 161]) c.hline(129, 143, by, mix(INK, STEEL_DARK, 0.42), 190);
    for (let i = 0; i < 4; i++) c.plot(132 + i * 3, 145, mix(BONE, CYAN_DIM, 0.35), 220);
    for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 3; i++) {
            c.rect(131 + i * 4, 170 + row * 3, 3, 3, mix(GREY, INK, 0.5), 215);
            c.plot(131 + i * 4, 170 + row * 3, mix(BONE, INK, 0.25), 200);
        }
    }

    // 舞台：地台坎 + 台面 + 内圈 + 中心光池 + 前沿高光 + 一圈点灯
    c.ellipse(st.cx, st.cy + 1, st.rx + 2, st.ry + 2, mix(INK, AMBER_DIM, 0.3), 215);
    c.ellipse(st.cx, st.cy, st.rx, st.ry, mix(INK, WOOD_DARK, 0.62));
    c.ellipse(st.cx, st.cy, st.rx - 2, st.ry - 1, mix(INK, WOOD, 0.34), 230);
    c.ellipse(st.cx, st.cy - 2, st.rx - 9, st.ry - 4, mix(AMBER_DIM, INK, 0.55), 105);
    for (let i = 0; i <= 36; i++) {
        const a = Math.PI * (0.12 + (i / 36) * 0.76);
        c.plot(
            Math.round(st.cx + Math.cos(a) * st.rx),
            Math.round(st.cy + Math.sin(a) * st.ry),
            mix(tier(WOOD_HI, 'surface'), AMBER_DIM, 0.35),
            200,
        );
    }
    for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        c.plot(
            Math.round(st.cx + Math.cos(a) * (st.rx - 0.5)),
            Math.round(st.cy + Math.sin(a) * (st.ry - 0.5)),
            mix(AMBER_DIM, BONE, 0.32),
            175,
        );
    }

    // 舞台左右各一只木箱，把岛的下沿填掉（机器只占四角，这一带原本是空的）
    for (const bx of [60, 106]) {
        c.rect(bx, 178, 13, 13, mix(WOOD_DARK, INK, 0.12));
        c.hline(bx, bx + 12, 178, mix(tier(WOOD_HI, 'ambient'), INK, 0.3));
        c.hline(bx, bx + 12, 183, mix(WOOD_DARK, INK, 0.45));
        c.vline(bx + 6, 179, 190, mix(INK, WOOD_DARK, 0.3));
        c.rect(bx, 191, 13, 1, INK, 170);
    }
}

/** 吧台外侧的地面：环外只剩一圈，够给吧台一个落点。 */
function drawFloor(c: PixelCanvas): void {
    const top = SCENE.counterY - 12;
    c.gradientRect(0, top, ART_W, SCENE.counterH + 12, mix(INK, DEEP, 0.3), INK, 3);
    for (let y = top + 4; y < SCENE.counterY; y += 12) {
        for (let x = (y % 24 === 0 ? 0 : 12); x < ART_W; x += 24) {
            c.frame(x, y, 22, 10, mix(INK, LINE, 0.2), 110);
        }
    }
    // 霓虹倒影：只当色偏
    c.ditherRect(0, top, ART_W, 6, mix(INK, DEEP, 0.5), tier(PINK_DIM, 'ambient'), 0.08);
    c.ditherRect(0, top + 6, ART_W, 6, mix(INK, DEEP, 0.5), tier(CYAN_DIM, 'ambient'), 0.06);
}

/**
 * 前景木吧台：L0 环境层，只做「厚度」和木纹，霓虹灯带压成一道暗线。
 *
 * 吧台现在一直画到屏幕最底：台面 → 立面（竖板 + 铆钉）→ 台唇 → LED 走马灯凹槽 → 裙板。
 * 上一版到这里就收工，最底下留了一条 20px 的纯黑空带（下面那个红框）。
 */
function drawCounter(c: PixelCanvas): void {
    const y = SCENE.counterY;
    const face = tier(WOOD, 'ambient');
    const faceHi = tier(WOOD_HI, 'ambient');
    const ticker = SCENE.ticker;
    const lip = ticker.y - 4;

    // 台面：一条略亮的沿
    c.rect(0, y, ART_W, 4, mix(tier(WOOD_HI, 'structure'), INK, 0.28));
    c.hline(0, ART_W - 1, y, mix(faceHi, INK, 0.12));
    c.hline(0, ART_W - 1, y + 3, mix(face, INK, 0.28));
    // 木纹
    for (let i = 0; i < 34; i++) {
        const gx = Math.floor(hash(i * 4.3) * ART_W);
        c.hline(gx, Math.min(ART_W - 1, gx + 6 + Math.floor(hash(i) * 8)), y + 1 + (i % 2), mix(face, INK, 0.24), 120);
    }
    // 立面：上亮下暗
    c.gradientRect(0, y + 4, ART_W, lip - y - 4, mix(face, INK, 0.16), mix(face, INK, 0.6), 4);
    for (let x = 0; x < ART_W; x += 30) {
        c.vline(x, y + 4, lip - 1, mix(face, INK, 0.45), 150);
        c.vline(x + 1, y + 4, lip - 1, mix(face, INK, 0.05), 90);
    }
    // 霓虹灯带：一道 1px 的暗线
    c.hline(0, ART_W - 1, y + 6, tier(ROLE.decor, 'ambient'), 105);
    c.hline(0, ART_W - 1, y + 7, mix(tier(ROLE.decor, 'ambient'), INK, 0.5), 80);
    // 铆钉
    for (let x = 4; x < ART_W; x += 12) {
        c.plot(x, y + 1, mix(faceHi, INK, 0.05), 170);
        c.plot(x + 1, y + 1, mix(face, INK, 0.55), 170);
    }
    // 台唇上沿：一道亮线，把立面收住
    c.hline(0, ART_W - 1, lip, mix(faceHi, INK, 0.18), 210);
    c.hline(0, ART_W - 1, lip + 1, mix(face, INK, 0.55), 220);

    // LED 走马灯凹槽：提示 / 飘字 / 教程都写在这条带子里，所以给它一个「屏」的样子
    c.rect(0, ticker.y, ART_W, ticker.h, mix(INK, DEEP, 0.45));
    c.gradientRect(0, ticker.y, ART_W, ticker.h, INK, mix(INK, DEEP, 0.6), 3);
    c.hline(0, ART_W - 1, ticker.y, mix(face, INK, 0.45), 235);
    c.hline(0, ART_W - 1, ticker.y + ticker.h - 1, INK, 235);
    for (let x = 2; x < ART_W; x += 6) c.plot(x, ticker.y + 1, mix(EDGE.quiet, INK, 0.35), 90);

    // 裙板：凹槽之下压到屏幕底，不再是一块纯黑
    c.gradientRect(0, ticker.y + ticker.h, ART_W, ART_H - ticker.y - ticker.h, mix(face, INK, 0.7), INK, 3);
    c.hline(0, ART_W - 1, ticker.y + ticker.h, mix(tier(ROLE.decor, 'ambient'), INK, 0.35), 140);
    for (let x = 8; x < ART_W; x += 16) c.plot(x, ART_H - 3, mix(face, INK, 0.45), 120);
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
    drawIsland(c);
    drawMarquee(c);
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
