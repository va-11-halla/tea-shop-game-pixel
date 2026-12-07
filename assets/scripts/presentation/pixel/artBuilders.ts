import { PixelCanvas } from './raster';
import {
    AMBER,
    AMBER_DIM,
    BONE,
    CYAN,
    CYAN_DIM,
    GLASS_DIM,
    GREY,
    INK,
    LIME,
    LIME_DIM,
    PINK,
    PINK_DIM,
    PORCELAIN,
    PORCELAIN_SHADE,
    RED,
    STATION_NEON,
    STEEL,
    STEEL_DARK,
    STEEL_HI,
    VIOLET,
    VIOLET_DIM,
    WHITE,
    WOOD,
    WOOD_DARK,
    WOOD_HI,
    mix,
    shade,
    type NeonName,
    type RGB,
} from './palette';

export type { NeonName };

/** 素材尺寸（美术像素）。表现层按这些常量摆位，改图不会错位。 */
export const SPRITE_SIZE = {
    ingredient: { w: 14, h: 16 },
    dish: { w: 16, h: 16 },
    container: { w: 16, h: 16 },
    station: { w: 32, h: 26 },
    icon: { w: 9, h: 9 },
    barista: { w: 16, h: 22 },
    customer: { w: 12, h: 14 },
} as const;

/** 面板高光色（酒保衣服用），单独提出来免得在函数后面才定义。 */
const PANEL_HI_SAFE: RGB = [36, 42, 74];

export type IconName =    | 'coin'
    | 'clock'
    | 'bolt'
    | 'trash'
    | 'pause'
    | 'star'
    | 'check'
    | 'cross'
    | 'skull'
    | 'arrow'
    | 'lock';

// ---------------------------------------------------------------- 小料

interface IngredientArt {
    /** 容器形态：广口罐 / 细颈瓶 / 水果 / 切配产物。 */
    shape: 'jar' | 'bottle' | 'fruit' | 'cube' | 'slice';
    content: RGB;
    garnish: RGB;
    /** 罐身玻璃色调，默认冷青玻璃。 */
    glass?: RGB;
    /** 内容物的纹理：颗粒 / 方块 / 圆子 / 条状。 */
    grain?: 'dots' | 'cubes' | 'balls' | 'strips' | 'smooth';
}

const ING_ART: Readonly<Record<string, IngredientArt>> = {
    ing_red_bean: { shape: 'jar', content: [122, 42, 44], garnish: [188, 78, 66], grain: 'dots' },
    ing_coconut_milk: { shape: 'bottle', content: [236, 232, 216], garnish: [255, 252, 240], grain: 'smooth' },
    ing_soy_milk: { shape: 'bottle', content: [224, 206, 168], garnish: [244, 232, 200], grain: 'smooth' },
    ing_almond_tea: { shape: 'bottle', content: [222, 196, 150], garnish: [246, 226, 186], grain: 'smooth' },
    ing_taro_ball: { shape: 'jar', content: [146, 106, 178], garnish: [190, 152, 214], grain: 'balls' },
    ing_sago: { shape: 'jar', content: [226, 224, 214], garnish: [255, 255, 246], grain: 'dots' },
    ing_grass_jelly: { shape: 'jar', content: [62, 96, 74], garnish: [104, 142, 104], grain: 'cubes' },
    ing_lotus_seed: { shape: 'jar', content: [228, 214, 176], garnish: [248, 240, 206], grain: 'balls' },
    ing_tremella: { shape: 'jar', content: [222, 210, 190], garnish: [250, 244, 226], grain: 'strips' },
    ing_red_date: { shape: 'jar', content: [116, 44, 38], garnish: [160, 68, 54], grain: 'balls' },
    ing_sesame_ball: { shape: 'jar', content: [206, 168, 106], garnish: [244, 214, 148], grain: 'balls' },
    ing_taro_cake: { shape: 'jar', content: [152, 112, 166], garnish: [204, 168, 218], grain: 'cubes' },
    ing_osmanthus_syrup: { shape: 'bottle', content: [236, 176, 62], garnish: [255, 214, 120], grain: 'dots' },
    ing_cream: { shape: 'bottle', content: [244, 238, 226], garnish: [255, 252, 244], grain: 'smooth' },
    ing_ginger_syrup: { shape: 'bottle', content: [214, 150, 62], garnish: [244, 190, 104], grain: 'dots' },
    ing_condensed_milk: { shape: 'bottle', content: [238, 224, 196], garnish: [255, 244, 220], grain: 'smooth' },
    ing_mango: { shape: 'fruit', content: [242, 168, 52], garnish: [140, 168, 66], grain: 'smooth' },
    ing_mango_cube: { shape: 'cube', content: [246, 178, 62], garnish: [255, 208, 110], grain: 'cubes' },
    ing_watermelon: { shape: 'fruit', content: [58, 132, 82], garnish: [212, 72, 82], grain: 'smooth' },
    ing_watermelon_cube: { shape: 'cube', content: [212, 72, 82], garnish: [94, 160, 96], grain: 'cubes' },
    ing_pear: { shape: 'fruit', content: [208, 214, 158], garnish: [140, 152, 84], grain: 'smooth' },
    ing_pear_slice: { shape: 'slice', content: [226, 232, 184], garnish: [248, 244, 214], grain: 'smooth' },
    ing_lychee: { shape: 'fruit', content: [196, 74, 74], garnish: [236, 226, 210], grain: 'smooth' },
};

