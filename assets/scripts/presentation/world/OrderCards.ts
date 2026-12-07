import { Graphics, Label, Node, Sprite } from 'cc';
import type { Order } from '../../domain/order/order';
import type { ContainerKind } from '../../domain/config/types';
import { CARD, CARD_CHIP, cardCenter } from './layout';
import { createUiNode, fitLabel, labelAt, showSprite, spriteAt } from './widgets';
import { ui } from '../i18n/ui';
import { PX, sn, snSize } from '../pixel/px';
import { BONE, INK, mix, shade } from '../pixel/palette';
import { PixelText, colorOf } from '../pixel/font';
import { EDGE, ROLE, SURFACE, TEXT_COLOR, TEXT_SIZE } from '../pixel/theme';
import { SPRITE_SIZE, customerFrame, dishFrame } from '../pixel/sprites';

export interface DishCardStep {
    id: string;
    name: string;
    ready: boolean;
}

export interface DishCardInfo {
    name: string;
    container: ContainerKind;
    containerName: string;
    steps: readonly DishCardStep[];
}

/** 每张卡占 5 个中文标签：菜名 / 容器 / 三味小料中的一个。 */
const LABELS_PER_CARD = 5;
const MAX_STEPS = 3;

/**
 * 出餐票区。
 *
 * 视觉层级：这一块是 L3 信息面 —— 全场最该被读到的内容，所以它靠「底比背景亮一档 +
 * 一道亮顶边 + 一道暗底边」抬起来，而**边框一律中性钢色**。
 *
 * 早先每张票配一个霓虹色（青 / 洋红 / 琥珀），结果三张票互相打架、还和「焦掉的红」
 * 「完成率的绿」撞色。现在颜色只表达状态：
 *   青 == 还能操作，柠绿 == 这一味备好了，琥珀 → 红 == 耐心见底。
 */
export class OrderCards {
    private readonly graphics: Graphics;
    private readonly labels: Label[] = [];
    private readonly sprites: Sprite[] = [];
    private readonly times: PixelText[] = [];
    private readonly dishSprites: Sprite[] = [];

    constructor(private readonly host: Node) {
        this.graphics = createUiNode(host, 'CardGraphics').addComponent(Graphics);
        for (let i = 0; i < CARD.maxCount; i++) {
            this.times.push(new PixelText(host, `CardTime_${i}`, 'right', 2, BONE));
        }
    }

