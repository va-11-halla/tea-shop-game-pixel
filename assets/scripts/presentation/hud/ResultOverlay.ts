import { _decorator, Color, Component, Graphics, Label, Layers, Node, Sprite, UITransform } from 'cc';
import { ui } from '../i18n/ui';
import { PX, sn, snSize } from '../pixel/px';
import { AMBER, AMBER_DIM, BONE, GREEN, INK, LINE, RED, RED_DIM, WHITE, mix, type RGB } from '../pixel/palette';
import { colorOf } from '../pixel/font';
import { SPRITE_SIZE, iconFrame } from '../pixel/sprites';
import { PANEL_STYLES, fitLabel, showSprite } from '../world/widgets';
import { drawPanel } from '../world/widgets';

const { ccclass } = _decorator;

export type ResultReason = 'win' | 'lose_target_missed' | 'lose_belt_deadlock';

export interface ResultInfo {
    earned: number;
    target: number;
    missed: number;
    levelName: string;
    levelNumber: number;
    hasNext: boolean;
    revivePrice?: number;
    reward?: { base: number; multiplier: number; total: number };
}

const PANEL = { width: 760, height: 600 };
const BUTTON = { width: 420, height: 96, y: -196 };
const REVIVE_BUTTON = { width: 420, height: 84, y: -82 };
const ENTER_SECONDS = 0.22;
const ENTER_FROM_SCALE = 0.9;

const TITLE_KEYS: Record<ResultReason, string> = {
    win: 'ui.result.title.win',
    lose_target_missed: 'ui.result.title.lose_target_missed',
    lose_belt_deadlock: 'ui.result.title.lose_belt_deadlock',
};

const SUBTITLE_KEYS: Record<ResultReason, string> = {
    win: 'ui.result.sub.win',
    lose_target_missed: 'ui.result.sub.lose_target_missed',
    lose_belt_deadlock: 'ui.result.sub.lose_belt_deadlock',
};

/**
 * 关卡结算面板（像素版）。
 *
 * 一块带切角的铁皮告示牌：胜利时琥珀色霓虹、失败时暗红；顶部一枚像素“图章”图标，
 * 中间是收入 / 目标，失败时多一颗复活按钮。显示 / 隐藏仍由 WorldView 按关卡状态调度。
 */
@ccclass('ResultOverlay')
export class ResultOverlay extends Component {
    private layer: Node | null = null;
    private graphics: Graphics | null = null;
    private stamp: Sprite | null = null;
    private titleLabel: Label | null = null;
    private subtitleLabel: Label | null = null;
    private detailLabel: Label | null = null;
    private missedLabel: Label | null = null;
    private wheelLabel: Label | null = null;
    private buttonLabel: Label | null = null;
    private reviveLabel: Label | null = null;
    private shown = false;
    private currentReason: ResultReason = 'win';
    private enterElapsed = ENTER_SECONDS;

    get isVisible(): boolean {
        return this.shown;
    }

    init(): void {
        if (this.layer) return;
        const layer = new Node('ResultLayer');
        layer.layer = Layers.Enum.UI_2D;
        layer.addComponent(UITransform);
        this.node.addChild(layer);
        this.layer = layer;

        const graphicsNode = new Node('ResultGraphics');
        graphicsNode.layer = Layers.Enum.UI_2D;
        graphicsNode.addComponent(UITransform);
        layer.addChild(graphicsNode);
        this.graphics = graphicsNode.addComponent(Graphics);

        const stampNode = new Node('ResultStamp');
        stampNode.layer = Layers.Enum.UI_2D;
        stampNode.addComponent(UITransform);
        layer.addChild(stampNode);
        this.stamp = stampNode.addComponent(Sprite);
        this.stamp.sizeMode = Sprite.SizeMode.CUSTOM;
        this.stamp.trim = false;

        this.titleLabel = this.makeLabel(layer, 'ResultTitle', 0, 196, 48, AMBER);
        this.subtitleLabel = this.makeLabel(layer, 'ResultSubtitle', 0, 136, 24, mix(BONE, INK, 0.2));
        this.wheelLabel = this.makeLabel(layer, 'ResultWheel', 0, 88, 24, AMBER);
        this.detailLabel = this.makeLabel(layer, 'ResultDetail', 0, 32, 30, BONE);
        this.missedLabel = this.makeLabel(layer, 'ResultMissed', 0, -16, 18, RED);
        this.reviveLabel = this.makeLabel(layer, 'ResultRevive', 0, REVIVE_BUTTON.y, 24, [20, 30, 22]);
        this.buttonLabel = this.makeLabel(layer, 'ResultButton', 0, BUTTON.y, 30, [20, 14, 8]);

        layer.active = false;
        this.shown = false;
    }