/** 小料罐：广口玻璃罐 + 金属盖 + 可见内容物 + 标签条。 */
function drawJar(canvas: PixelCanvas, art: IngredientArt): void {
    const body = art.glass ?? GLASS_DIM;
    const lid = STEEL;
    // 罐体
    canvas.rect(2, 4, 10, 11, body, 190);
    canvas.frame(2, 4, 10, 11, shade(body, -0.35), 220);
    // 内容物（从底部往上，留一指空隙）
    const top = art.grain === 'smooth' ? 6 : 7;
    canvas.rect(3, top, 8, 15 - top, art.content, 255);
    // 液面高光
    canvas.hline(3, 10, top, mix(art.content, art.garnish, 0.6));
    // 内容物纹理
    const grain = art.grain ?? 'dots';
    for (let y = top + 2; y < 14; y += 2) {
        for (let x = 3 + ((y >> 1) & 1); x < 11; x += 3) {
            if (grain === 'cubes') canvas.rect(x, y, 2, 2, art.garnish, 230);
            else if (grain === 'balls') canvas.disc(x + 1, y, 1, art.garnish, 230);
            else if (grain === 'strips') canvas.vline(x, y, y + 1, art.garnish, 200);
            else canvas.plot(x, y, art.garnish, 220);
        }
    }
    // 玻璃反光
    canvas.vline(3, 6, 13, mix(body, WHITE, 0.75), 150);
    canvas.plot(4, 5, mix(body, WHITE, 0.9), 200);
    // 金属盖
    canvas.rect(1, 1, 12, 3, lid);
    canvas.hline(1, 12, 1, STEEL_HI);
    canvas.hline(1, 12, 3, STEEL_DARK);
    canvas.vline(1, 1, 3, STEEL_DARK);
    canvas.vline(12, 1, 3, STEEL_DARK);
    // 标签条
    canvas.rect(3, 10, 8, 2, mix(art.content, INK, 0.55), 235);
    canvas.hline(4, 9, 11, mix(art.content, WHITE, 0.5), 200);
    canvas.outline(INK, 255);
}

/** 细颈糖浆瓶：颈 + 肩 + 瓶身，配霓虹描边，吧台货架感更强。 */
function drawBottle(canvas: PixelCanvas, art: IngredientArt): void {
    const body = art.glass ?? GLASS_DIM;
    canvas.rect(4, 1, 6, 3, mix(body, WHITE, 0.25), 220);
    canvas.frame(4, 1, 6, 3, shade(body, -0.3), 210);
    canvas.rect(5, 4, 4, 2, body, 190);
    canvas.rect(2, 6, 10, 9, body, 190);
    canvas.frame(2, 6, 10, 9, shade(body, -0.35), 220);
    canvas.rect(3, 9, 8, 6, art.content);
    canvas.hline(3, 10, 9, mix(art.content, WHITE, 0.35));
    if (art.grain === 'dots') {
        for (let x = 4; x < 10; x += 3) canvas.plot(x, 11 + (x & 1), art.garnish);
    }
    canvas.vline(3, 10, 14, mix(body, WHITE, 0.8), 160);
    canvas.rect(3, 6, 8, 2, mix(art.content, INK, 0.5), 235);
    canvas.outline(INK, 255);
}

