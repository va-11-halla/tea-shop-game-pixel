/**
 * 角色素材：环心的 Q 版跑堂 + 出餐票上的顾客半身像。
 *
 * 和其它素材一样是**纯代码点阵**（不依赖引擎，可在 node 里出图）。
 *
 * 两套角色的画法特意不同：
 *
 * - **Q 版跑堂**（24×30）：三头身、大头小身。头 14 宽、身 8 宽，脸留 6 行给
 *   「刘海 2 行 + 眼睛 2 行 + 嘴 + 下巴」，眼睛是 2×2 的深色块加一颗高光 ——
 *   小尺寸下这比任何细节都更能读出「这是个活人」。手臂在最后按姿态单独画，
 *   所以「一只手前伸」不会镜像成两只手一起伸。
 * - **半身像**（26×30）：参考《赛博朋克酒保行动》的立绘语言 —— 大块头发剪影、
 *   只给受光侧一道霓虹边缘光、眼睛留高光、义体配件（护目镜 / 耳机 / 面罩）。
 *   配色压在低饱和区，霓虹只出现在边缘和配件上，放进深色票面里也不会糊。
 */
import { PixelCanvas } from './raster';
import { BONE, CYAN, INK, LIME, PINK, VIOLET, WHITE, mix, shade, type RGB } from './palette';

/**
 * Q 版角色的画布尺寸（美术像素）。
 *
 * 高度就卡在角色实际占据的 24 行上：多留空行会让「脚底」和画布下沿错开，
 * 跑堂站舞台时会凭空浮起几个像素（上一版 30 行中有 6 行是空的）。
 */
export const CHIBI_SIZE = { w: 24, h: 24 } as const;
/** 半身像的画布尺寸（美术像素）。 */
export const BUST_SIZE = { w: 26, h: 30 } as const;
/** 走路循环帧数（WorldView 用它推帧号）。 */
export const CHIBI_WALK_FRAMES = 4;

/** 角色的配色槽：换一套就是换一个人，画法完全复用。 */
export interface Outfit {
    skin: RGB;
    skinLo: RGB;
    hair: RGB;
    hairHi: RGB;
    /** 外套 / 制服主色。 */
    coat: RGB;
    coatHi: RGB;
    /** 围裙 / 内衬。 */
    cloth: RGB;
    clothLo: RGB;
    accent: RGB;
    shoes: RGB;
}

/** 环心跑堂：深夜甜品吧的店员，深青制服 + 瓷白围裙 + 一点青色目镜。 */
export const PORTER_OUTFIT: Outfit = {
    skin: [243, 203, 176],
    skinLo: [203, 156, 130],
    hair: [46, 38, 60],
    hairHi: [104, 84, 130],
    coat: [40, 66, 84],
    coatHi: [58, 96, 116],
    cloth: [230, 236, 244],
    clothLo: [172, 182, 204],
    accent: CYAN,
    shoes: [28, 28, 42],
};

/** 「一批角色」里另外两套配色，留给以后换班 / 多店员。 */
export const OUTFITS: readonly Outfit[] = [
    PORTER_OUTFIT,
    {
        skin: [250, 214, 186],
        skinLo: [212, 168, 142],
        hair: [196, 96, 120],
        hairHi: [240, 148, 168],
        coat: [66, 44, 78],
        coatHi: [96, 66, 108],
        cloth: [236, 226, 232],
        clothLo: [184, 168, 184],
        accent: PINK,
        shoes: [36, 26, 40],
    },
    {
        skin: [238, 196, 168],
        skinLo: [198, 148, 122],
        hair: [210, 190, 120],
        hairHi: [250, 232, 170],
        coat: [48, 58, 62],
        coatHi: [68, 84, 88],
        cloth: [222, 230, 220],
        clothLo: [164, 174, 168],
        accent: LIME,
        shoes: [30, 34, 38],
    },
];

export type ChibiPose = 'idle' | 'walk' | 'reach' | 'carry' | 'toss';
export type BustMood = 'normal' | 'happy' | 'angry';
export type BustTrait = 'visor' | 'headphones' | 'ponytail' | 'cap' | 'goggle' | 'bun' | 'hood' | 'mohawk';

/** 半身像的人物设定：配色 + 一个标志性配件 + 一个发型。 */
export interface CastMember {
    id: string;
    /** 卡片上的一句话人设（调试 / 以后做顾客名用）。 */
    tag: string;
    hair: RGB;
    hairHi: RGB;
    skin: RGB;
    skinLo: RGB;
    cloth: RGB;
    clothHi: RGB;
    accent: RGB;
    trait: BustTrait;
}

