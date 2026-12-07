/**
 * 离屏像素画布（纯 TypeScript，不依赖引擎）。
 *
 * 拆成独立文件的原因：`tools/dev/preview-pixel.ts` 要能在 node 里直接调用它出预览图，
 * 而 `canvas.ts` 依赖 `cc` 的 Texture2D / ImageAsset，不能在 node 里跑。
 * 绘制逻辑与贴图上传因此彻底分开：这里只管写 RGBA 缓冲。
 */
import { mix, type RGB } from './palette';

const BAYER4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
];

/**
 * 一张离屏像素画布。
 *
 * 所有素材都在这里「用代码画」：写 RGBA 缓冲，最后交给 `toFrame()` 变成 NEAREST 过滤的
 * SpriteFrame。好处是像素边界绝对干净（没有缩放采样）、零外部依赖、改色只要改常量。
 */
export class PixelCanvas {
    readonly data: Uint8Array;

    constructor(
        readonly w: number,
        readonly h: number,
    ) {
        this.data = new Uint8Array(w * h * 4);
    }

    /** 单像素。越界直接丢弃，素材函数不用到处写边界判断。 */
    plot(x: number, y: number, c: RGB, alpha = 255): void {
        const px = Math.round(x);
        const py = Math.round(y);
        if (px < 0 || py < 0 || px >= this.w || py >= this.h) return;
        const i = (py * this.w + px) * 4;
        if (alpha >= 255) {
            this.data[i] = c[0];
            this.data[i + 1] = c[1];
            this.data[i + 2] = c[2];
            this.data[i + 3] = 255;
            return;
        }
        if (alpha <= 0) return;
        const k = alpha / 255;
        const dstA = this.data[i + 3] / 255;
        const outA = k + dstA * (1 - k);
        if (outA <= 0) return;
        for (let ch = 0; ch < 3; ch++) {
            this.data[i + ch] = Math.round((c[ch] * k + this.data[i + ch] * dstA * (1 - k)) / outA);
        }
        this.data[i + 3] = Math.round(outA * 255);
    }

    rect(x: number, y: number, w: number, h: number, c: RGB, alpha = 255): void {
        for (let yy = 0; yy < h; yy++) {
            for (let xx = 0; xx < w; xx++) this.plot(x + xx, y + yy, c, alpha);
        }
    }

    frame(x: number, y: number, w: number, h: number, c: RGB, alpha = 255): void {
        this.hline(x, x + w - 1, y, c, alpha);
        this.hline(x, x + w - 1, y + h - 1, c, alpha);
        this.vline(x, y, y + h - 1, c, alpha);
        this.vline(x + w - 1, y, y + h - 1, c, alpha);
    }

    hline(x0: number, x1: number, y: number, c: RGB, alpha = 255): void {
        const from = Math.min(x0, x1);
        const to = Math.max(x0, x1);
        for (let x = from; x <= to; x++) this.plot(x, y, c, alpha);
    }

    vline(x: number, y0: number, y1: number, c: RGB, alpha = 255): void {
        const from = Math.min(y0, y1);
        const to = Math.max(y0, y1);
        for (let y = from; y <= to; y++) this.plot(x, y, c, alpha);
    }

    /** Bresenham 直线，画霓虹灯管、刀痕、雨丝用。 */
    line(x0: number, y0: number, x1: number, y1: number, c: RGB, alpha = 255): void {
        let x = Math.round(x0);
        let y = Math.round(y0);
        const xe = Math.round(x1);
        const ye = Math.round(y1);
        const dx = Math.abs(xe - x);
        const dy = Math.abs(ye - y);
        const sx = x < xe ? 1 : -1;
        const sy = y < ye ? 1 : -1;
        let err = dx - dy;
        for (let guard = 0; guard < 4096; guard++) {
            this.plot(x, y, c, alpha);
            if (x === xe && y === ye) break;
            const e2 = err * 2;
            if (e2 > -dy) {
                err -= dy;
                x += sx;
            }
            if (e2 < dx) {
                err += dx;
                y += sy;
            }
        }
    }

    /** 实心像素圆（逐行矩形，边缘一定是阶梯）。 */
    disc(cx: number, cy: number, r: number, c: RGB, alpha = 255): void {
        const rr = Math.max(0, Math.round(r));
        for (let y = -rr; y <= rr; y++) {
            const span = Math.sqrt(Math.max(0, rr * rr - y * y));
            const half = Math.floor(span + 0.2);
            if (half < 0) continue;
            this.hline(cx - half, cx + half, cy + y, c, alpha);
        }
    }

