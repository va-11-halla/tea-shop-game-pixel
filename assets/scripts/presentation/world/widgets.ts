import { Color, Graphics, Label, Layers, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { PX, sn, snSize } from '../pixel/px';
import { AMBER, BONE, INK, WHITE, mix, type RGB } from '../pixel/palette';
import { NEUTRAL_PANEL, type Tier } from '../pixel/theme';
import { colorOf } from '../pixel/font';

/**
 * 像素界面的通用零件。
 *
 * 所有面板都用 `Graphics` 画，但坐标一律吸到 6px 网格上、线宽固定 1 个美术像素，
 * 所以看起来就是「一块块像素拼出来的框」，而不是抗锯齿的圆角卡片。
 */

export function createUiNode(parent: Node, name: string, x = 0, y = 0): Node {
    const node = new Node(name);
    node.layer = Layers.Enum.UI_2D;
    node.addComponent(UITransform);
    parent.addChild(node);
    node.setPosition(x, y, 0);
    return node;
}

/** 中文 / 混排文字：标签本体，字号吸到网格上，颜色走调色板。 */
export function createLabel(parent: Node, name: string, x: number, y: number, fontSize = 24): Label {
    const node = createUiNode(parent, name, x, y);
    const label = node.addComponent(Label);
    label.fontSize = sn(fontSize);
    label.lineHeight = sn(fontSize) + PX;
    label.color = colorOf(BONE);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.NONE;
    return label;
}

export function labelAt(parent: Node, pool: Label[], index: number, prefix: string, fontSize = 24): Label {
    while (pool.length <= index) {
        pool.push(createLabel(parent, `${prefix}_${pool.length}`, 0, 0, fontSize));
    }
    return pool[index];
}

export function spriteAt(parent: Node, pool: Sprite[], index: number, prefix: string): Sprite {
    while (pool.length <= index) {
        const node = createUiNode(parent, `${prefix}_${pool.length}`);
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.trim = false;
        pool.push(sprite);
    }
    return pool[index];
}

/** 摆一张图；frame 为空时隐藏节点并返回 false（调用方回退到代码绘制）。 */
export function showSprite(sprite: Sprite, frame: SpriteFrame | null, width: number, height: number, x: number, y: number): boolean {
    if (!frame) {
        sprite.node.active = false;
        return false;
    }
    sprite.spriteFrame = frame;
    sprite.node.setPosition(x, y, 0);
    const transform = sprite.node.getComponent(UITransform);
    if (transform) transform.setContentSize(width, height);
    sprite.node.active = true;
    return true;
}

/** 按美术像素定尺寸摆一张图（spriteW/spriteH 为美术像素）。 */
export function showSpriteArt(sprite: Sprite, frame: SpriteFrame | null, artW: number, artH: number, x: number, y: number, scale = 1): boolean {
    return showSprite(sprite, frame, artW * PX * scale, artH * PX * scale, x, y);
}

/** 文字放进固定宽度：超长自动缩字号，不会顶出格子。 */
export function fitLabel(label: Label, width: number, maxSize = 24): void {
    const transform = label.node.getComponent(UITransform);
    if (transform) transform.setContentSize(snSize(width), sn(28));
    label.overflow = Label.Overflow.SHRINK;
    label.fontSize = sn(maxSize);
    label.lineHeight = sn(maxSize) + PX;
}

/** 一个像素风面板的配色。 */
export interface PanelStyle {
    fill: RGB;
    border: RGB;
    /** 顶边 / 左边的提亮。 */
    hi?: RGB;
    /** 底边 / 右边的压暗。 */
    shadow?: RGB;
    /** 切角（美术像素），0 就是直角。 */
    notch?: number;
    /** 内衬一圈虚线点，像老式 CRT 面板的扫描框。 */
    dots?: boolean;
}

/** 画一块像素面板（外框 1px + 内侧高光/暗边 + 可选切角）。 */
export function drawPanel(g: Graphics, x: number, y: number, w: number, h: number, style: PanelStyle): void {
    const left = sn(x);
    const top = sn(y);
    const width = snSize(w);
    const height = snSize(h);
    const notch = (style.notch ?? 0) * PX;

    const path = (): void => {
        if (notch <= 0) {
            g.rect(left, top, width, height);
            return;
        }
        g.moveTo(left + notch, top);
        g.lineTo(left + width, top);
        g.lineTo(left + width, top - height + notch);
        g.lineTo(left + width - notch, top - height);
        g.lineTo(left, top - height);
        g.lineTo(left, top - notch);
        g.close();
    };

    g.fillColor = colorOf(style.fill);
    path();
    g.fill();

    g.lineWidth = PX;
    g.strokeColor = colorOf(style.border);
    path();
    g.stroke();

    if (style.hi) {
        g.lineWidth = PX;
        g.strokeColor = colorOf(style.hi);
        g.moveTo(left + PX, top - PX);
        g.lineTo(left + width - PX, top - PX);
        g.lineTo(left + width - PX, top - height + PX + notch);
        g.stroke();
    }
    if (style.shadow) {
        g.lineWidth = PX;
        g.strokeColor = colorOf(style.shadow);
        g.moveTo(left + PX, top - height + PX);
        g.lineTo(left + width - PX, top - height + PX);
        g.lineTo(left + width - PX, top - PX - notch);
        g.stroke();
    }
    if (style.dots) {
        g.fillColor = colorOf(mix(style.border, WHITE, 0.15), 90);
        for (let px = left + PX * 3; px < left + width - PX * 2; px += PX * 4) {
            g.rect(px, top - PX * 2, PX, PX);
            g.fill();
        }
    }
}

/** 像素进度条：底槽 + 分段填充（每段 1 格宽，中间留 1px 缝），越短越像仪表。 */
export function drawPixelBar(
    g: Graphics,
    x: number,
    y: number,
    w: number,
    h: number,
    ratio: number,
    from: RGB,
    to: RGB,
    bg: RGB = INK,
): void {
    const left = sn(x);
    const top = sn(y);
    const width = snSize(w);
    const height = Math.max(PX * 2, snSize(h));
    g.fillColor = colorOf(bg);
    g.rect(left, top, width, height);
    g.fill();
    g.lineWidth = PX;
    g.strokeColor = colorOf(mix(bg, WHITE, 0.18));
    g.rect(left, top, width, height);
    g.stroke();

    const inner = width - PX * 2;
    const filled = Math.max(0, Math.min(1, ratio)) * inner;
    const color = colorOf(mix(from, to, Math.max(0, Math.min(1, ratio))));
    const step = PX * 2;
    g.fillColor = color;
    for (let px = left + PX; px < left + PX + filled; px += step) {
        const segW = Math.min(step - PX, left + PX + filled - px);
        if (segW <= 0) break;
        g.rect(px, top - PX, segW, height - PX * 2);
    }
    g.fill();
}

/** 斜纹理（危险区、禁用槽位）。 */
export function drawHatch(g: Graphics, x: number, y: number, w: number, h: number, color: RGB, alpha = 90): void {
    const left = sn(x);
    const top = sn(y);
    const width = snSize(w);
    const height = snSize(h);
    g.lineWidth = PX;
    g.strokeColor = colorOf(color, alpha);
    for (let i = -height; i < width; i += PX * 3) {
        g.moveTo(left + i, top - height);
        g.lineTo(left + i + height, top);
    }
    g.stroke();
}

/**
 * 面板风格表 —— 全部从 `theme.ts` 的层级阶梯取，界面各处共用，换皮只改这一处。
 *
 * 规矩：**边框一律用中性钢色**，不再「一张票一个颜色」。强调色只画在内容上
 * （焦点青 / 完成柠 / 关注琥珀 / 危险红），所以玩家看到某块面板发亮时，
 * 那个亮度一定在说「这里有事」，而不是「这是第 2 张票」。
 */
export const PANEL_STYLES = {
    /** 出餐票：信息面，切角 + 顶部一条细高光。 */
    ticket: { ...NEUTRAL_PANEL.card, notch: 2 },
    /** 吧台槽位：交互面。 */
    slot: { ...NEUTRAL_PANEL.slot },
    /** 置灰槽位。 */
    slotOff: { ...NEUTRAL_PANEL.slotOff },
    /** 页签 / 按钮：结构面，比槽位沉一档。 */
    tab: { ...NEUTRAL_PANEL.structure, notch: 1 },
    /** 选中页签：只把描边换成焦点色，不整块换底色。 */
    tabActive: { ...NEUTRAL_PANEL.slot, border: AMBER, hi: mix(AMBER, WHITE, 0.4), notch: 1 },
    /** 弹窗主面板：模态层，最亮描边 + 内衬虚线。 */
    modal: { ...NEUTRAL_PANEL.modal, notch: 3, dots: true },
} as const;

/** 按景深层直接取一套面板样式（新代码优先用它，语义更直白）。 */
export function panelStyleOf(level: Tier, notch = 0): PanelStyle {
    const spec = level === 'modal' ? NEUTRAL_PANEL.modal : NEUTRAL_PANEL.card;
    return { ...spec, notch };
}

export { AMBER as PIXEL_AMBER, Color as CcColor };