    render(
        orders: readonly Order[],
        info: (dishId: string) => DishCardInfo | null,
        patienceOf: (dishId: string) => number,
        elapsed = 0,
    ): void {
        const g = this.graphics;
        g.clear();

        const visible = orders.slice(0, CARD.maxCount);
        if (visible.length === 0) {
            const hint = labelAt(this.host, this.labels, 0, 'CardLabel', TEXT_SIZE.body);
            hint.string = ui('ui.world.waiting');
            hint.fontSize = sn(TEXT_SIZE.body);
            hint.lineHeight = sn(TEXT_SIZE.body) + PX;
            hint.color = colorOf(TEXT_COLOR.tertiary);
            hint.node.setPosition(0, CARD.y, 0);
            hint.node.active = true;
            for (let i = 1; i < this.labels.length; i++) this.labels[i].node.active = false;
            for (const sprite of this.sprites) sprite.node.active = false;
            for (const sprite of this.dishSprites) sprite.node.active = false;
            for (const time of this.times) time.node.active = false;
            // 空位画三条细占位框，让「只有三格」这件事看得出来
            for (let i = 0; i < CARD.maxCount; i++) {
                const center = cardCenter(i, CARD.maxCount);
                g.lineWidth = PX;
                g.strokeColor = colorOf(EDGE.quiet, 120);
                g.rect(center.x - CARD.width / 2, center.y - CARD.height / 2, CARD.width, CARD.height);
                g.stroke();
            }
            return;
        }

        let spriteIndex = 0;
        let dishIndex = 0;
        visible.forEach((order, i) => {
            const center = cardCenter(i, visible.length);
            const left = center.x - CARD.width / 2;
            const bottom = center.y - CARD.height / 2;
            const dish = info(order.dishId);
            const total = patienceOf(order.dishId);
            const ratio = total > 0 ? Math.min(1, order.patienceRemaining / total) : 0;
            const urgent = ratio < 0.28;
            const blink = urgent && Math.floor(elapsed * 4) % 2 === 0;

            this.drawTicket(g, left, bottom, ratio, urgent, blink);

            // 顾客头像（情绪跟着耐心走）
            const face = spriteAt(this.host, this.sprites, spriteIndex++, 'CardFace');
            showSprite(
                face,
                customerFrame(order.mood),
                SPRITE_SIZE.customer.w * PX * 0.58,
                SPRITE_SIZE.customer.h * PX * 0.58,
                left + PX * 6,
                center.y + PX * 8,
            );

            // 成品缩略图：先看清「要做出什么」
            const dishSprite = spriteAt(this.host, this.dishSprites, dishIndex++, 'CardDish');
            showSprite(
                dishSprite,
                dishFrame(order.dishId),
                SPRITE_SIZE.dish.w * PX * 0.58,
                SPRITE_SIZE.dish.h * PX * 0.58,
                center.x + CARD.width / 2 - PX * 7,
                center.y + PX * 8,
            );

            const base = i * LABELS_PER_CARD;
            // 菜名：这一张票的标题，全场字号第二大的东西
            const name = labelAt(this.host, this.labels, base, 'CardLabel', TEXT_SIZE.title);
            name.string = dish ? dish.name : order.dishId;
            name.fontSize = sn(TEXT_SIZE.title);
            name.lineHeight = sn(TEXT_SIZE.title) + PX;
            name.color = colorOf(TEXT_COLOR.primary);
            name.horizontalAlign = Label.HorizontalAlign.LEFT;
            fitLabel(name, 150, TEXT_SIZE.title);
            name.node.setPosition(left + PX * 14 + 62, center.y + PX * 8, 0);
            name.node.active = true;

            // 组合行
            this.drawCombo(g, center.x, center.y, dish, base);

            // 剩余秒数：像素点阵，右边贴齐
            const time = this.times[i % this.times.length];
            time.node.active = true;
            time.set(`${Math.ceil(order.patienceRemaining)}s`);
            time.color = ratio > 0.5 ? TEXT_COLOR.secondary : ratio > 0.25 ? ROLE.warn : ROLE.danger;
            time.setPosition(center.x + CARD.width / 2 - PX * 5, bottom + PX * 9);
        });

        for (let i = visible.length * LABELS_PER_CARD; i < this.labels.length; i++) this.labels[i].node.active = false;
        for (let i = spriteIndex; i < this.sprites.length; i++) this.sprites[i].node.active = false;
        for (let i = dishIndex; i < this.dishSprites.length; i++) this.dishSprites[i].node.active = false;
        for (let i = visible.length; i < this.times.length; i++) this.times[i].node.active = false;
    }

    /** 票面本体：切角深底 + 中性描边 + 亮顶边 / 暗底边 + 底部耐心条，紧急时只让描边闪。 */
    private drawTicket(g: Graphics, left: number, bottom: number, ratio: number, urgent: boolean, blink: boolean): void {
        const w = CARD.width;
        const h = CARD.height;

        // 投影：右下各退 1 格，把票「贴」在墙上而不是浮在字上
        g.fillColor = colorOf(INK, 170);
        g.rect(sn(left + PX), sn(bottom - PX), snSize(w), snSize(h));
        g.fill();

        g.fillColor = colorOf(SURFACE.card, 246);
        g.rect(sn(left), sn(bottom), snSize(w), snSize(h));
        g.fill();

        // 亮顶边 + 暗底边：像素版的「抬起来」
        g.fillColor = colorOf(EDGE.bright, 200);
        g.rect(sn(left + PX), sn(bottom + h - PX), snSize(w - PX * 2), PX);
        g.fill();
        g.fillColor = colorOf(shade(SURFACE.card, -0.55));
        g.rect(sn(left + PX), sn(bottom), snSize(w - PX * 2), PX);
        g.fill();

        // 描边：常亮是中性钢色；耐心见底时整圈转红并闪烁
        g.lineWidth = PX;
        if (urgent) {
            g.strokeColor = colorOf(ROLE.danger, blink ? 255 : 110);
        } else {
            g.strokeColor = colorOf(EDGE.normal);
        }
        g.rect(sn(left), sn(bottom), snSize(w), snSize(h));
        g.stroke();

        // 左侧齿孔：像从打印机撕下来的票
        g.fillColor = colorOf(INK, 220);
        for (let y = bottom + PX * 7; y < bottom + h - PX * 4; y += PX * 3) {
            g.rect(sn(left - PX), sn(y), PX, PX);
        }
        g.fill();

        // 底部耐心条：底槽压暗，填充色就是状态色（柠 → 琥珀 → 红）
        const barW = w - PX * 6;
        const barX = left + PX * 3;
        const barY = bottom + PX * 3;
        g.fillColor = colorOf(mix(INK, EDGE.normal, 0.28));
        g.rect(sn(barX), sn(barY), snSize(barW), PX * 2);
        g.fill();
        const filled = Math.round(barW * Math.max(0, Math.min(1, ratio)));
        g.fillColor = colorOf(ratio > 0.5 ? ROLE.ready : ratio > 0.25 ? ROLE.warn : ROLE.danger);
        for (let px = 0; px < filled; px += PX * 2) {
            g.rect(sn(barX) + px, sn(barY), Math.min(PX, filled - px), PX * 2);
        }
        g.fill();
    }

