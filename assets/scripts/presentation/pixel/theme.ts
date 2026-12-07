/**
 * 视觉层级规范（design tokens）—— 像素界面的唯一颜色与层高来源。
 *
 * 这套规范要解决的问题：霓虹色到处用、背景比玩法还亮、所有面板都浮在同一个平面上。
 * 现在界面分成 5 级「景深」，越靠后的层级越被压暗并拉向夜色，越靠前的越亮、描边越清楚；
 * 颜色则从「按模块分配」改成「按语义分配」，一个颜色只承担一件事。
 *
 *   L0 ambient   环境：后墙、窗、酒架、吊灯、吧台立面、地砖   → 压暗 60%，只做氛围
 *   L1 structure 结构：传送带、机器机身、槽底、分隔线          → 压暗 40%
 *   L2 surface   交互面：小料槽、容器槽、页签、按钮            → 压暗 18%
 *   L3 info      信息面：出餐票、HUD、铭牌                     → 不压暗，靠描边与投影抬起
 *   L4 modal     模态：结算、暂停、确认弹窗                    → 略提亮 + 最高对比描边 + 遮罩
 *
 * 落地方式：
 *   - 背景绘制时对所有彩色部件调 `tier(c, 'ambient')`，颜色被自动压暗并拉向夜色；
 *   - 前景面板从 `SURFACE` 取底、从 `EDGE` 取边，不再各自拍脑袋写 `mix(...)`；
 *   - 语义色只有 `ROLE` 一组，装饰色 PINK 禁止出现在玩法区。
 */
import type { RGB } from './palette';
import { AMBER, BONE, CYAN, DIM, GREY, INK, LINE, LINE_HI, LIME, PANEL, PANEL_HI, PINK, RED, WHITE, mix, shade } from './palette';

// ---------------------------------------------------------------- 景深层

export type Tier = 'ambient' | 'structure' | 'surface' | 'info' | 'modal';

/** 每层往「夜色」里沉多少：0 = 原色，1 = 完全变成 INK。 */
const TIER_MIX: Readonly<Record<Tier, number>> = {
    ambient: 0.52,
    structure: 0.38,
    surface: 0.16,
    info: 0.04,
    modal: 0,
};

/** 混完夜色之后再按比例压暗 —— 只靠 mix 压不暗高饱和霓虹（48% 的 255 还是 122）。 */
const TIER_DARKEN: Readonly<Record<Tier, number>> = {
    ambient: -0.32,
    structure: -0.14,
    surface: -0.04,
    info: 0,
    modal: 0.02,
};

/** 把某个颜色降级到指定景深层（压暗 + 去饱和 + 偏冷）。 */
export function tier(c: RGB, level: Tier): RGB {
    return shade(mix(c, INK, TIER_MIX[level]), TIER_DARKEN[level]);
}

/** 同一层级的透明度档：越靠后的层越淡，避免背景的高光点抢眼。 */
export function tierAlpha(level: Tier): number {
    return { ambient: 110, structure: 175, surface: 225, info: 255, modal: 255 }[level];
}

// ---------------------------------------------------------------- 面板表面

/**
 * 面板底色的亮度阶梯（相对亮度大致 24 → 31 → 41 → 56）。
 *
 * 暗色界面里「抬起来」靠的是底更亮 + 上沿一道亮边 + 下沿一道暗边，
 * 而不是靠投影糊一团黑。
 */
export const SURFACE = {
    /** HUD：贴屏幕顶，比卡片略沉，避免和票抢。 */
    hud: [20, 24, 44] as RGB,
    /** 结构底座：页签未选中、道具按钮、垃圾桶。 */
    structure: [28, 32, 54] as RGB,
    /** 槽位：小料 / 容器 / 台面格。 */
    slot: [34, 39, 66] as RGB,
    /** 槽位禁用。 */
    slotOff: [23, 26, 38] as RGB,
    /** 出餐票（信息面主载体）：必须比槽位亮一档，否则票会「沉」下去。 */
    card: [40, 47, 78] as RGB,
    /** 票内小格：比票面再亮一档，让「容器 + 几味料」这行能看清。 */
    cardChip: [52, 60, 96] as RGB,
    /** 弹窗 / 结算：最高一层。 */
    modal: [58, 68, 108] as RGB,
} as const;

