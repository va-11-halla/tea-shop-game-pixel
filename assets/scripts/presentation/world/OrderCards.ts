import { Graphics, Label, Node, Sprite } from 'cc';
import type { Order } from '../../domain/order/order';
import type { ContainerKind } from '../../domain/config/types';
import { CARD, CARD_CHIP, cardCenter } from './layout';
import { createUiNode, fitLabel, labelAt, showSprite, spriteAt } from './widgets';
import { ui } from '../i18n/ui';
import { PX, sn, snSize } from '../pixel/px';
import { AMBER, BONE, CYAN, DIM, GREEN, INK, LINE, PINK, RED, WHITE, mix } from '../pixel/palette';
import { PixelText, colorOf } from '../pixel/font';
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

/** 每张卡占 4 个中文标签：菜名 / 容器 / 三味小料中的一个。 */
const LABELS_PER_CARD = 5;
const MAX_STEPS = 3;

/** 三张票的霓虹主色：青 / 洋红 / 琥珀，玩家一眼能对上「哪张票在做哪份」。 */
const ACCENTS = [CYAN, PINK, AMBER] as const;

/**
 * 出餐票区。
 *
 * 像素版把「订单卡」做成一张挂在吧台上方的电子出餐票（ticket）：
 * 左侧霓虹标签条 + 顾客头像 + 菜名 + 成品缩略图 + 按顺序的几味小料 + 分段耐心条。
 * 已经备好 / 已下锅的那一味亮成绿色，跟旧版语义完全一致。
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
            this.times.push(new PixelText(host, `CardTime_${i}`, 'right', 2, AMBER));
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
            const hint = labelAt(this.host, this.labels, 0, 'CardLabel', 24);
            hint.string = ui('ui.world.waiting');
            hint.fontSize = 24;
            hint.lineHeight = 30;
            hint.color = colorOf(DIM);
            hint.node.setPosition(0, CARD.y, 0);
            hint.node.active = true;
            for (let i = 1; i < this.labels.length; i++) this.labels[i].node.active = false;
            for (const sprite of this.sprites) sprite.node.active = false;
            for (const sprite of this.dishSprites) sprite.node.active = false;
            for (const time of this.times) time.node.active = false;
            // 空位画三条虚线占位，让「只有三格」这件事看得出来
            for (let i = 0; i < CARD.maxCount; i++) {
                const center = cardCenter(i, CARD.maxCount);
                g.lineWidth = PX;
                g.strokeColor = colorOf(mix(LINE, INK, 0.45), 150);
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
            const accent = ACCENTS[i % ACCENTS.length];
            const total = patienceOf(order.dishId);
            const ratio = total > 0 ? Math.min(1, order.patienceRemaining / total) : 0;
            const urgent = ratio < 0.28;
            const blink = urgent && Math.floor(elapsed * 4) % 2 === 0;

            // 票面：深色硬纸 + 霓虹描边
            g.fillColor = colorOf(mix(INK, [20, 24, 44], 0.75), 240);
            g.rect(left, bottom, CARD.width, CARD.height);
            g.fill();
            g.lineWidth = PX;
            g.strokeColor = colorOf(blink ? WHITE : mix(accent, INK, 0.55));
            g.rect(left, bottom, CARD.width, CARD.height);
            g.stroke();
            // 顶部霓虹条
            g.fillColor = colorOf(accent, blink ? 255 : 210);
            g.rect(left + PX, bottom + CARD.height - PX * 2, CARD.width - PX * 2, PX * 2);
            g.fill();
            // 左侧齿孔（像从打印机撕下来的票）
            g.fillColor = colorOf(INK);
            for (let y = bottom + PX * 3; y < bottom + CARD.height - PX * 4; y += PX * 3) {
                g.rect(left - PX, y, PX, PX);
                g.fill();
            }
            // 底部耐心条底槽
            const barW = CARD.width - PX * 6;
            const barX = center.x - barW / 2;
            const barY = bottom + PX * 5;
            g.fillColor = colorOf(mix(INK, LINE, 0.25));
            g.rect(sn(barX), sn(barY), snSize(barW), PX * 3);
            g.fill();
            const filled = Math.round(barW * ratio);
            const barColor = ratio > 0.5 ? GREEN : ratio > 0.25 ? AMBER : RED;
            g.fillColor = colorOf(barColor);
            for (let px = 0; px < filled; px += PX * 2) {
                g.rect(sn(barX) + px, sn(barY) + PX, Math.min(PX, filled - px), PX);
            }
            g.fill();

            // 顾客头像（情绪跟着耐心走）
            const mood = order.mood;
            const face = spriteAt(this.host, this.sprites, spriteIndex++, 'CardFace');
            showSprite(
                face,
                customerFrame(mood),
                SPRITE_SIZE.customer.w * PX * 0.62,
                SPRITE_SIZE.customer.h * PX * 0.62,
                left + PX * 7,
                center.y + PX * 8,
            );

            // 成品缩略图：先看清「要做出什么」
            const dishSprite = spriteAt(this.host, this.dishSprites, dishIndex++, 'CardDish');
            showSprite(
                dishSprite,
                dishFrame(order.dishId),
                SPRITE_SIZE.dish.w * PX * 0.62,
                SPRITE_SIZE.dish.h * PX * 0.62,
                center.x + CARD.width / 2 - PX * 7,
                center.y + PX * 8,
            );

            const base = i * LABELS_PER_CARD;
            // 菜名
            const name = labelAt(this.host, this.labels, base, 'CardLabel', 24);
            name.string = dish ? dish.name : order.dishId;
            name.fontSize = 24;
            name.lineHeight = 28;
            name.color = colorOf(BONE);
            name.horizontalAlign = Label.HorizontalAlign.LEFT;
            fitLabel(name, 150, 24);
            name.node.setPosition(left + PX * 15 + 66, center.y + PX * 8, 0);
            name.node.active = true;

            // 组合行
            this.drawCombo(g, center.x, center.y, dish, base);

            // 剩余秒数：像素点阵，右边贴齐
            const time = this.times[i % this.times.length];
            time.node.active = true;
            time.set(`${Math.ceil(order.patienceRemaining)}s`);
            time.color = ratio > 0.5 ? [244, 239, 228] : ratio > 0.25 ? AMBER : RED;
            time.setPosition(center.x + CARD.width / 2 - PX * 5, bottom + PX * 9);
        });

        for (let i = visible.length * LABELS_PER_CARD; i < this.labels.length; i++) this.labels[i].node.active = false;
        for (let i = spriteIndex; i < this.sprites.length; i++) this.sprites[i].node.active = false;
        for (let i = dishIndex; i < this.dishSprites.length; i++) this.dishSprites[i].node.active = false;
        for (let i = visible.length; i < this.times.length; i++) this.times[i].node.active = false;
    }

    /** 组合行：容器块 + 每一味小料块（备好了亮绿），按配方顺序排。 */
    private drawCombo(g: Graphics, cx: number, cy: number, dish: DishCardInfo | null, labelBase: number): void {
        const rowY = cy - PX * 4;
        const chipW = CARD_CHIP.width;
        const chipH = CARD_CHIP.height;
        const startX = cx - CARD.width / 2 + CARD_CHIP.left + chipW / 2;
        const containerX = startX;

        // 容器块
        g.fillColor = colorOf(mix([58, 62, 84], INK, 0.2));
        g.rect(containerX - chipW / 2, sn(rowY - chipH / 2), chipW, chipH);
        g.fill();
        g.lineWidth = PX;
        g.strokeColor = colorOf(mix([150, 160, 186], INK, 0.15));
        g.rect(containerX - chipW / 2, sn(rowY - chipH / 2), chipW, chipH);
        g.stroke();

        const containerLabel = labelAt(this.host, this.labels, labelBase + 1, 'CardLabel', 18);
        containerLabel.string = dish ? dish.containerName : '';
        containerLabel.fontSize = 18;
        containerLabel.lineHeight = 22;
        containerLabel.color = colorOf(BONE);
        containerLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
        fitLabel(containerLabel, chipW - PX, 18);
        containerLabel.node.setPosition(containerX, sn(rowY), 0);
        containerLabel.node.active = dish !== null;

        if (!dish) {
            for (let i = 2; i < LABELS_PER_CARD; i++) this.labels[labelBase + i].node.active = false;
            return;
        }

        for (let s = 0; s < MAX_STEPS; s++) {
            const label = labelAt(this.host, this.labels, labelBase + 2 + s, 'CardLabel', 18);
            const step = dish.steps[s];
            if (!step) {
                label.node.active = false;
                continue;
            }
            const x = startX + (s + 1) * (chipW + CARD_CHIP.gap);
            const ready = step.ready;
            g.fillColor = colorOf(ready ? mix([36, 74, 54], INK, 0.15) : mix([36, 40, 60], INK, 0.1));
            g.rect(x - chipW / 2, sn(rowY - chipH / 2), chipW, chipH);
            g.fill();
            g.lineWidth = PX;
            g.strokeColor = colorOf(ready ? GREEN : LINE);
            g.rect(x - chipW / 2, sn(rowY - chipH / 2), chipW, chipH);
            g.stroke();
            // 备好了：左上角一个小勾
            if (ready) {
                g.fillColor = colorOf(GREEN);
                g.rect(x - chipW / 2 + PX, sn(rowY + chipH / 2 - PX * 2), PX, PX);
                g.fill();
            }

            label.string = step.name;
            label.fontSize = 18;
            label.lineHeight = 22;
            label.color = colorOf(ready ? [190, 255, 200] : mix(BONE, INK, 0.15));
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            fitLabel(label, chipW - PX * 2, 18);
            label.node.setPosition(x, sn(rowY), 0);
            label.node.active = true;
        }
    }
}