/**
 * 顾客阵容：八个固定角色，出餐票按订单 id 稳定分配（同一张单永远同一个人）。
 * 配色都压在低饱和区，霓虹只在配件和边缘光上出现。
 */
export const CAST: readonly CastMember[] = [
    { id: 'nova', tag: '夜班护士', hair: [126, 98, 168], hairHi: [176, 146, 208], skin: [246, 208, 182], skinLo: [206, 162, 136], cloth: [40, 46, 74], clothHi: [62, 72, 106], accent: CYAN, trait: 'visor' },
    { id: 'byte', tag: '通宵程序员', hair: [44, 40, 56], hairHi: [92, 84, 116], skin: [232, 190, 164], skinLo: [192, 148, 124], cloth: [30, 52, 58], clothHi: [46, 76, 84], accent: LIME, trait: 'headphones' },
    { id: 'mika', tag: '街舞少女', hair: [222, 176, 96], hairHi: [252, 220, 152], skin: [248, 202, 174], skinLo: [208, 152, 124], cloth: [72, 40, 62], clothHi: [102, 58, 86], accent: PINK, trait: 'ponytail' },
    { id: 'pan', tag: '二十年老主顾', hair: [196, 198, 206], hairHi: [232, 236, 242], skin: [222, 178, 152], skinLo: [180, 134, 112], cloth: [58, 48, 42], clothHi: [84, 70, 60], accent: [255, 209, 102], trait: 'cap' },
    { id: 'ren', tag: '义体维修工', hair: [58, 74, 80], hairHi: [96, 122, 128], skin: [224, 182, 158], skinLo: [182, 138, 116], cloth: [40, 60, 54], clothHi: [58, 86, 78], accent: CYAN, trait: 'goggle' },
    { id: 'qiu', tag: '赶末班的学生', hair: [52, 44, 66], hairHi: [104, 92, 128], skin: [246, 206, 180], skinLo: [204, 158, 132], cloth: [44, 52, 82], clothHi: [66, 78, 116], accent: LIME, trait: 'bun' },
    { id: 'dj', tag: '电台主播', hair: [96, 50, 74], hairHi: [148, 82, 112], skin: [240, 196, 172], skinLo: [198, 146, 124], cloth: [36, 36, 58], clothHi: [58, 58, 86], accent: PINK, trait: 'mohawk' },
    { id: 'mrx', tag: '不说话的人', hair: [34, 34, 44], hairHi: [76, 76, 96], skin: [216, 178, 160], skinLo: [172, 132, 116], cloth: [26, 28, 44], clothHi: [44, 48, 70], accent: VIOLET, trait: 'hood' },
];

/** 水平翻转（朝向）。 */
function flipX(c: PixelCanvas): PixelCanvas {
    const out = new PixelCanvas(c.w, c.h);
    for (let y = 0; y < c.h; y++) {
        for (let x = 0; x < c.w; x++) {
            const src = (y * c.w + x) * 4;
            const dst = (y * c.w + (c.w - 1 - x)) * 4;
            out.data[dst] = c.data[src];
            out.data[dst + 1] = c.data[src + 1];
            out.data[dst + 2] = c.data[src + 2];
            out.data[dst + 3] = c.data[src + 3];
        }
    }
    return out;
}

// ---------------------------------------------------------------- Q 版跑堂

/**
 * Q 版店员（基准朝向 = 左）。
 *
 * 地平线是固定的：脚永远落在 y = 28，只有呼吸 / 走路时整体上下浮动 1px。
 * 头（14 宽）比身（8 宽）宽，这是「Q 版」最省像素的表达方式。
 */