/** 完整水果：椭圆果肉 + 一片叶子 / 纹路。 */
function drawFruit(canvas: PixelCanvas, art: IngredientArt): void {
    canvas.disc(7, 9, 5, art.content);
    canvas.disc(6, 8, 4, mix(art.content, WHITE, 0.12));
    canvas.ellipse(6, 7, 2, 1, mix(art.content, WHITE, 0.4), 200);
    canvas.vline(7, 2, 3, WOOD_DARK);
    canvas.rect(8, 2, 3, 1, art.garnish);
    canvas.plot(9, 1, art.garnish);
    canvas.outline(INK, 255);
}

/** 切配料：方块堆 / 切片，摆在竹垫上。 */
function drawCube(canvas: PixelCanvas, art: IngredientArt): void {
    canvas.rect(1, 13, 12, 2, WOOD_DARK, 220);
    const spots: [number, number, number, number][] = [
        [2, 8, 5, 5],
        [8, 9, 5, 4],
        [5, 4, 5, 5],
    ];
    for (const [x, y, w, h] of spots) {
        canvas.rect(x, y, w, h, art.content);
        canvas.hline(x, x + w - 1, y, mix(art.content, WHITE, 0.4));
        canvas.vline(x, y, y + h - 1, mix(art.content, WHITE, 0.3));
        canvas.hline(x, x + w - 1, y + h - 1, mix(art.content, INK, 0.35));
    }
    canvas.outline(INK, 255);
}

function drawSlice(canvas: PixelCanvas, art: IngredientArt): void {
    canvas.rect(1, 13, 12, 2, WOOD_DARK, 220);
    for (const [x, y] of [
        [2, 6],
        [8, 7],
        [5, 2],
    ]) {
        canvas.ellipse(x + 3, y + 3, 3, 3, art.garnish);
        canvas.ellipse(x + 3, y + 2, 2, 2, art.content);
        canvas.plot(x + 3, y + 2, mix(art.content, INK, 0.4));
    }
    canvas.outline(INK, 255);
}

/** 小料素材（台面上那一排罐子）。 */
export function ingredientRaster(id: string): PixelCanvas {
        const art = ING_ART[id] ?? { shape: 'jar', content: GREY, garnish: BONE, grain: 'dots' };
        const canvas = new PixelCanvas(SPRITE_SIZE.ingredient.w, SPRITE_SIZE.ingredient.h);
        if (art.shape === 'jar') drawJar(canvas, art);
        else if (art.shape === 'bottle') drawBottle(canvas, art);
        else if (art.shape === 'fruit') drawFruit(canvas, art);
        else if (art.shape === 'cube') drawCube(canvas, art);
        else drawSlice(canvas, art);
    return canvas;
}

// ---------------------------------------------------------------- 甜品

interface DishArt {
    container: 'bowl' | 'plate';
    content: RGB;
    garnish: RGB;
    /** 表面形态：甜汤 / 方块 / 圆子 / 冻 / 冰沙 / 蛋糕。 */
    surface: 'soup' | 'cubes' | 'balls' | 'jelly' | 'shaved' | 'cake';
    accent?: RGB;
}