/** 描边三档 + 一档「热」边（只给焦点与模态用）。 */
export const EDGE = {
    quiet: mix(LINE, INK, 0.45) as RGB,
    normal: LINE,
    bright: LINE_HI,
    hot: mix(LINE_HI, WHITE, 0.4) as RGB,
} as const;

// ---------------------------------------------------------------- 语义色

/**
 * 一个颜色只干一件事。
 *
 * 玩法区只允许出现这五种强调色；PINK / VIOLET 属于装饰，只准留在背景与招牌上。
 */
export const ROLE = {
    /** 可点 / 被选中 / 唯一的操作强调色。 */
    focus: CYAN,
    focusDim: mix(CYAN, INK, 0.55) as RGB,
    /** 完成、正向（已备好的料、做好的甜品）。 */
    ready: LIME,
    readyDim: mix(LIME, INK, 0.55) as RGB,
    /** 需要关注（火候第二圈、倒计时告急、可领取）。 */
    warn: AMBER,
    warnDim: mix(AMBER, INK, 0.55) as RGB,
    /** 失败（焦掉、扣分、目标未达成）。 */
    danger: RED,
    dangerDim: mix(RED, INK, 0.5) as RGB,
    /** 收益数字。 */
    value: [250, 228, 140] as RGB,
    /** 纯装饰（招牌、灯管、扫描线噪点），不承载任何状态。 */
    decor: PINK,
    decorDim: mix(PINK, INK, 0.68) as RGB,
} as const;

// ---------------------------------------------------------------- 文字

/** 字号阶梯（设计像素，会自动吸到 6px 网格）。 */
export const TEXT_SIZE = {
    /** 一屏只有一个的大数：剩余时间、金额。 */
    hero: 30,
    /** 卡片里的数值。 */
    num: 26,
    /** 卡片标题、台名。 */
    title: 21,
    /** 正文、按钮。 */
    body: 18,
    /** 辅助说明（工序、锁定）。 */
    caption: 12,
} as const;

/** 文字颜色阶梯：一级纯白，二级米白，三级灰，四级暗灰（只用于禁用）。 */
export const TEXT_COLOR = {
    primary: WHITE,
    secondary: BONE,
    tertiary: GREY,
    muted: DIM,
} as const;

// ---------------------------------------------------------------- 组合

/** 按层级取「底 + 边 + 上沿高光 + 下沿阴影」，画面板时直接摊开。 */
export function elevation(level: Tier): { fill: RGB; border: RGB; hi: RGB; shadow: RGB } {
    switch (level) {
        case 'ambient':
            return { fill: mix(SURFACE.structure, INK, 0.45), border: EDGE.quiet, hi: mix(EDGE.quiet, INK, 0.3), shadow: INK };
        case 'structure':
            return { fill: SURFACE.structure, border: EDGE.quiet, hi: mix(EDGE.normal, INK, 0.35), shadow: INK };
        case 'surface':
            return { fill: SURFACE.slot, border: EDGE.normal, hi: EDGE.bright, shadow: INK };
        case 'info':
            return { fill: SURFACE.card, border: EDGE.normal, hi: EDGE.bright, shadow: INK };
        case 'modal':
            return { fill: SURFACE.modal, border: EDGE.hot, hi: WHITE, shadow: INK };
    }
}

/** 供快速取一层「中性面板」，避免各处再写 mix 常量。 */
export const NEUTRAL_PANEL = {
    hud: { fill: SURFACE.hud, border: EDGE.quiet, hi: mix(LINE, INK, 0.2) as RGB, shadow: INK },
    structure: { fill: SURFACE.structure, border: EDGE.quiet, hi: mix(LINE, INK, 0.2) as RGB, shadow: INK },
    slot: { fill: SURFACE.slot, border: EDGE.normal, hi: EDGE.bright, shadow: INK },
    slotOff: { fill: SURFACE.slotOff, border: EDGE.quiet, shadow: INK },
    card: { fill: SURFACE.card, border: EDGE.normal, hi: EDGE.bright, shadow: INK },
    modal: { fill: SURFACE.modal, border: EDGE.hot, hi: WHITE, shadow: INK },
} as const;

/** 中性钢色，机器与结构件统一用它，不再按台子换主色。 */
export const STRUCT = {
    body: mix(PANEL, INK, 0.2) as RGB,
    bodyHi: PANEL_HI,
    edge: EDGE.normal,
} as const;