function drawChibi(o: Outfit, pose: ChibiPose, frame: number): PixelCanvas {
    const c = new PixelCanvas(CHIBI_SIZE.w, CHIBI_SIZE.h);
    const step = frame % 4;
    const bob = pose === 'walk' ? (step % 2 === 0 ? 0 : 1) : pose === 'idle' ? (frame % 2 === 0 ? 0 : 1) : 0;

    const top = 1 + bob; // 头发顶
    const faceTop = top + 3;

    // ---- 头发（冠 + 最宽的一档）----
    c.rect(7, top, 10, 1, o.hair);
    c.rect(6, top + 1, 12, 2, o.hair);
    c.rect(5, top + 2, 14, 2, o.hair);
    // 鬓角：贴着脸垂两格
    c.rect(5, top + 3, 2, 4, o.hair);
    c.rect(17, top + 3, 2, 4, o.hair);
    // 高光
    c.plot(8, top + 1, o.hairHi);
    c.plot(9, top + 1, o.hairHi);

    // ---- 脸 ----
    c.rect(7, faceTop, 10, 6, o.skin);
    c.rect(7, faceTop + 5, 10, 1, o.skinLo); // 下巴阴影
    // 刘海：压住额头两行，留中间一道缝
    c.rect(7, faceTop, 10, 2, o.hair);
    c.plot(11, faceTop + 2, o.hair);
    c.plot(12, faceTop + 2, o.hair);

    // ---- 眼睛：2×2 深色 + 一颗高光 ----
    for (const ex of [9, 13]) {
        c.rect(ex, faceTop + 2, 2, 2, INK);
        c.plot(ex, faceTop + 2, BONE);
    }
    // 嘴
    c.rect(11, faceTop + 5, 2, 1, shade(o.skinLo, -0.35));

    // ---- 脖子 + 身体 ----
    c.rect(11, faceTop + 6, 2, 1, o.skinLo);
    const bodyTop = faceTop + 7;
    c.rect(8, bodyTop, 8, 2, o.coat); // 肩
    c.rect(8, bodyTop, 8, 7, o.coat);
    c.rect(8, bodyTop, 2, 7, o.coatHi); // 受光侧
    c.rect(9, bodyTop + 2, 6, 5, o.cloth); // 围裙
    c.rect(11, bodyTop + 1, 2, 1, o.cloth); // 背带
    c.rect(9, bodyTop + 6, 6, 1, o.clothLo); // 围裙下摆

    // ---- 腿 ----
    const legTop = bodyTop + 7;
    const legShift = pose === 'walk' ? [0, 1, 0, -1][step] : 0;
    c.rect(9, legTop, 2, 3, o.coat);
    c.rect(13, legTop, 2, 3, o.coat);
    c.rect(8, legTop + 3, 4, 2, o.shoes);
    c.rect(12 + (legShift === 0 ? 0 : 1), legTop + 3, 4, 2, o.shoes);
    if (pose === 'walk' && legShift !== 0) c.rect(9 + (legShift > 0 ? 1 : 0), legTop + 2, 2, 1, o.coat);

    // ---- 手臂：按姿态分开画，所以一只前伸不会镜像成两只 ----
    const armTop = bodyTop + 1;
    const arm = (x: number, y: number, len: number): void => c.rect(x, y, 2, len, o.coat);
    const hand = (x: number, y: number): void => c.rect(x, y, 1, 2, o.skin);

    switch (pose) {
        case 'reach':
            // 左手前伸去拿东西，右手垂着
            c.rect(2, armTop + 1, 6, 2, o.coat);
            hand(1, armTop + 1);
            arm(16, armTop, 4);
            break;
        case 'carry':
            // 双手抬起（掌心朝上），交给上层把东西画在手上
            c.rect(6, armTop - 2, 2, 3, o.coat);
            c.rect(16, armTop - 2, 2, 3, o.coat);
            c.rect(5, armTop - 2, 1, 1, o.skin);
            c.rect(18, armTop - 2, 1, 1, o.skin);
            break;
        case 'toss':
            // 左手往外甩，右臂回收
            c.rect(2, armTop - 1, 6, 2, o.coat);
            hand(1, armTop - 1);
            arm(16, armTop + 1, 3);
            break;
        case 'walk': {
            const swing = step < 2 ? 0 : 2;
            c.rect(6, armTop + swing, 2, 4, o.coat);
            c.rect(16, armTop + (swing === 0 ? 2 : 0), 2, 4, o.coat);
            break;
        }
        default:
            arm(6, armTop, 5);
            arm(16, armTop, 5);
            hand(6, armTop + 5);
            hand(17, armTop + 5);
            break;
    }

    // ---- 配件：只在发侧点一颗发夹，别在脸上横一道线（会被读成墨镜）----
    c.plot(6, top + 4, o.accent);
    c.plot(6, top + 5, mix(o.accent, WHITE, 0.35));
    c.plot(17, top + 4, mix(o.accent, INK, 0.35));

    c.outline(INK, 255, false);
    return c;
}

/** Q 版角色贴图：pose × frame × 朝向。 */
export function chibiRaster(outfit: Outfit, pose: ChibiPose, frame = 0, facing: 1 | -1 = -1): PixelCanvas {
    const c = drawChibi(outfit, pose, frame);
    return facing === 1 ? flipX(c) : c;
}