const DISH_ART: Readonly<Record<string, DishArt>> = {
    dish_red_bean_soup: { container: 'bowl', content: [96, 38, 40], garnish: [172, 66, 60], surface: 'soup', accent: [200, 120, 96] },
    dish_double_skin: { container: 'bowl', content: [238, 226, 200], garnish: [116, 44, 44], surface: 'jelly', accent: [255, 246, 220] },
    dish_almond_dew: { container: 'bowl', content: [226, 200, 150], garnish: [244, 186, 96], surface: 'soup', accent: [255, 208, 120] },
    dish_osmanthus_pudding: { container: 'bowl', content: [238, 208, 138], garnish: [255, 226, 130], surface: 'jelly', accent: [255, 240, 180] },
    dish_grass_jelly: { container: 'bowl', content: [56, 78, 64], garnish: [150, 112, 180], surface: 'jelly', accent: [206, 216, 196] },
    dish_taro_sago: { container: 'bowl', content: [204, 186, 200], garnish: [150, 108, 178], surface: 'soup', accent: [246, 238, 246] },
    dish_mango_pomelo: { container: 'bowl', content: [246, 196, 96], garnish: [246, 226, 150], surface: 'soup', accent: [255, 232, 168] },
    dish_tremella_soup: { container: 'bowl', content: [214, 198, 168], garnish: [176, 62, 52], surface: 'soup', accent: [242, 232, 206] },
    dish_watermelon_ice: { container: 'plate', content: [226, 82, 92], garnish: [70, 156, 96], surface: 'shaved', accent: [255, 150, 150] },
    dish_lychee_plate: { container: 'plate', content: [236, 226, 212], garnish: [190, 72, 76], surface: 'balls', accent: [255, 246, 236] },
    dish_pear_frost: { container: 'plate', content: [224, 232, 190], garnish: [244, 190, 96], surface: 'shaved', accent: [252, 248, 222] },
    dish_mango_sago_cake: { container: 'plate', content: [246, 186, 78], garnish: [244, 240, 228], surface: 'cake', accent: [255, 214, 130] },
    dish_crispy_taro: { container: 'plate', content: [214, 172, 108], garnish: [244, 232, 204], surface: 'balls', accent: [162, 118, 176] },
    dish_sesame_ball: { container: 'plate', content: [206, 160, 96], garnish: [240, 226, 190], surface: 'balls', accent: [255, 220, 150] },
    dish_taro_cake: { container: 'plate', content: [168, 126, 178], garnish: [232, 210, 236], surface: 'cake', accent: [206, 172, 214] },
    dish_taro_cream: { container: 'plate', content: [236, 232, 224], garnish: [162, 118, 176], surface: 'cake', accent: [206, 172, 214] },
};

/** 碗：宽口收底，碗沿一圈高光，内容物在碗口上。 */
function drawBowl(canvas: PixelCanvas, art: DishArt): void {
    const cx = 8;
    // 碗身
    canvas.rect(3, 7, 10, 6, PORCELAIN);
    canvas.hline(3, 12, 7, PORCELAIN);
    canvas.rect(4, 12, 8, 1, PORCELAIN_SHADE);
    canvas.rect(5, 13, 6, 1, shade(PORCELAIN_SHADE, -0.15));
    canvas.vline(3, 7, 12, WHITE, 180);
    canvas.vline(12, 8, 12, shade(PORCELAIN_SHADE, -0.2));
    // 内容物
    canvas.ellipse(cx, 6, 5, 2, art.content);
    canvas.hline(4, 11, 6, mix(art.content, INK, 0.55), 210);
    drawSurface(canvas, art, cx, 5);
    // 碗沿
    canvas.ellipse(cx, 6, 5, 2, mix(PORCELAIN, WHITE, 0.4));
    canvas.ellipse(cx, 6, 4, 1, art.content);
    canvas.plot(4, 4, WHITE, 220);
    canvas.outline(INK, 255);
}

/** 碟：扁平盘 + 中心堆料。 */
function drawPlate(canvas: PixelCanvas, art: DishArt): void {
    const cx = 8;
    canvas.ellipse(cx, 10, 7, 3, PORCELAIN);
    canvas.ellipse(cx, 10, 7, 3, PORCELAIN);
    canvas.hline(2, 13, 12, PORCELAIN_SHADE);
    canvas.ellipse(cx, 9, 5, 2, mix(PORCELAIN, PORCELAIN_SHADE, 0.5));
    // 主料
    if (art.surface === 'shaved') {
        canvas.ellipse(cx, 7, 5, 3, art.content);
        canvas.ditherRect(4, 5, 9, 4, art.content, art.accent ?? mix(art.content, WHITE, 0.5), 0.45);
        canvas.hline(5, 10, 4, mix(art.content, WHITE, 0.6));
    } else if (art.surface === 'cake') {
        canvas.rect(4, 6, 8, 5, art.content);
        canvas.hline(4, 11, 6, mix(art.content, WHITE, 0.45));
        canvas.hline(4, 11, 10, mix(art.content, INK, 0.35));
        canvas.rect(6, 3, 4, 3, art.garnish);
        canvas.plot(8, 2, art.accent ?? RED);
    } else {
        canvas.ellipse(cx, 8, 5, 3, art.content);
        drawSurface(canvas, art, cx, 7);
        canvas.hline(5, 10, 6, mix(art.content, WHITE, 0.4));
    }
    canvas.outline(INK, 255);
}