    override update(deltaSeconds: number): void {
        if (!this.shown || !this.layer || this.enterElapsed >= ENTER_SECONDS) return;
        this.enterElapsed = Math.min(ENTER_SECONDS, this.enterElapsed + deltaSeconds);
        const t = this.enterElapsed / ENTER_SECONDS;
        const eased = 1 - (1 - t) * (1 - t);
        const scale = ENTER_FROM_SCALE + (1 - ENTER_FROM_SCALE) * eased;
        this.layer.setScale(scale, scale, 1);
    }

    show(reason: ResultReason, info: ResultInfo): void {
        if (!this.layer) return;
        this.layer.active = true;
        this.shown = true;
        this.currentReason = reason;
        const parent = this.layer.parent;
        if (parent) this.layer.setSiblingIndex(parent.children.length - 1);
        this.enterElapsed = 0;
        this.layer.setScale(ENTER_FROM_SCALE, ENTER_FROM_SCALE, 1);

        const won = reason === 'win';
        const finishedAll = won && !info.hasNext;

        if (this.titleLabel) {
            this.titleLabel.string = finishedAll ? ui('ui.result.title.finished') : ui(TITLE_KEYS[reason]);
            this.titleLabel.color = colorOf(won ? AMBER : [214, 186, 172]);
        }
        if (this.subtitleLabel) {
            const level = ui('ui.result.level', { number: info.levelNumber, name: info.levelName });
            this.subtitleLabel.string = `${level}　${finishedAll ? ui('ui.result.sub.finished') : ui(SUBTITLE_KEYS[reason])}`;
            fitLabel(this.subtitleLabel, PANEL.width - PX * 16, 24);
        }
        if (this.detailLabel) this.detailLabel.string = ui('ui.result.detail', { earned: info.earned, target: info.target });
        if (this.missedLabel) {
            this.missedLabel.node.active = info.missed > 0;
            if (info.missed > 0) this.missedLabel.string = ui('ui.result.missed', { count: info.missed });
        }
        if (this.wheelLabel) {
            const showWheel = won && info.reward !== undefined;
            this.wheelLabel.node.active = showWheel;
            if (showWheel && info.reward) {
                this.wheelLabel.string = ui('ui.result.wheel', { multiplier: info.reward.multiplier, total: info.reward.total });
            }
        }
        if (this.reviveLabel) {
            const showRevive = !won && info.revivePrice !== undefined;
            this.reviveLabel.node.active = showRevive;
            if (showRevive) this.reviveLabel.string = ui('ui.result.revive', { price: info.revivePrice ?? 0 });
        }
        if (this.buttonLabel) {
            this.buttonLabel.string = won
                ? ui(finishedAll ? 'ui.result.button_home' : 'ui.result.button_next')
                : ui('ui.result.button_retry');
        }

        if (this.stamp) {
            showSprite(
                this.stamp,
                iconFrame(won ? 'star' : 'skull'),
                SPRITE_SIZE.icon.w * PX * 2.4,
                SPRITE_SIZE.icon.h * PX * 2.4,
                0,
                sn(PANEL.height / 2 - PX * 4),
            );
        }
        this.redraw(won, !won);
    }