// ---------------------------------------------------------------- 半身像

/** 头发：冠 + 侧发 + 颈后，`trait` 决定马尾 / 丸子 / 兜帽 / 鸭舌帽 / 竖发。 */
function drawBustHair(c: PixelCanvas, m: CastMember): void {
    const hair = m.hair;

    if (m.trait === 'hood') {
        // 兜帽：连头发一起包住，只留脸
        c.rect(5, 1, 16, 4, m.cloth);
        c.rect(4, 4, 18, 3, m.cloth);
        c.rect(4, 5, 2, 10, m.cloth);
        c.rect(20, 5, 2, 10, m.cloth);
        c.rect(6, 2, 14, 1, mix(m.cloth, WHITE, 0.16));
        c.rect(6, 5, 14, 2, mix(m.cloth, INK, 0.42));
        c.rect(7, 16, 12, 2, m.cloth);
        return;
    }

    c.rect(7, 1, 12, 1, hair);
    c.rect(6, 2, 14, 2, hair);
    c.rect(5, 4, 16, 2, hair);
    // 侧发
    c.rect(4, 5, 2, 7, hair);
    c.rect(20, 5, 2, 7, hair);
    c.rect(5, 11, 2, 3, hair);
    c.rect(19, 11, 2, 3, hair);
    // 高光
    c.rect(8, 2, 2, 1, m.hairHi);
    c.plot(7, 3, m.hairHi);

    switch (m.trait) {
        case 'ponytail':
            c.rect(3, 5, 2, 3, hair);
            c.rect(2, 7, 2, 6, hair);
            c.rect(2, 12, 3, 3, shade(hair, -0.12));
            c.plot(2, 8, m.hairHi);
            break;
        case 'bun':
            c.disc(8, 2, 2, hair);
            c.plot(8, 1, m.hairHi);
            break;
        case 'mohawk':
            c.rect(7, 0, 12, 2, hair);
            c.rect(10, 0, 6, 1, hair);
            c.plot(12, 0, m.accent);
            break;
        case 'cap':
            c.rect(6, 0, 14, 2, m.clothHi);
            c.rect(5, 2, 16, 1, m.clothHi);
            c.rect(3, 2, 3, 1, shade(m.clothHi, -0.35));
            c.hline(6, 19, 3, mix(m.clothHi, INK, 0.45));
            break;
        default:
            break;
    }
}

/** 眼睛：3×2 眼白 + 2×2 虹膜 + 一颗高光；情绪只看开合与眉。 */
function drawBustEyes(c: PixelCanvas, m: CastMember, mood: BustMood): void {
    const y = 9;
    const iris = mix(m.accent, INK, 0.4);
    if (mood === 'happy') {
        for (const ex of [7, 15]) {
            c.plot(ex, y + 1, INK);
            c.hline(ex + 1, ex + 2, y, INK);
            c.plot(ex + 3, y + 1, INK);
        }
        return;
    }
    for (const ex of [7, 15]) {
        c.rect(ex, y, 3, 2, BONE);
        c.rect(ex + 1, y, 2, 2, iris);
        c.plot(ex, y, WHITE);
    }
    if (mood === 'angry') {
        // 眉压下来 + 眼白收窄
        c.hline(6, 10, y - 1, INK);
        c.hline(14, 18, y - 1, INK);
        c.plot(6, y - 1, INK);
        c.rect(7, y + 1, 3, 1, BONE);
        c.rect(15, y + 1, 3, 1, BONE);
    }
}