/** 表面细节：让 16 张甜品图彼此分得清。 */
function drawSurface(canvas: PixelCanvas, art: DishArt, cx: number, y: number): void {
    if (art.surface === 'cubes') {
        for (let i = -1; i <= 1; i++) canvas.rect(cx + i * 2 - 1, y, 2, 2, art.garnish);
    } else if (art.surface === 'balls') {
        canvas.disc(cx - 2, y, 1, art.garnish);
        canvas.disc(cx + 1, y, 1, art.garnish);
        canvas.plot(cx + 2, y + 2, art.garnish);
    } else if (art.surface === 'jelly') {
        canvas.rect(cx - 3, y, 6, 2, art.garnish, 210);
        canvas.hline(cx - 2, cx + 2, y, art.accent ?? WHITE, 220);
    } else if (art.surface === 'shaved') {
        canvas.ditherRect(cx - 3, y - 1, 6, 3, art.content, art.accent ?? WHITE, 0.4);
    } else {
        canvas.plot(cx - 2, y + 1, art.garnish);
        canvas.plot(cx + 2, y + 1, art.garnish);
        canvas.plot(cx, y, art.accent ?? art.garnish);
    }
}

/** 甜品素材。带上 container 种类，不依赖配置表也能画对碗 / 碟。 */
export function dishRaster(dishId: string): PixelCanvas {
        const art = DISH_ART[dishId] ?? {
            container: 'bowl' as const,
            content: [120, 90, 80],
            garnish: [240, 220, 190],
            surface: 'soup' as const,
        };
        const canvas = new PixelCanvas(SPRITE_SIZE.dish.w, SPRITE_SIZE.dish.h);
        if (art.container === 'plate') drawPlate(canvas, art);
        else drawBowl(canvas, art);
    return canvas;
}

/** 空容器（碗 / 碟）。 */
export function containerRaster(kind: 'bowl' | 'plate'): PixelCanvas {
        const canvas = new PixelCanvas(SPRITE_SIZE.container.w, SPRITE_SIZE.container.h);
        if (kind === 'plate') {
            canvas.ellipse(8, 10, 7, 3, PORCELAIN);
            canvas.hline(2, 13, 12, PORCELAIN_SHADE);
            canvas.ellipse(8, 9, 5, 2, mix(PORCELAIN, PORCELAIN_SHADE, 0.55));
            canvas.hline(4, 11, 7, mix(PORCELAIN, WHITE, 0.7));
        } else {
            canvas.rect(3, 7, 10, 6, PORCELAIN);
            canvas.rect(4, 12, 8, 1, PORCELAIN_SHADE);
            canvas.rect(5, 13, 6, 1, shade(PORCELAIN_SHADE, -0.15));
            canvas.vline(3, 7, 12, WHITE, 190);
            canvas.ellipse(8, 6, 5, 2, PORCELAIN);
            canvas.ellipse(8, 6, 4, 1, PORCELAIN_SHADE);
            canvas.plot(4, 4, WHITE, 210);
        }
        canvas.outline(INK, 255);
    return canvas;
}

// ---------------------------------------------------------------- 工作站

/** 机台底座：金属柜 + 台面 + 霓虹灯条。四个台共用，只换上面的设备。 */
function drawMachineBase(canvas: PixelCanvas, neon: NeonName, lit: boolean): void {
    const raw = ({ pink: PINK, cyan: CYAN, amber: AMBER, lime: LIME, violet: VIOLET } as const)[neon];
    const rawDim = ({ pink: PINK_DIM, cyan: CYAN_DIM, amber: AMBER_DIM, lime: LIME_DIM, violet: VIOLET_DIM } as const)[neon];
    // 机身主体统一钢色，识别色只留一条 1px 灯条，并且和钢灰混一档，
    // 免得四台机器变成四个高饱和色块，在暗色界面里比玩法还亮。
    const neonColor = lit ? mix(raw, STEEL, 0.3) : mix(rawDim, STEEL, 0.35);
    const neonDim = mix(rawDim, STEEL_DARK, 0.45);
    // 地面投影
    canvas.ellipse(16, 24, 14, 2, [0, 0, 0], 120);
    // 柜体
    canvas.rect(2, 12, 28, 11, STEEL_DARK);
    canvas.hline(2, 29, 12, STEEL);
    canvas.rect(3, 14, 26, 8, mix(STEEL_DARK, STEEL, 0.35));
    // 台面
    canvas.rect(1, 9, 30, 4, STEEL);
    canvas.hline(1, 30, 9, STEEL_HI);
    canvas.hline(1, 30, 12, shade(STEEL_DARK, -0.2));
    // 霓虹灯条 + 柜门格栅
    canvas.hline(3, 28, 15, lit ? neonColor : neonDim, lit ? 235 : 150);
    canvas.hline(3, 28, 16, neonDim, 120);
    for (let x = 5; x < 27; x += 4) canvas.vline(x, 18, 21, shade(STEEL_DARK, -0.25), 190);
    // 铆钉高光
    for (const x of [2, 29]) {
        canvas.plot(x, 13, STEEL_HI);
        canvas.plot(x, 22, STEEL_HI);
    }
}