    /** 组合行：容器块 + 每一味小料块（备好了亮绿），按配方顺序排。 */
    private drawCombo(g: Graphics, cx: number, cy: number, dish: DishCardInfo | null, labelBase: number): void {
        const rowY = cy - PX * 4;
        const chipW = CARD_CHIP.width;
        const chipH = CARD_CHIP.height;
        const startX = cx - CARD.width / 2 + CARD_CHIP.left + chipW / 2;
        const containerX = startX;

        this.drawChip(g, containerX, rowY, chipW, chipH, 'idle', false);

        const containerLabel = labelAt(this.host, this.labels, labelBase + 1, 'CardLabel', TEXT_SIZE.caption);
        containerLabel.string = dish ? dish.containerName : '';
        containerLabel.fontSize = sn(TEXT_SIZE.caption);
        containerLabel.lineHeight = sn(TEXT_SIZE.caption) + PX;
        containerLabel.color = colorOf(TEXT_COLOR.secondary);
        containerLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
        fitLabel(containerLabel, chipW - PX, TEXT_SIZE.caption);
        containerLabel.node.setPosition(containerX, sn(rowY), 0);
        containerLabel.node.active = dish !== null;

        if (!dish) {
            for (let i = 2; i < LABELS_PER_CARD; i++) this.labels[labelBase + i].node.active = false;
            return;
        }

        for (let s = 0; s < MAX_STEPS; s++) {
            const label = labelAt(this.host, this.labels, labelBase + 2 + s, 'CardLabel', TEXT_SIZE.caption);
            const step = dish.steps[s];
            if (!step) {
                label.node.active = false;
                continue;
            }
            const x = startX + (s + 1) * (chipW + CARD_CHIP.gap);
            const ready = step.ready;
            this.drawChip(g, x, rowY, chipW, chipH, ready ? 'ready' : 'idle', ready);
            // 备好了：左上角一个小勾
            if (ready) {
                g.fillColor = colorOf(ROLE.ready);
                g.rect(sn(x - chipW / 2 + PX), sn(rowY + chipH / 2 - PX * 2), PX, PX);
                g.fill();
            }

            label.string = step.name;
            label.fontSize = sn(TEXT_SIZE.caption);
            label.lineHeight = sn(TEXT_SIZE.caption) + PX;
            label.color = colorOf(ready ? ROLE.ready : TEXT_COLOR.secondary);
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            fitLabel(label, chipW - PX * 2, TEXT_SIZE.caption);
            label.node.setPosition(x, sn(rowY), 0);
            label.node.active = true;
        }
    }

    /** 票内小格：底比票面亮一档，只靠「有没有备好」改变描边与字色。 */
    private drawChip(g: Graphics, cx: number, cy: number, w: number, h: number, state: 'idle' | 'ready', checkMark: boolean): void {
        const left = sn(cx - w / 2);
        const bottom = sn(cy - h / 2);
        g.fillColor = colorOf(state === 'ready' ? mix(ROLE.readyDim, INK, 0.62) : SURFACE.cardChip);
        g.rect(left, bottom, snSize(w), snSize(h));
        g.fill();
        g.lineWidth = PX;
        g.strokeColor = colorOf(state === 'ready' ? ROLE.ready : EDGE.quiet);
        g.rect(left, bottom, snSize(w), snSize(h));
        g.stroke();
        if (checkMark) {
            g.fillColor = colorOf(mix(EDGE.bright, INK, 0.4));
            g.rect(left, bottom + snSize(h) - PX, snSize(w), PX);
            g.fill();
        }
    }
}