/** 配件：护目镜 / 耳机 / 义眼 / 眼镜 / 面罩 / 胡子。 */
function drawBustGear(c: PixelCanvas, m: CastMember, mood: BustMood): void {
    const accent = m.accent;
    switch (m.trait) {
        case 'visor':
            // 眉上一道发光的护目镜，一直连到右耳；眼睛（9 行）留出来
            c.hline(5, 20, 6, mix(accent, INK, 0.25));
            c.hline(6, 19, 7, mix(accent, INK, 0.55));
            c.rect(20, 6, 1, 2, accent);
            c.plot(7, 6, mix(accent, WHITE, 0.6));
            break;
        case 'headphones':
            c.rect(3, 7, 2, 6, m.clothHi);
            c.rect(21, 7, 2, 6, m.clothHi);
            c.rect(2, 8, 2, 3, mix(accent, INK, 0.4));
            c.plot(2, 9, accent);
            break;
        case 'goggle':
            // 义眼：右眼一圈亮环
            c.frame(14, 8, 5, 4, accent);
            c.rect(15, 9, 3, 2, mix(accent, INK, 0.35));
            c.plot(15, 9, mix(accent, WHITE, 0.5));
            break;
        case 'bun':
            c.hline(6, 19, 8, mix(accent, [150, 160, 180] as RGB, 0.4), 200);
            c.frame(6, 8, 5, 5, mix(accent, [150, 160, 180] as RGB, 0.3));
            c.frame(15, 8, 5, 5, mix(accent, [150, 160, 180] as RGB, 0.3));
            break;
        case 'hood':
            c.rect(7, 12, 12, 2, mix(m.cloth, INK, 0.3));
            c.plot(9, 13, accent);
            break;
        case 'cap':
            // 胡子 + 一点烟头红光
            c.rect(7, 12, 12, 1, mix(m.hairHi, INK, 0.45));
            c.rect(9, 13, 8, 1, mix(m.hairHi, INK, 0.45));
            c.plot(21, 15, [255, 120, 90], mood === 'angry' ? 240 : 150);
            break;
        case 'ponytail':
            c.plot(19, 11, accent);
            break;
        case 'mohawk':
            c.vline(19, 12, 17, mix(accent, INK, 0.35));
            break;
    }
}

/**
 * 顾客半身像（构图裁到肩）。
 *
 * 顺序：肩 → 脸 → 头发 → 五官 → 配件 → 右缘霓虹边缘光 → 墨线。
 * 边缘光是这套立绘的关键：深色票面上，人物靠这一道侧光从背景里浮出来。
 */
export function bustRaster(member: CastMember, mood: BustMood = 'normal'): PixelCanvas {
    const c = new PixelCanvas(BUST_SIZE.w, BUST_SIZE.h);

    // ---- 肩 / 衣服（下半身被裁掉）----
    c.rect(2, 19, 22, 11, member.cloth);
    c.rect(2, 19, 22, 2, member.clothHi);
    c.rect(4, 21, 4, 8, mix(member.cloth, WHITE, 0.08)); // 受光侧
    // 领口
    c.rect(10, 19, 6, 3, shade(member.cloth, -0.32));
    c.rect(11, 19, 4, 1, mix(member.skinLo, INK, 0.25));
    // 脖子
    c.rect(10, 16, 6, 3, member.skinLo);

    // ---- 脸 ----
    c.rect(6, 4, 14, 12, member.skin);
    c.rect(6, 14, 14, 2, member.skinLo); // 下颌阴影
    c.rect(7, 15, 12, 1, shade(member.skinLo, -0.18));
    c.plot(5, 10, member.skinLo); // 耳
    c.plot(20, 10, member.skinLo);

    // ---- 头发（压住额头与脸的两侧）----
    drawBustHair(c, member);

    // ---- 五官 ----
    drawBustEyes(c, member, mood);
    c.plot(12, 11, shade(member.skinLo, -0.1)); // 鼻
    c.plot(13, 11, shade(member.skinLo, -0.1));
    if (mood === 'happy') {
        c.hline(10, 13, 13, shade(member.skinLo, -0.4));
        c.plot(9, 12, shade(member.skinLo, -0.4));
        c.plot(14, 12, shade(member.skinLo, -0.4));
    } else if (mood === 'angry') {
        c.hline(10, 13, 13, shade(member.skinLo, -0.55));
        c.plot(9, 12, shade(member.skinLo, -0.55));
    } else {
        c.hline(11, 12, 13, mix(member.skinLo, INK, 0.35));
    }

    drawBustGear(c, member, mood);

    // ---- 右缘霓虹边缘光 ----
    for (let y = 1; y < 28; y++) {
        for (let x = c.w - 1; x >= 0; x--) {
            if (c.data[(y * c.w + x) * 4 + 3] > 0) {
                c.plot(x, y, mix(member.accent, WHITE, 0.2), 145);
                break;
            }
        }
    }
    // 腮红
    const blush = mix(PINK, member.skin, 0.55);
    c.plot(6, 12, blush, mood === 'angry' ? 205 : 120);
    c.plot(19, 12, blush, mood === 'angry' ? 205 : 120);

    c.outline(INK, 255, false);
    return c;
}

/** 按订单 id 稳定挑一个顾客（同一张单永远是同一个人）。 */
export function castIndexOf(orderId: number): number {
    const n = CAST.length;
    return ((orderId % n) + n) % n;
}