function drawStove(canvas: PixelCanvas, lit: boolean, frame: number): void {
    drawMachineBase(canvas, STATION_NEON.stove, lit);
    // 灶眼
    const glow = lit ? mix(AMBER, RED, ((frame % 2) + 1) * 0.15) : AMBER_DIM;
    for (const cx of [9, 21]) {
        canvas.ellipse(cx, 7, 6, 2, mix(STEEL_DARK, INK, 0.4));
        canvas.ellipse(cx, 7, 5, 2, shade(glow, -0.35));
        canvas.ellipse(cx, 6, 3, 1, glow, lit ? 235 : 170);
        if (lit) {
            // 火苗：两帧交替的锯齿
            for (let i = 0; i < 5; i++) {
                const h = 1 + ((i + frame) % 2);
                canvas.rect(cx - 3 + i * 2, 5 - h, 1, h, i % 2 === 0 ? mix(AMBER, WHITE, 0.45) : AMBER);
            }
        } else {
            canvas.hline(cx - 2, cx + 2, 6, STEEL_DARK, 200);
        }
    }
    // 锅
    canvas.ellipse(21, 4, 5, 2, STEEL_DARK);
    canvas.ellipse(21, 3, 4, 1, shade(mix(AMBER, WOOD, 0.5), -0.1));
}

function drawFryer(canvas: PixelCanvas, lit: boolean, frame: number): void {
    drawMachineBase(canvas, STATION_NEON.fryer, lit);
    // 油槽
    canvas.rect(4, 4, 24, 5, shade(STEEL_DARK, -0.25));
    canvas.frame(4, 4, 24, 5, STEEL, 200);
    canvas.rect(5, 5, 22, 3, lit ? [214, 168, 62] : [122, 96, 44]);
    // 气泡
    for (let i = 0; i < 8; i++) {
        const bx = 6 + ((i * 5 + frame * 3) % 20);
        const by = 5 + ((i + frame) % 3);
        canvas.plot(bx, by, mix(AMBER, WHITE, 0.55), lit ? 220 : 90);
    }
    // 提篮把手
    canvas.vline(26, 1, 5, STEEL_HI);
    canvas.hline(23, 26, 1, STEEL_HI);
    // 霓虹油温灯
    canvas.rect(6, 2, 3, 1, lit ? VIOLET : VIOLET_DIM);
}

function drawBoiler(canvas: PixelCanvas, lit: boolean, frame: number): void {
    drawMachineBase(canvas, STATION_NEON.boiler, lit);
    // 竹蒸笼：两层圆屉
    for (let i = 1; i >= 0; i--) {
        const cy = 7 - i * 3;
        canvas.ellipse(16, cy, 9, 3, mix(WOOD_HI, WOOD, 0.5));
        canvas.ellipse(16, cy - 1, 9, 3, WOOD_HI);
        canvas.ellipse(16, cy - 1, 8, 2, mix(WOOD_HI, BONE, 0.35));
        canvas.hline(8, 24, cy + 1, WOOD_DARK, 200);
    }
    // 蒸汽（两帧）
    if (lit) {
        for (let i = 0; i < 4; i++) {
            const sx = 11 + i * 4;
            const sy = 1 - ((i + frame) % 2);
            canvas.disc(sx, sy, 1, WHITE, 120);
            canvas.plot(sx + 1, sy - 2, WHITE, 70);
        }
    }
}

