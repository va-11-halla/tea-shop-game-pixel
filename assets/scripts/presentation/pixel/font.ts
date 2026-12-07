import { Color, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { PixelCanvas, cachedFrame } from './canvas';
import type { RGB } from './palette';
import { PX } from './px';

/** 3×5 点阵字形。整套数字/大写字母只有这一份，改一处全界面同步。 */
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
    '0': ['111', '101', '101', '101', '111'],
    '1': ['010', '110', '010', '010', '111'],
    '2': ['111', '001', '111', '100', '111'],
    '3': ['111', '001', '111', '001', '111'],
    '4': ['101', '101', '111', '001', '001'],
    '5': ['111', '100', '111', '001', '111'],
    '6': ['111', '100', '111', '101', '111'],
    '7': ['111', '001', '001', '001', '001'],
    '8': ['111', '101', '111', '101', '111'],
    '9': ['111', '101', '111', '001', '111'],
    A: ['010', '101', '111', '101', '101'],
    B: ['110', '101', '110', '101', '110'],
    C: ['011', '100', '100', '100', '011'],
    D: ['110', '101', '101', '101', '110'],
    E: ['111', '100', '110', '100', '111'],
    F: ['111', '100', '110', '100', '100'],
    G: ['011', '100', '101', '101', '011'],
    H: ['101', '101', '111', '101', '101'],
    I: ['111', '010', '010', '010', '111'],
    J: ['001', '001', '001', '101', '010'],
    K: ['101', '101', '110', '101', '101'],
    L: ['100', '100', '100', '100', '111'],
    M: ['101', '111', '111', '101', '101'],
    N: ['110', '101', '101', '101', '101'],
    O: ['010', '101', '101', '101', '010'],
    P: ['110', '101', '110', '100', '100'],
    Q: ['010', '101', '101', '111', '011'],
    R: ['110', '101', '110', '101', '101'],
    S: ['011', '100', '010', '001', '110'],
    T: ['111', '010', '010', '010', '010'],
    U: ['101', '101', '101', '101', '111'],
    V: ['101', '101', '101', '101', '010'],
    W: ['101', '101', '111', '111', '101'],
    X: ['101', '101', '010', '101', '101'],
    Y: ['101', '101', '010', '010', '010'],
    Z: ['111', '001', '010', '100', '111'],
    '+': ['000', '010', '111', '010', '000'],
    '-': ['000', '000', '111', '000', '000'],
    '=': ['000', '111', '000', '111', '000'],
    'x': ['000', '101', '010', '101', '000'],
    '.': ['000', '000', '000', '000', '010'],
    ',': ['000', '000', '000', '010', '100'],
    ':': ['000', '010', '000', '010', '000'],
    '/': ['001', '001', '010', '100', '100'],
    '%': ['101', '001', '010', '100', '101'],
    '!': ['010', '010', '010', '000', '010'],
    '?': ['110', '001', '010', '000', '010'],
    's': ['000', '011', '100', '001', '110'],
    'm': ['000', '110', '111', '101', '101'],
    'k': ['100', '101', '110', '101', '101'],
    'g': ['000', '011', '101', '011', '110'],
    ' ': ['000', '000', '000', '000', '000'],
    '·': ['000', '000', '010', '000', '000'],
    '¥': ['101', '101', '010', '111', '010'],
    '√': ['001', '001', '101', '010', '000'],
    '∞': ['000', '101', '111', '101', '000'],
};

const GLYPH_W = 3;
const GLYPH_H = 5;

/** 单个字形纹理：颜色烘焙进纹理（换色即换 key），再用 NEAREST 放大。 */
function glyphFrame(ch: string, rgb: RGB): SpriteFrame {
    const key = `glyph:${ch}:${rgb[0]},${rgb[1]},${rgb[2]}`;
    return cachedFrame(key, () => {
        const canvas = new PixelCanvas(GLYPH_W, GLYPH_H);
        const rows = GLYPHS[ch] ?? GLYPHS['?'];
        for (let y = 0; y < GLYPH_H; y++) {
            const row = rows[y] ?? '000';
            for (let x = 0; x < GLYPH_W; x++) {
                if (row[x] === '1') canvas.plot(x, y, rgb);
            }
        }
        return canvas;
    });
}

/** 一段像素文字的整体尺寸（设计像素）。 */
export function pixelTextSize(text: string, scale = 2, spacing = 1): { width: number; height: number } {
    const advance = (GLYPH_W + spacing) * scale * PX;
    const width = Math.max(0, text.length * advance - spacing * scale * PX);
    return { width, height: GLYPH_H * scale * PX };
}

/**
 * 像素点阵文字。
 *
 * 为什么不用 Label：中文字号的抗锯齿会把整块界面的「像素感」当场抹掉一半。
 * 数字、金额、倒计时、倍率这些高频数值统一走这套点阵字；
 * 中文说明文字仍然用 Label（CJK 点阵字体不在本工程范围内），但字号会吸到网格上。
 */
export class PixelText {
    private readonly host: Node;
    private glyphs: Sprite[] = [];
    private value = '';
    private rgb: RGB;
    private scaleValue: number;
    private readonly spacing: number;

    constructor(
        parent: Node,
        name: string,
        private readonly align: 'left' | 'center' | 'right' = 'center',
        scale = 2,
        rgb: RGB = [244, 239, 228],
        spacing = 1,
    ) {
        this.host = new Node(name);
        this.host.addComponent(UITransform);
        parent.addChild(this.host);
        this.scaleValue = scale;
        this.rgb = rgb;
        this.spacing = spacing;
    }

    get node(): Node {
        return this.host;
    }

    get string(): string {
        return this.value;
    }

    setPosition(x: number, y: number): void {
        this.host.setPosition(x, y, 0);
    }

    set scale(value: number) {
        this.scaleValue = value;
        this.layout();
    }

    set color(rgb: RGB) {
        this.rgb = rgb;
        if (this.value) this.layout();
    }

    set(text: string): void {
        const next = String(text);
        if (next === this.value) return;
        this.value = next;
        this.layout();
    }

    private layout(): void {
        const advance = (GLYPH_W + this.spacing) * this.scaleValue * PX;
        const size = pixelTextSize(this.value, this.scaleValue, this.spacing);
        while (this.glyphs.length < this.value.length) {
            const node = new Node(`g${this.glyphs.length}`);
            node.addComponent(UITransform);
            this.host.addChild(node);
            const sprite = node.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.trim = false;
            node.active = false;
            this.glyphs.push(sprite);
        }

        const startX = this.align === 'left' ? 0 : this.align === 'right' ? -size.width : -size.width / 2;
        for (let i = 0; i < this.glyphs.length; i++) {
            const sprite = this.glyphs[i];
            const ch = this.value[i];
            if (ch === undefined) {
                sprite.node.active = false;
                continue;
            }
            sprite.spriteFrame = glyphFrame(ch, this.rgb);
            sprite.node.setPosition(startX + i * advance, -size.height / 2, 0);
            const transform = sprite.node.getComponent(UITransform);
            if (transform) transform.setContentSize(GLYPH_W * this.scaleValue * PX, GLYPH_H * this.scaleValue * PX);
            sprite.node.active = true;
        }
    }
}

/** 把 RGB 三元组转成引擎 Color（Label 用）。 */
export function colorOf(rgb: RGB, alpha = 255): Color {
    return new Color(rgb[0], rgb[1], rgb[2], alpha);
}
