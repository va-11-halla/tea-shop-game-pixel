import { Graphics, Label, Node } from 'cc';
import { MODAL, modalButtonAt, modalButtonCenters, modalButtonWidth } from '../world/layout';
import { PANEL_STYLES, createLabel, createUiNode, drawHatch, drawPanel, fitLabel, labelAt } from '../world/widgets';
import { PX, sn, snSize } from '../pixel/px';
import { AMBER, AMBER_DIM, BONE, CYAN, INK, LINE, LINE_HI, WHITE, mix } from '../pixel/palette';
import { colorOf } from '../pixel/font';

export interface ModalButton {
    id: string;
    label: string;
}

export interface ModalContent {
    title: string;
    lines: string[];
    buttons: ModalButton[];
}

/**
 * 通用居中弹窗（开场目标 / 暂停）。
 *
 * 像素版的样式：切角铁皮面板 + 顶部霓虹标题条 + 底部两颗厚按钮。
 * 遮罩压到 82% 黑，让后面的霓虹还留一点点余光。
 */
export class ModalPanel {
    private readonly layer: Node;
    private readonly graphics: Graphics;
    private readonly titleLabel: Label;
    private readonly lineLabels: Label[] = [];
    private readonly buttonLabels: Label[] = [];
    private buttons: ModalButton[] = [];
    private shown = false;

    constructor(parent: Node, name: string) {
        this.layer = createUiNode(parent, name);
        this.graphics = createUiNode(this.layer, `${name}Graphics`).addComponent(Graphics);
        this.titleLabel = createLabel(this.layer, `${name}Title`, 0, MODAL.height / 2 - 86, 36);
        this.titleLabel.color = colorOf(AMBER);
        this.layer.active = false;
    }

    get isVisible(): boolean {
        return this.shown;
    }

    show(content: ModalContent): void {
        this.shown = true;
        this.buttons = content.buttons;
        this.layer.active = true;
        const parent = this.layer.parent;
        if (parent) this.layer.setSiblingIndex(parent.children.length - 1);

        this.titleLabel.string = content.title;
        this.titleLabel.fontSize = 36;
        this.titleLabel.lineHeight = 42;

        content.lines.forEach((line, i) => {
            const label = labelAt(this.layer, this.lineLabels, i, 'ModalLine', 24);
            label.string = line;
            label.fontSize = 24;
            label.lineHeight = 32;
            label.color = colorOf(mix(BONE, INK, 0.1));
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            fitLabel(label, MODAL.width - MODAL.padding * 3, 24);
            label.node.setPosition(0, MODAL.height / 2 - 150 - i * 46, 0);
            label.node.active = true;
        });
        for (let i = content.lines.length; i < this.lineLabels.length; i++) this.lineLabels[i].node.active = false;

        const centers = modalButtonCenters(content.buttons.length);
        content.buttons.forEach((button, i) => {
            const label = labelAt(this.layer, this.buttonLabels, i, 'ModalButton', 24);
            label.string = button.label;
            label.fontSize = 24;
            label.lineHeight = 30;
            label.color = colorOf(i === 0 ? [30, 22, 12] : BONE);
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            fitLabel(label, modalButtonWidth(content.buttons.length) - PX * 4, 24);
            label.node.setPosition(centers[i].x, centers[i].y, 0);
            label.node.active = true;
        });
        for (let i = content.buttons.length; i < this.buttonLabels.length; i++) this.buttonLabels[i].node.active = false;

        this.redraw(content.buttons.length);
    }

    hide(): void {
        this.shown = false;
        this.layer.active = false;
    }

    hitButton(x: number, y: number): string | null {
        if (!this.shown) return null;
        const index = modalButtonAt(x, y, this.buttons.length);
        return index < 0 ? null : this.buttons[index].id;
    }

    private redraw(buttonCount: number): void {
        const g = this.graphics;
        g.clear();

        g.fillColor = colorOf([2, 3, 8], 210);
        g.rect(-540, -960, 1080, 1920);
        g.fill();

        const w = MODAL.width;
        const h = MODAL.height;
        drawPanel(g, -w / 2, h / 2, w, h, PANEL_STYLES.modal);
        // 标题条
        g.fillColor = colorOf(mix(AMBER_DIM, INK, 0.35));
        g.rect(sn(-w / 2 + PX * 2), sn(h / 2 - PX * 6), snSize(w - PX * 4), snSize(PX * 4));
        g.fill();
        g.fillColor = colorOf(AMBER, 210);
        for (let x = -w / 2 + PX * 4; x < w / 2 - PX * 3; x += PX * 4) {
            g.rect(sn(x), sn(h / 2 - PX * 3), PX, PX);
        }
        g.fill();
        // 内框虚线
        g.lineWidth = PX;
        g.strokeColor = colorOf(mix(LINE, INK, 0.4), 180);
        g.rect(sn(-w / 2 + PX * 3), sn(-h / 2 + PX * 3), snSize(w - PX * 6), snSize(h - PX * 6));
        g.stroke();

        // 按钮
        const width = modalButtonWidth(buttonCount);
        modalButtonCenters(buttonCount).forEach((center, i) => {
            const primary = i === 0;
            const left = sn(center.x - width / 2);
            const bottom = sn(center.y - MODAL.buttonHeight / 2);
            const bw = snSize(width);
            const bh = snSize(MODAL.buttonHeight);
            g.fillColor = colorOf(primary ? AMBER_DIM : mix([44, 48, 72], INK, 0.15));
            g.rect(left, bottom, bw, bh);
            g.fill();
            g.lineWidth = PX;
            g.strokeColor = colorOf(primary ? AMBER : mix(LINE, INK, 0.15));
            g.rect(left, bottom, bw, bh);
            g.stroke();
            g.strokeColor = colorOf(primary ? mix(AMBER, WHITE, 0.5) : mix(LINE_HI, INK, 0.2));
            g.moveTo(left + PX, bottom + bh - PX);
            g.lineTo(left + bw - PX, bottom + bh - PX);
            g.stroke();
            if (!primary) drawHatch(g, left + PX, bottom + bh - PX, bw - PX * 2, bh - PX * 2, CYAN, 26);
        });
    }
}