function drawPrepare(canvas: PixelCanvas, lit: boolean, frame: number): void {
    drawMachineBase(canvas, STATION_NEON.prepare, lit);
    // 砧板
    canvas.rect(3, 4, 26, 6, WOOD);
    canvas.frame(3, 4, 26, 6, WOOD_DARK);
    canvas.hline(4, 27, 4, WOOD_HI);
    // 刀
    canvas.rect(18, 3, 8, 1, STEEL_HI);
    canvas.rect(18, 2, 6, 1, mix(STEEL, WHITE, 0.35));
    canvas.rect(26, 2, 2, 2, WOOD_DARK);
    // 待切的果料（随帧微动，像有人在下刀）
    const dy = frame % 2;
    canvas.rect(6, 5 + dy, 3, 2, [212, 72, 82]);
    canvas.rect(10, 6 - dy, 2, 2, [246, 178, 62]);
    canvas.rect(13, 5, 2, 1, LIME_DIM);
    // 刀痕
    canvas.hline(5, 16, 8, shade(WOOD, -0.35), 200);
}

/** 工作站素材。frame 0/1 轮播，做火焰、蒸汽、下刀的小动画。 */
export function stationRaster(role: string, lit: boolean, frame = 0): PixelCanvas {
        const canvas = new PixelCanvas(SPRITE_SIZE.station.w, SPRITE_SIZE.station.h);
        if (role === 'stove') drawStove(canvas, lit, frame);
        else if (role === 'fryer') drawFryer(canvas, lit, frame);
        else if (role === 'boiler') drawBoiler(canvas, lit, frame);
        else drawPrepare(canvas, lit, frame);
        canvas.outline(INK, 255);
    return canvas;
}

// ---------------------------------------------------------------- 图标 / 角色

/** 9×9 小图标：HUD 与按钮用。 */
export function iconRaster(name: IconName): PixelCanvas {
        const c = new PixelCanvas(SPRITE_SIZE.icon.w, SPRITE_SIZE.icon.h);
        const narrow = (x: number, y: number, w: number, h: number, col: RGB) => c.rect(x, y, w, h, col);
        switch (name) {
            case 'coin':
                c.disc(4, 4, 4, AMBER_DIM);
                c.disc(4, 4, 3, AMBER);
                c.vline(4, 1, 7, mix(AMBER, WHITE, 0.6));
                c.hline(3, 5, 3, mix(AMBER, WHITE, 0.35));
                break;
            case 'clock':
                c.ring(4, 4, 4, CYAN);
                c.vline(4, 2, 4, CYAN);
                c.hline(4, 6, 4, CYAN);
                break;
            case 'bolt':
                narrow(4, 0, 2, 3, AMBER);
                narrow(2, 2, 3, 2, AMBER);
                narrow(4, 3, 2, 3, AMBER);
                narrow(3, 6, 2, 2, AMBER);
                break;
            case 'trash':
                // 中性白：桶身颜色由调用方 tint（平时中性、拖东西到上面时变红）
                c.hline(1, 7, 2, BONE);
                c.rect(2, 3, 5, 6, BONE, 230);
                c.vline(3, 4, 7, INK, 160);
                c.vline(5, 4, 7, INK, 160);
                c.rect(3, 1, 3, 1, BONE);
                break;
            case 'pause':
                c.rect(2, 0, 2, 8, CYAN);
                c.rect(5, 0, 2, 8, CYAN);
                break;
            case 'star':
                c.vline(4, 0, 8, AMBER);
                c.hline(0, 8, 3, AMBER);
                c.vline(2, 2, 6, AMBER);
                c.vline(6, 2, 6, AMBER);
                c.plot(4, 4, WHITE);
                break;
            case 'check':
                c.line(1, 4, 3, 6, LIME);
                c.line(3, 6, 7, 1, LIME);
                break;
            case 'cross':
                c.line(1, 1, 7, 7, RED);
                c.line(7, 1, 1, 7, RED);
                break;
            case 'skull':
                c.disc(4, 3, 3, BONE);
                c.rect(2, 5, 5, 3, BONE);
                c.rect(2, 3, 2, 2, INK);
                c.rect(5, 3, 2, 2, INK);
                c.plot(4, 6, INK);
                break;
            case 'arrow':
                c.rect(2, 0, 1, 5, CYAN);
                c.rect(1, 4, 3, 1, CYAN);
                c.hline(0, 8, 5, CYAN_DIM);
                c.hline(0, 8, 7, CYAN_DIM);
                break;
            case 'lock':
                c.ring(4, 3, 2, GREY);
                c.rect(1, 4, 7, 5, GREY);
                c.rect(3, 6, 1, 2, INK);
                break;
            default:
                c.rect(2, 2, 5, 5, GREY);
                break;
        }
        return c;
}

