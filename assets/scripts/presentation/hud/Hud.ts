import { _decorator, Color, Component, Graphics, Label, Sprite } from 'cc';
import { formatSeconds } from '../../core/utils/format';
import { ui } from '../i18n/ui';
import { HUD, PAUSE_BUTTON } from '../world/layout';
import { createUiNode, fitLabel, showSprite, spriteAt } from '../world/widgets';
import { PX, sn } from '../pixel/px';
import { AMBER, BONE, CYAN, INK, RED, mix } from '../pixel/palette';
import { PixelText, colorOf } from '../pixel/font';
import { SPRITE_SIZE, iconFrame } from '../pixel/sprites';

const { ccclass, property } = _decorator;

/** 扣分时数字闪一下的时长。 */
const FLASH_SECONDS = 0.6;

/**
 * 顶部状态条（像素版）。
 *
 * 场景里原本挂了四只 Label，现在改造成「关卡名 + 目标」两行小字，
 * 金额与倒计时换成点阵字（PixelText），配金币 / 时钟图标和一颗暂停按钮。
 * 数值仍然由 MainScene 每帧推送，这里只负责画。
 */
@ccclass('Hud')
export class Hud extends Component {
    @property(Label)
    moneyLabel: Label | null = null;

    @property(Label)
    targetLabel: Label | null = null;

    @property(Label)
    cupLabel: Label | null = null;

    @property(Label)
    timeLabel: Label | null = null;

    private money: PixelText | null = null;
    private time: PixelText | null = null;
    private coin: Sprite | null = null;
    private clock: Sprite | null = null;
    private pauseSprite: Sprite | null = null;
    private iconSprites: Sprite[] = [];
    private located = false;
    private flashTimer = 0;

    override start(): void {
        this.locateSceneLabels();
        this.money = new PixelText(this.node, 'MoneyPixel', 'left', 2, CYAN);
        this.money.setPosition(sn(HUD.moneyX), sn(HUD.y));
        this.time = new PixelText(this.node, 'TimePixel', 'right', 2, BONE);
        this.time.setPosition(sn(HUD.timeX), sn(HUD.y));

        const host = createUiNode(this.node, 'HudIcons');
        this.coin = spriteAt(host, this.iconSprites, 0, 'CoinIcon');
        this.clock = spriteAt(host, this.iconSprites, 1, 'ClockIcon');
        showSprite(
            this.coin,
            iconFrame('coin'),
            SPRITE_SIZE.icon.w * PX * 1.15,
            SPRITE_SIZE.icon.h * PX * 1.15,
            sn(HUD.coinX),
            sn(HUD.y),
        );
        showSprite(
            this.clock,
            iconFrame('clock'),
            SPRITE_SIZE.icon.w * PX * 1.15,
            SPRITE_SIZE.icon.h * PX * 1.15,
            sn(HUD.clockX - PX * 4),
            sn(HUD.y),
        );

        this.drawPause();
    }

    /** 场景里的四只 Label 重新排到像素网格上：关掉两只，留两只做中文小字。 */
    private locateSceneLabels(): void {
        if (this.located) return;
        this.located = true;
        if (this.cupLabel) this.cupLabel.node.active = false;
        if (this.timeLabel) this.timeLabel.node.active = false;

        if (this.moneyLabel) {
            this.moneyLabel.string = '';
            this.moneyLabel.node.setPosition(sn(-300), sn(900), 0);
            this.moneyLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
            fitLabel(this.moneyLabel, 420, 18);
            this.moneyLabel.color = colorOf(AMBER);
        }
        if (this.targetLabel) {
            this.targetLabel.node.setPosition(sn(200), sn(900), 0);
            this.targetLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
            fitLabel(this.targetLabel, 380, 18);
            this.targetLabel.color = colorOf(BONE);
        }
    }

    override update(deltaSeconds: number): void {
        if (this.flashTimer <= 0) return;
        this.flashTimer -= deltaSeconds;
        if (!this.money) return;
        this.money.color = this.flashTimer > 0 ? RED : CYAN;
    }

    setMoney(amount: number): void {
        this.money?.set(`${amount}`);
    }

    setTarget(amount: number, levelName?: string): void {
        if (this.moneyLabel) this.moneyLabel.string = levelName ?? '';
        if (this.targetLabel) {
            this.targetLabel.string = levelName ? ui('ui.hud.target', { name: levelName, amount }) : ui('ui.hud.target_only', { amount });
        }
    }

    setContainerHint(): void {
        // 容器是否可用由吧台那两只槽位直接表达，顶部不再重复提示。
    }

    setRemainingSeconds(seconds: number): void {
        const text = formatSeconds(seconds);
        // 倒计时越长越暖，快没了变红 —— 比纯数字更有压力感。
        this.time?.set(text);
        if (this.time) this.time.color = seconds <= 8 ? RED : seconds <= 18 ? AMBER : BONE;
    }

    flashMoney(): void {
        this.flashTimer = FLASH_SECONDS;
        if (this.money) this.money.color = RED;
    }

    /** 暂停按钮：像素小方框 + 两根竖条。 */
    private drawPause(): void {
        const g = createUiNode(this.node, 'PauseGraphics').addComponent(Graphics);
        const { x, y, width, height } = PAUSE_BUTTON;
        g.fillColor = colorOf(mix([28, 34, 58], INK, 0.2));
        g.rect(sn(x - width / 2), sn(y - height / 2), sn(width), sn(height));
        g.fill();
        g.lineWidth = PX;
        g.strokeColor = colorOf(CYAN);
        g.rect(sn(x - width / 2), sn(y - height / 2), sn(width), sn(height));
        g.stroke();

        this.pauseSprite = spriteAt(this.node, this.iconSprites, 2, 'PauseIcon');
        showSprite(
            this.pauseSprite,
            iconFrame('pause'),
            SPRITE_SIZE.icon.w * PX * 0.9,
            SPRITE_SIZE.icon.h * PX * 0.9,
            sn(x),
            sn(y),
        );
    }

    /** 供世界层做「暂停按钮按下」的视觉反馈。 */
    setPaused(paused: boolean): void {
        if (!this.pauseSprite) return;
        this.pauseSprite.color = paused ? colorOf([255, 220, 140]) : Color.WHITE;
    }
}