    /** 像素圆环。 */
    ring(cx: number, cy: number, r: number, c: RGB, alpha = 255): void {
        const rr = Math.max(1, Math.round(r));
        const inner = Math.max(0, rr - 1);
        for (let y = -rr; y <= rr; y++) {
            const outerSpan = Math.sqrt(Math.max(0, rr * rr - y * y));
            const innerSpan = y > -inner && y < inner ? Math.sqrt(Math.max(0, inner * inner - y * y)) : 0;
            const oh = Math.floor(outerSpan + 0.2);
            const ih = Math.floor(innerSpan + 0.2);
            if (oh < 0) continue;
            this.hline(cx - oh, cx - ih - 1, cy + y, c, alpha);
            this.hline(cx + ih + 1, cx + oh, cy + y, c, alpha);
        }
    }

    /** 椭圆（甜的碗口、盘子、灯罩）。 */
    ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, alpha = 255): void {
        const ax = Math.max(1, Math.round(rx));
        const ay = Math.max(1, Math.round(ry));
        for (let y = -ay; y <= ay; y++) {
            const t = 1 - (y * y) / (ay * ay);
            if (t <= 0) continue;
            const half = Math.floor(ax * Math.sqrt(t) + 0.2);
            this.hline(cx - half, cx + half, cy + y, c, alpha);
        }
    }

    /** 半调抖动填充：两种颜色按 Bayer 矩阵交错，得到「渐变」但只有两种色。 */
    ditherRect(x: number, y: number, w: number, h: number, a: RGB, b: RGB, ratio: number): void {
        const k = Math.max(0, Math.min(1, ratio));
        for (let yy = 0; yy < h; yy++) {
            for (let xx = 0; xx < w; xx++) {
                const threshold = (BAYER4[(y + yy) & 3][(x + xx) & 3] + 0.5) / 16;
                this.plot(x + xx, y + yy, k > threshold ? b : a);
            }
        }
    }

    /** 竖直双色渐变带（背景墙）。bandCount 越大越平滑，像素画一般 3~5 段。 */
    gradientRect(x: number, y: number, w: number, h: number, from: RGB, to: RGB, bandCount = 4): void {
        const bands = Math.max(1, bandCount);
        for (let i = 0; i < bands; i++) {
            const t = bands === 1 ? 0 : i / (bands - 1);
            const color = mix(from, to, t);
            const y0 = Math.round(y + (h * i) / bands);
            const y1 = Math.round(y + (h * (i + 1)) / bands);
            this.rect(x, y0, w, Math.max(1, y1 - y0), color);
            // 段与段之间用一行抖动过渡，避免出现硬色带。
            if (i < bands - 1) this.ditherRect(x, y1 - 1, w, 2, color, mix(from, to, (i + 1) / (bands - 1)), 0.5);
        }
    }

    /** 给不透明像素外圈描一层 1px 边（像素画的「勾线」，让人物/物件从暗背景里跳出来）。 */
    outline(c: RGB, alpha = 255, diagonals = false): void {
        const src = this.data.slice();
        const opaque = (x: number, y: number): boolean => {
            if (x < 0 || y < 0 || x >= this.w || y >= this.h) return false;
            return src[(y * this.w + x) * 4 + 3] > 0;
        };
        for (let y = 0; y < this.h; y++) {
            for (let x = 0; x < this.w; x++) {
                if (opaque(x, y)) continue;
                const near =
                    opaque(x - 1, y) ||
                    opaque(x + 1, y) ||
                    opaque(x, y - 1) ||
                    opaque(x, y + 1) ||
                    (diagonals && (opaque(x - 1, y - 1) || opaque(x + 1, y - 1) || opaque(x - 1, y + 1) || opaque(x + 1, y + 1)));
                if (near) this.plot(x, y, c, alpha);
            }
        }
    }

    /** 横向扫描线（CRT 味）：每隔 `gap` 行压暗一行。 */
    scanlines(gap = 2, alpha = 64): void {
        for (let y = 0; y < this.h; y += gap) {
            for (let x = 0; x < this.w; x++) this.plot(x, y, [0, 0, 0], alpha);
        }
    }
}

export type Raster = PixelCanvas;