/** 酒保：霓虹面罩 + 围裙，两帧呼吸。 */
export function baristaRaster(frame: number): PixelCanvas {
        const c = new PixelCanvas(SPRITE_SIZE.barista.w, SPRITE_SIZE.barista.h);
        const bob = frame % 2;
        const headY = 2 + bob;
        // 身体
        c.rect(4, 8 + bob, 8, 9, mix(PANEL_HI_SAFE, VIOLET, 0.15));
        c.rect(4, 13 + bob, 8, 4, mix(VIOLET_DIM, INK, 0.3));
        c.rect(6, 8 + bob, 4, 6, BONE, 200); // 围裙
        // 手臂
        c.rect(2, 10 + bob, 2, 5, mix(PANEL_HI_SAFE, VIOLET, 0.15));
        c.rect(12, 10 + bob, 2, 5, mix(PANEL_HI_SAFE, VIOLET, 0.15));
        // 头
        c.disc(8, headY + 3, 4, [36, 30, 46]);
        c.rect(4, headY + 4, 8, 2, [36, 30, 46]);
        // 面罩
        c.rect(5, headY + 4, 6, 2, CYAN, 230);
        c.hline(5, 10, headY + 4, mix(CYAN, WHITE, 0.5));
        // 头发 / 耳机
        c.rect(4, headY + 1, 8, 2, PINK_DIM);
        c.rect(3, headY + 2, 1, 2, PINK);
        c.rect(12, headY + 2, 1, 2, PINK);
        c.outline(INK, 255);
        return c;
}

/** 顾客剪影（订单票上的头像），四种情绪。 */
export function customerRaster(mood: string): PixelCanvas {
        const c = new PixelCanvas(SPRITE_SIZE.customer.w, SPRITE_SIZE.customer.h);
        const tone: RGB = mood === 'happy' ? [64, 96, 92] : mood === 'angry' ? [104, 58, 44] : mood === 'rage' ? [124, 40, 44] : [62, 64, 88];
        c.rect(2, 9, 8, 5, tone);
        c.disc(6, 5, 4, tone);
        c.rect(2, 2, 8, 3, shade(tone, -0.4)); // 帽子 / 头发
        // 眼睛
        if (mood === 'happy') {
            c.hline(3, 4, 5, BONE);
            c.hline(7, 8, 5, BONE);
            c.hline(4, 7, 7, BONE);
        } else if (mood === 'angry' || mood === 'rage') {
            c.rect(3, 4, 2, 1, RED);
            c.rect(7, 4, 2, 1, RED);
            c.hline(4, 7, 8, shade(tone, -0.5));
        } else {
            c.plot(4, 5, BONE);
            c.plot(7, 5, BONE);
            c.hline(5, 6, 7, shade(tone, -0.4));
        }
        // 霓虹反光
        c.vline(2, 4, 8, PINK, 110);
        c.outline(INK, 255);
        return c;
}

// ---------------------------------------------------------------- 霓虹招牌

/** 横向霓虹灯管招牌：一排灯珠 + 外框，作为分区标题的底。 */
export function neonSignRaster(widthArt: number, tint: NeonName = 'pink'): PixelCanvas {
        const h = 11;
        const c = new PixelCanvas(widthArt, h);
        const bright = ({ pink: PINK, cyan: CYAN, amber: AMBER, lime: LIME, violet: VIOLET } as const)[tint];
        const dim = ({ pink: PINK_DIM, cyan: CYAN_DIM, amber: AMBER_DIM, lime: LIME_DIM, violet: VIOLET_DIM } as const)[tint];
        c.rect(0, 0, widthArt, h, mix(PANEL_HI_SAFE, INK, 0.35), 210);
        c.frame(0, 0, widthArt, h, shade(bright, -0.55));
        c.hline(1, widthArt - 2, 1, bright, 235);
        c.hline(1, widthArt - 2, h - 2, dim, 180);
        // 灯珠
        for (let x = 2; x < widthArt - 2; x += 4) {
            c.plot(x, 2, mix(bright, WHITE, 0.4), 220);
            c.plot(x, h - 3, dim, 200);
        }
        // 两端收口
        c.rect(0, 3, 2, 5, shade(bright, -0.7));
        c.rect(widthArt - 2, 3, 2, 5, shade(bright, -0.7));
        return c;
}

// ---------------------------------------------------------------- 统一入口