    hide(): void {
        this.shown = false;
        if (this.layer) this.layer.active = false;
    }

    isActionButton(x: number, y: number): boolean {
        if (!this.shown) return false;
        return Math.abs(x) <= BUTTON.width / 2 && Math.abs(y - BUTTON.y) <= BUTTON.height / 2;
    }

    isReviveButton(x: number, y: number): boolean {
        if (!this.shown || this.currentReason === 'win') return false;
        return Math.abs(x) <= REVIVE_BUTTON.width / 2 && Math.abs(y - REVIVE_BUTTON.y) <= REVIVE_BUTTON.height / 2;
    }

    private redraw(win: boolean, showRevive: boolean): void {
        const g = this.graphics;
        if (!g) return;
        g.clear();

        g.fillColor = colorOf([2, 3, 8], 216);
        g.rect(-540, -960, 1080, 1920);
        g.fill();

        const w = PANEL.width;
        const h = PANEL.height;
        const accent = win ? AMBER : RED_DIM;
        drawPanel(g, -w / 2, h / 2, w, h, { ...PANEL_STYLES.modal, border: accent, hi: mix(accent, WHITE, 0.4) });

        // 顶部霓虹条
        g.fillColor = colorOf(accent, 210);
        g.rect(sn(-w / 2 + PX * 2), sn(h / 2 - PX * 5), snSize(w - PX * 4), PX * 2);
        g.fill();
        for (let x = -w / 2 + PX * 5; x < w / 2 - PX * 4; x += PX * 5) {
            g.rect(sn(x), sn(h / 2 - PX * 8), PX, PX);
        }
        g.fill();

        // 分隔线
        g.lineWidth = PX;
        g.strokeColor = colorOf(mix(LINE, INK, 0.35), 200);
        g.moveTo(sn(-w / 2 + PX * 5), sn(4));
        g.lineTo(sn(w / 2 - PX * 5), sn(4));
        g.stroke();

        // 主按钮
        this.drawButton(g, 0, BUTTON.y, BUTTON.width, BUTTON.height, win ? AMBER : [120, 116, 132], win ? AMBER_DIM : [64, 60, 74]);
        if (showRevive) {
            this.drawButton(g, 0, REVIVE_BUTTON.y, REVIVE_BUTTON.width, REVIVE_BUTTON.height, GREEN, [40, 92, 60]);
        }
    }

    private drawButton(g: Graphics, cx: number, cy: number, w: number, h: number, border: RGB, fill: RGB): void {
        const left = sn(cx - w / 2);
        const bottom = sn(cy - h / 2);
        g.fillColor = colorOf(fill);
        g.rect(left, bottom, snSize(w), snSize(h));
        g.fill();
        g.lineWidth = PX;
        g.strokeColor = colorOf(border);
        g.rect(left, bottom, snSize(w), snSize(h));
        g.stroke();
        g.strokeColor = colorOf(mix(border, WHITE, 0.55));
        g.moveTo(left + PX, bottom + snSize(h) - PX);
        g.lineTo(left + snSize(w) - PX, bottom + snSize(h) - PX);
        g.stroke();
        g.strokeColor = colorOf(mix(fill, INK, 0.5));
        g.moveTo(left + PX, bottom + PX);
        g.lineTo(left + snSize(w) - PX, bottom + PX);
        g.stroke();
    }

    private makeLabel(parent: Node, name: string, x: number, y: number, fontSize: number, rgb: RGB): Label {
        const node = new Node(name);
        node.layer = Layers.Enum.UI_2D;
        node.addComponent(UITransform);
        parent.addChild(node);
        node.setPosition(x, y, 0);
        const label = node.addComponent(Label);
        label.fontSize = fontSize;
        label.lineHeight = fontSize + PX * 2;
        label.color = new Color(rgb[0], rgb[1], rgb[2], 255);
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.NONE;
        return label;
    }
}
