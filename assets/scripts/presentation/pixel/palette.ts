/**
 * 像素风配色表 —— 赛博朋克深夜甜品吧。
 *
 * 取色方向参考《赛博朋克酒保行动》《红弦俱乐部》《NOITA》：
 * 近乎全黑的紫蓝底 + 高饱和霓虹（洋红 / 青 / 琥珀）+ 少量暖白瓷器色。
 * 所有颜色都写成 RGB 三元组，像素画布按通道直接写进 RGBA 缓冲，不经过 Color 对象。
 */

export type RGB = readonly [number, number, number];

/** 取两色之间的中间色（用于抖动过渡与渐变带）。 */
export function mix(a: RGB, b: RGB, t: number): RGB {
    const k = Math.max(0, Math.min(1, t));
    return [Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k)];
}

/** 调暗 / 提亮。amount 为 0..1 的比例。 */
export function shade(c: RGB, amount: number): RGB {
    const k = Math.max(-1, Math.min(1, amount));
    if (k >= 0) return mix(c, [255, 255, 255], k);
    return mix(c, [0, 0, 0], -k);
}

/** 深色底：从最深的洞底到台面高光，共 6 阶，画渐变时按阶抖动过渡。 */
export const VOID: RGB = [5, 6, 12];
export const DEEP: RGB = [10, 12, 24];
export const NIGHT: RGB = [16, 19, 36];
export const PANEL: RGB = [24, 28, 52];
export const PANEL_HI: RGB = [36, 42, 74];
export const LINE: RGB = [48, 58, 96];
export const LINE_HI: RGB = [78, 96, 148];

/** 霓虹主色。每个色都配一档暗色，用来画「没通电」的灯管与阴影。 */
export const PINK: RGB = [255, 45, 126];
export const PINK_DIM: RGB = [122, 18, 62];
export const CYAN: RGB = [56, 232, 255];
export const CYAN_DIM: RGB = [20, 92, 112];
export const AMBER: RGB = [255, 184, 77];
export const AMBER_DIM: RGB = [132, 78, 22];
export const LIME: RGB = [168, 255, 94];
export const LIME_DIM: RGB = [70, 116, 36];
export const VIOLET: RGB = [155, 107, 255];
export const VIOLET_DIM: RGB = [68, 44, 122];

/** 中性色。 */
export const WHITE: RGB = [244, 239, 228];
export const BONE: RGB = [214, 205, 190];
export const GREY: RGB = [139, 144, 168];
export const DIM: RGB = [92, 98, 126];
export const INK: RGB = [8, 9, 16];

/** 语义色。 */
export const GOLD: RGB = [255, 209, 102];
export const RED: RGB = [255, 77, 94];
export const RED_DIM: RGB = [128, 28, 44];
export const GREEN: RGB = [86, 226, 138];
export const PORCELAIN: RGB = [232, 226, 212];
export const PORCELAIN_SHADE: RGB = [180, 174, 160];
export const STEEL: RGB = [89, 104, 138];
export const STEEL_HI: RGB = [147, 166, 200];
export const STEEL_DARK: RGB = [44, 53, 80];
export const WOOD: RGB = [109, 75, 58];
export const WOOD_HI: RGB = [143, 106, 82];
export const WOOD_DARK: RGB = [62, 42, 33];
export const GLASS: RGB = [159, 232, 255];
export const GLASS_DIM: RGB = [70, 118, 140];

/** 霓虹主色按名字取，方便素材函数按参数换色。 */
export const NEON: Readonly<Record<'pink' | 'cyan' | 'amber' | 'lime' | 'violet', RGB>> = {
    pink: PINK,
    cyan: CYAN,
    amber: AMBER,
    lime: LIME,
    violet: VIOLET,
};

export const NEON_DIM: Readonly<Record<'pink' | 'cyan' | 'amber' | 'lime' | 'violet', RGB>> = {
    pink: PINK_DIM,
    cyan: CYAN_DIM,
    amber: AMBER_DIM,
    lime: LIME_DIM,
    violet: VIOLET_DIM,
};

export type NeonName = keyof typeof NEON;

/**
 * 四个工作站各自的标识色：炸炉紫、蒸笼青、灶台琥珀、备料台青柠。
 *
 * 注意洋红（pink）被划归「纯装饰」，只出现在招牌与背景灯管上；
 * 玩法区里四台机器的识别色只用下面这四档，避免和「焦点 / 完成 / 危险」三色撞车。
 */
export const STATION_NEON: Readonly<Record<string, NeonName>> = {
    fryer: 'violet',
    boiler: 'cyan',
    stove: 'amber',
    prepare: 'lime',
};
