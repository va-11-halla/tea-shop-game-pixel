import {
    _decorator,
    Color,
    Component,
    EventTouch,
    Graphics,
    Input,
    Label,
    Layers,
    Node,
    Sprite,
    UITransform,
    Vec3,
    input,
} from 'cc';
import { MainScene } from '../../app/scenes/MainScene';
import type { ConveyorEntry } from '../../domain/conveyor/belt';
import type { BeltItem, LevelSession } from '../../domain/level/levelSession';
import { CONTAINER_KINDS, type ContainerKind } from '../../domain/config/types';
import { ui } from '../i18n/ui';
import { ModalPanel } from '../popups/ModalPanel';
import { ResultOverlay, type ResultReason } from '../hud/ResultOverlay';
import { Sfx } from '../audio/Sfx';
import {
    BELT,
    BELT_ITEM_HIT_RADIUS,
    BIN,
    CARD,
    PORTER_HOME,
    PORT_LABEL_OFFSET,
    PORT_POINTS,
    STAGE_RADIUS,
    TICKER_Y,
    containerIndexAt,
    isBinDropHit,
    isBinHit,
    isPauseButtonHit,
    pantryIndexAt,
    powerUpIndexAt,
    setLayoutMode,
    setViewport,
    stationCenter,
    stationSlotAt,
    stationZonePoints,
    tabIndexAt,
    beltPoint,
    beltTangent,
} from './layout';
import {
    createLabel,
    createUiNode,
    drawPanel,
    fitLabel,
    labelAt,
    showSprite,
    spriteAt,
} from './widgets';
import { Workstations } from './Workstations';
import { Porter } from './porterState';
import { OrderCards, type DishCardInfo } from './OrderCards';
import { PantryBar, type PantrySlot, type PantryTab } from './PantryBar';
import { resolvePantryIndex } from './pantryPages';
import { PX, sn } from '../pixel/px';
import {
    AMBER,
    AMBER_DIM,
    BONE,
    CYAN,
    PINK,
    GREEN,
    INK,
    RED,
    STEEL_DARK,
    WHITE,
    mix,
} from '../pixel/palette';
import { EDGE, ROLE, SURFACE, TEXT_COLOR, tier } from '../pixel/theme';
import { PixelText, colorOf } from '../pixel/font';
import { CHARACTER_SIZE, SPRITE_SIZE, chibiFrame, containerFrame, dishFrame, iconFrame, ingredientFrame } from '../pixel/sprites';
import { backgroundFrame, crtOverlayFrame } from '../pixel/sceneArt';

const { ccclass, property } = _decorator;

const TOAST_SECONDS = 1.6;
const FLOAT_SECONDS = 0.9;
const MAX_FLOATS = 6;
const DANGER_FLASH_SECONDS = 0.5;
const TRANSITION_SECONDS = 0.7;

/** 传送带上的动画分格线与箭头数量：分格线 28 条（每格 2 条），箭头每格 1 个。 */
const TREAD_LINES = 28;

const TUTORIAL_KEYS = ['ui.world.tutorial_1', 'ui.world.tutorial_2', 'ui.world.tutorial_3'] as const;

const INPUT_FAIL_KEYS: Record<string, string> = {
    no_order: 'ui.world.toast_not_needed',
    input_busy: 'ui.world.toast_input_busy',
    enough_on_belt: 'ui.world.toast_enough',
    no_ingredient: 'ui.world.toast_not_needed',
    use_container_slot: 'ui.world.toast_use_container',
};

const REVIVE_FAIL_KEYS = {
    not_enough_coins: 'ui.revive.not_enough_coins',
    not_failed: 'ui.revive.not_failed',
    nothing_to_recover: 'ui.revive.nothing_to_recover',
} as const;

/**
 * 局内世界（像素版）。
 *
 * 一整套视觉重做，玩法逻辑一行没动：所有规则仍然来自 `LevelSession`，
 * 本组件只负责「把相位、槽位、订单画成像素画面」+ 接点击。
 *
 * 画面结构（自下而上）：
 * 1. 背景图（吧台 / 后墙 / 雨夜窗 / 霓虹招牌，一次性生成的点阵贴图）
 * 2. 传送带环 + 分格线 + 方向箭头 + 存取区高亮 + 中央霓虹徽标
 * 3. 带上的物品（贴图 + 小字）
 * 4. 四台机器 + 分段火候环 + 料槽
 * 5. 出餐票、底部吧台（容器 / 小料 / 页签 / 道具）、垃圾桶
 * 6. 提示 / 飘字 / 拖动幽灵 / 危险闪边
 * 7. CRT 扫描线覆盖层（压在世界上、HUD 之下）
 */
@ccclass('WorldView')
export class WorldView extends Component {
    @property(MainScene)
    mainScene: MainScene | null = null;

    @property({ tooltip: '正式场景开：等距布局 + 正式美术图' })
    formalArt = false;

    private beltGraphics: Graphics | null = null;
    private flashGraphics: Graphics | null = null;
    private dragGraphics: Graphics | null = null;
    private beltSpriteHost: Node | null = null;
    private beltLabelHost: Node | null = null;
    private beltSprites: Sprite[] = [];
    private itemLabels: Label[] = [];
    private portLabels: Label[] = [];
    private shopLabel: Label | null = null;
    private emblemHint: Label | null = null;

    private orderCards: OrderCards | null = null;
    private pantryBar: PantryBar | null = null;
    private workstations: Workstations | null = null;
    private resultOverlay: ResultOverlay | null = null;
    private introModal: ModalPanel | null = null;
    private pauseModal: ModalPanel | null = null;
    private sfx: Sfx | null = null;

    private floatLabels: Label[] = [];
    private floatTimers: number[] = [];
    private floatOrigins: Vec3[] = [];
    private hintLabel: Label | null = null;
    private toastLabel: Label | null = null;
    private tutorialLabel: Label | null = null;
    private binLabel: Label | null = null;
    private binSprite: Sprite | null = null;

    /** 环心跑堂：状态机 + 贴图。 */
    private readonly porter = new Porter(PORTER_HOME);
    private porterSprite: Sprite | null = null;
    private porterCargo: Sprite | null = null;

    private pantryTabIndex = 0;
    private dragItem: BeltItem | null = null;
    private dragPoint: Vec3 | null = null;
    private dragSprite: Sprite | null = null;

    private toastTimer = 0;
    private flashTimer = 0;
    private lastStatus = 'playing';
    private transitionTimer = 0;
    private transitionPlayed = false;
    private tutorialStep = 0;
    private elapsed = 0;

    private ensureBehindHud(): void {
        const parent = this.node.parent;
        const hud = parent ? parent.getChildByName('Hud') : null;
        if (!hud || hud === this.node) return;
        const mine = this.node.getSiblingIndex();
        const theirs = hud.getSiblingIndex();
        if (theirs < mine) this.node.setSiblingIndex(theirs);
    }

    /** 弹窗挂在场景的 Popups 节点下，才能压住 HUD。 */
    private modalHost(): Node {
        const parent = this.node.parent;
        const popups = parent ? parent.getChildByName('Popups') : null;
        return popups ?? this.node;
    }

    override onLoad(): void {
        this.ensureBehindHud();
        this.ensureSelfLayout();
        if (!this.mainScene) {
            const scene = this.node.scene;
            this.mainScene = scene ? scene.getComponentInChildren(MainScene) : null;
        }
        setLayoutMode(this.formalArt ? 'iso' : 'proto');
        setViewport(1080);

        this.createBackground();

        this.beltGraphics = createUiNode(this.node, 'BeltGraphics').addComponent(Graphics);
        this.beltSpriteHost = createUiNode(this.node, 'BeltSpriteHost');
        this.beltLabelHost = createUiNode(this.node, 'BeltLabelHost');

        this.createPortLabels();

        this.workstations = this.node.getComponent(Workstations) ?? this.node.addComponent(Workstations);
        this.workstations.init();

        this.orderCards = new OrderCards(createUiNode(this.node, 'CardsHost'));
        this.pantryBar = new PantryBar(createUiNode(this.node, 'PantryHost'));

        this.createPorter();
        this.createBin();
        this.flashGraphics = createUiNode(this.node, 'DangerFlash').addComponent(Graphics);
        this.dragGraphics = createUiNode(this.node, 'DragGhost').addComponent(Graphics);
        this.dragSprite = spriteAt(createUiNode(this.node, 'DragSprite'), [], 0, 'DragItem');

        this.createHintLabels();

        this.resultOverlay = this.node.getComponent(ResultOverlay) ?? this.node.addComponent(ResultOverlay);
        this.resultOverlay.init();
        this.introModal = new ModalPanel(this.modalHost(), 'IntroModal');
        this.pauseModal = new ModalPanel(this.modalHost(), 'PauseModal');

        this.sfx = new Sfx(this.node);
        void this.sfx.preload();

        this.createCrtOverlay();
        this.refreshStaticLabels();

        input.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
        input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        input.on(Input.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
        input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    }

    private ensureSelfLayout(): void {
        let transform = this.node.getComponent(UITransform);
        if (!transform) transform = this.node.addComponent(UITransform);
        transform.setContentSize(1080, 1920);
        this.node.layer = Layers.Enum.UI_2D;
    }

    // ---------------------------------------------------------------- 静态层

    /** 背景：整张 180×320 点阵图铺满 1080×1920。 */
    private createBackground(): void {
        const node = createUiNode(this.node, 'SceneBg');
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = backgroundFrame();
        const transform = node.getComponent(UITransform);
        if (transform) transform.setContentSize(1080, 1920);

        // 招牌文字：写进横梁中间的灯箱（art 14..32 → 世界 852..816）。
        // 层级：品牌装饰，字号与亮度都低于出餐票上的菜名，不能让店名成为最响的字。
        this.shopLabel = createLabel(this.node, 'ShopName', 0, 843, 60);
        this.shopLabel.color = colorOf(mix(ROLE.decorDim, TEXT_COLOR.primary, 0.4));
        this.shopLabel.string = ui('ui.shop.name');
        const shopSub = new PixelText(this.node, 'ShopSub', 'center', 1, mix(ROLE.decorDim, TEXT_COLOR.tertiary, 0.6));
        shopSub.set('NIGHT DESSERT BAR');
        shopSub.setPosition(sn(0), sn(792));
    }

    /** CRT 覆盖层：扫描线 + 噪点，压在世界上、HUD 下。 */
    private createCrtOverlay(): void {
        const node = createUiNode(this.node, 'CrtOverlay');
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = crtOverlayFrame();
        const transform = node.getComponent(UITransform);
        if (transform) transform.setContentSize(1080, 1920);
    }

    private createPortLabels(): void {
        const input = PORT_POINTS.input;
        const output = PORT_POINTS.output;
        // 标签往环心方向让 60px：投料口的字原本压到吧台页签，出餐口的字压到出餐票下沿
        const inputLabel = createLabel(this.beltLabelHost ?? this.node, 'PortInput', input.x, input.y + PORT_LABEL_OFFSET, 24);
        const outputLabel = createLabel(this.beltLabelHost ?? this.node, 'PortOutput', output.x, output.y - PORT_LABEL_OFFSET, 24);
        inputLabel.color = colorOf(mix(ROLE.focus, TEXT_COLOR.primary, 0.25));
        outputLabel.color = colorOf(mix(ROLE.ready, TEXT_COLOR.primary, 0.2));
        this.portLabels = [inputLabel, outputLabel];

        // 营业状态：挪到招牌横梁两端的小灯牌上（左「营业中」、右「OPEN」），环心留给跑堂
        const emblemOpen = new PixelText(this.node, 'EmblemOpen', 'center', 1, mix(PINK, TEXT_COLOR.primary, 0.35));
        emblemOpen.set('OPEN');
        emblemOpen.setPosition(sn(450), sn(822));
        this.emblemHint = createLabel(this.node, 'EmblemHint', -450, 822, 20);
        this.emblemHint.color = colorOf(mix(AMBER_DIM, TEXT_COLOR.primary, 0.35));
        this.emblemHint.string = ui('ui.shop.open');
    }

    /** 环心跑堂：一个贴图节点 + 手上那件东西的贴图节点。 */
    private createPorter(): void {
        const host = createUiNode(this.node, 'PorterHost');
        const chibi = CHARACTER_SIZE.chibi;
        this.porterSprite = spriteAt(host, [], 0, 'PorterSprite');
        showSprite(
            this.porterSprite,
            chibiFrame(0, 'idle', 0, -1),
            chibi.w * PX,
            chibi.h * PX,
            sn(PORTER_HOME.x),
            sn(PORTER_HOME.y + (chibi.h * PX) / 2),
        );
        this.porterCargo = spriteAt(host, [], 1, 'PorterCargo');
        this.porterCargo.node.active = false;
    }

    private createBin(): void {
        const host = createUiNode(this.node, 'BinHost');
        this.binSprite = spriteAt(host, [], 0, 'BinIcon');
        this.binSprite.spriteFrame = iconFrame('trash');
        const transform = this.binSprite.node.getComponent(UITransform);
        if (transform) transform.setContentSize(SPRITE_SIZE.icon.w * PX * 1.7, SPRITE_SIZE.icon.h * PX * 1.7);
        this.binSprite.node.setPosition(sn(BIN.x), sn(BIN.y), 0);
        this.binLabel = createLabel(host, 'BinLabel', BIN.x, BIN.y - 46, 12);
        this.binLabel.color = colorOf(TEXT_COLOR.tertiary);
        this.binLabel.string = ui('ui.world.bin');
    }

    private createHintLabels(): void {
        // 三条文字共用吧台台唇里的 LED 走马灯凹槽（art 302..314），一排只出一条，
        // 既把最底下那条空带填掉，也不会和上面的槽位抢地方。
        this.hintLabel = createLabel(this.node, 'HintLabel', 0, TICKER_Y, 30);
        this.hintLabel.color = colorOf(BONE);
        fitLabel(this.hintLabel, 980, 30);

        this.toastLabel = createLabel(this.node, 'ToastLabel', 0, TICKER_Y, 30);
        this.toastLabel.color = colorOf(ROLE.warn);
        this.toastLabel.node.active = false;
        fitLabel(this.toastLabel, 900, 30);

        this.tutorialLabel = createLabel(this.node, 'TutorialLabel', 0, TICKER_Y, 30);
        this.tutorialLabel.color = colorOf(mix(CYAN, WHITE, 0.35));
        this.tutorialLabel.node.active = false;
        fitLabel(this.tutorialLabel, 1000, 30);
    }

    override onDestroy(): void {
        input.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
        input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        input.off(Input.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
        input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    }

    // ---------------------------------------------------------------- 每帧

    override update(deltaSeconds: number): void {
        const dt = Math.min(deltaSeconds, 0.05);
        this.elapsed += dt;

        this.updateFloats(dt);
        this.updateToast(dt);
        this.updateTransition(dt);
        this.consumeMissedOrders();
        this.consumeServed();
        this.syncModals();
        this.drawDangerFlash(dt);

        this.drawBelt();
        this.updatePorter(dt);
        this.drawBin();
        this.drawDragGhost();
        this.orderCards?.render(
            this.session ? this.session.openOrders : [],
            (dishId) => this.dishCardInfo(dishId),
            (dishId) => this.dishPatience(dishId),
            this.elapsed,
        );
        this.drawPantry();
        this.drawHint();
        this.drawTutorial();
        this.drawTransition();
        this.workstations?.render(this.session?.stationList ?? [], this.session ? this.session.activeRoles : new Set(), this.elapsed);
        this.syncResult();
    }

    private get session(): LevelSession | null {
        return this.mainScene?.current ?? null;
    }

    // ---------------------------------------------------------------- 弹窗

    private syncModals(): void {
        const scene = this.mainScene;
        const session = this.session;
        if (!scene || !session) return;
        const intro = this.introModal;
        if (intro && !this.resultOverlay?.isVisible) {
            const shouldShowIntro = scene.needsIntro && scene.status === 'playing' && this.transitionTimer <= 0;
            if (shouldShowIntro && !intro.isVisible) {
                const menu = session.level.menu
                    .filter((id, index, all) => all.indexOf(id) === index)
                    .map((dishId) => this.dishName(dishId))
                    .join('、');
                intro.show({
                    title: scene.levelName,
                    lines: [ui('ui.intro.target', { amount: scene.targetMoney }), ui('ui.intro.menu', { menu }), ui('ui.intro.hint')],
                    buttons: [{ id: 'start', label: ui('ui.intro.start') }],
                });
            } else if (!shouldShowIntro && intro.isVisible) {
                intro.hide();
            }
        }
    }

    private openPause(): void {
        const scene = this.mainScene;
        if (!scene || !this.pauseModal) return;
        scene.pause();
        this.pauseModal.show({
            title: ui('ui.pause.title'),
            lines: [],
            buttons: [
                { id: 'resume', label: ui('ui.pause.resume') },
                { id: 'restart', label: ui('ui.pause.restart') },
            ],
        });
    }

    private updateTransition(dt: number): void {
        if (this.transitionTimer > 0) {
            this.transitionTimer = Math.max(0, this.transitionTimer - dt);
            return;
        }
        if (this.session && !this.transitionPlayed && this.lastStatus === 'playing') {
            this.transitionPlayed = true;
            this.transitionTimer = TRANSITION_SECONDS;
        }
    }

    /** 开机转场：像老 CRT 通电，一道亮线把画面从上往下刷出来。 */
    private drawTransition(): void {
        if (this.transitionTimer <= 0) return;
        const g = this.flashGraphics;
        if (!g) return;
        const progress = Math.min(1, (1 - this.transitionTimer / TRANSITION_SECONDS) * 1.15);
        const split = sn(960 * (1 - progress));
        if (split > 0) {
            g.fillColor = colorOf([2, 3, 8], 246);
            g.rect(-540, split, 1080, 960 - split);
            g.rect(-540, -960, 1080, 960 - split);
            g.fill();
            // 两条亮边：像 CRT 从中间撑开
            g.fillColor = colorOf(mix(CYAN, WHITE, 0.7), 230);
            g.rect(-540, split - PX, 1080, PX);
            g.rect(-540, -split, 1080, PX);
            g.fill();
        }
    }

    private drawTutorial(): void {
        const label = this.tutorialLabel;
        const hint = this.hintLabel;
        if (!label || !hint) return;
        const key = this.mainScene?.levelNumber === 1 ? TUTORIAL_KEYS[this.tutorialStep] : undefined;
        if (!key || this.toastTimer > 0) {
            label.node.active = false;
            hint.node.active = true;
            return;
        }
        label.string = ui(key);
        label.node.active = true;
        hint.node.active = false;
    }

    // ---------------------------------------------------------------- 点击

    private toLocal(event: EventTouch): Vec3 | null {
        const transform = this.node.getComponent(UITransform);
        if (!transform) return null;
        const touch = event.getUILocation();
        return transform.convertToNodeSpaceAR(new Vec3(touch.x, touch.y, 0));
    }

    private isModalBlocking(): boolean {
        return Boolean(this.introModal?.isVisible || this.pauseModal?.isVisible || this.resultOverlay?.isVisible);
    }

    private beltEntryAt(x: number, y: number): ConveyorEntry<BeltItem> | null {
        const session = this.session;
        if (!session) return null;
        let best: ConveyorEntry<BeltItem> | null = null;
        let bestDistance = BELT_ITEM_HIT_RADIUS;
        for (const entry of session.beltEntries) {
            const point = beltPoint(entry.phase);
            const distance = Math.hypot(x - point.x, y - point.y);
            if (distance <= bestDistance) {
                bestDistance = distance;
                best = entry;
            }
        }
        return best;
    }

    private onTouchStart(event: EventTouch): void {
        this.dragItem = null;
        this.dragPoint = null;
        if (this.isModalBlocking()) return;
        const session = this.session;
        if (!session || session.status !== 'playing' || !this.mainScene?.isRunning) return;
        const local = this.toLocal(event);
        if (!local) return;
        const entry = this.beltEntryAt(local.x, local.y);
        if (!entry) return;
        this.dragItem = entry.item;
        this.dragPoint = local;
        this.porter.followPointer(local.x, local.y - PX * 20);
    }

    private onTouchMove(event: EventTouch): void {
        if (!this.dragItem) return;
        const local = this.toLocal(event);
        if (local) {
            this.dragPoint = local;
            this.porter.followPointer(local.x, local.y - PX * 20);
        }
    }

    private onTouchCancel(): void {
        this.dragItem = null;
        this.dragPoint = null;
        this.porter.endFollow();
    }

    private onTouchEnd(event: EventTouch): void {
        const local = this.toLocal(event);
        if (!local) return;
        const scene = this.mainScene;

        const dragged = this.dragItem;
        if (dragged) {
            this.dragItem = null;
            this.dragPoint = null;
            this.porter.endFollow();
            if (!isBinDropHit(local.x, local.y)) return;
            if (scene?.discardBeltItem(dragged)) {
                this.sfx?.play('discard');
                this.toast(ui('ui.world.toast_discarded'));
            } else {
                this.toast(ui('ui.world.toast_no_finished'));
            }
            return;
        }

        if (this.introModal?.isVisible) {
            if (this.introModal.hitButton(local.x, local.y) === 'start') {
                scene?.startLevel();
                this.introModal.hide();
            }
            return;
        }
        if (this.pauseModal?.isVisible) {
            const id = this.pauseModal.hitButton(local.x, local.y);
            if (id === 'resume') {
                scene?.resume();
                this.pauseModal.hide();
                this.mainScene?.hud?.setPaused(false);
            } else if (id === 'restart') {
                this.pauseModal.hide();
                this.mainScene?.hud?.setPaused(false);
                this.clearLevelVisuals();
                scene?.restartLevel();
            }
            return;
        }
        if (this.resultOverlay?.isVisible) {
            if (this.resultOverlay.isReviveButton(local.x, local.y)) {
                const outcome = scene?.revive();
                if (outcome?.ok) {
                    this.sfx?.play('revive');
                    this.clearLevelVisuals();
                    this.toast(ui('ui.revive.ok'));
                } else if (outcome && !outcome.ok) {
                    this.toast(ui(REVIVE_FAIL_KEYS[outcome.reason]));
                }
                return;
            }
            if (this.resultOverlay.isActionButton(local.x, local.y)) this.onResultAction();
            return;
        }

        const session = this.session;
        if (!session || session.status !== 'playing' || !scene?.isRunning) return;

        if (isPauseButtonHit(local.x, local.y)) {
            this.mainScene?.hud?.setPaused(true);
            this.openPause();
            return;
        }
        if (isBinHit(local.x, local.y)) {
            if (scene.discardFromBelt()) {
                this.sfx?.play('discard');
                this.toast(ui('ui.world.toast_discarded'));
            } else {
                this.toast(ui('ui.world.toast_no_finished'));
            }
            return;
        }
        if (this.hitPowerUp(local.x, local.y)) return;
        if (this.hitPantryTab(local.x, local.y)) return;
        if (this.hitStationSlot(local.x, local.y)) return;
        if (this.hitContainer(local.x, local.y)) return;
        this.hitPantry(local.x, local.y);
    }

    private hitStationSlot(x: number, y: number): boolean {
        const hit = stationSlotAt(x, y);
        if (!hit) return false;
        const scene = this.mainScene;
        const session = this.session;
        if (!scene || !session) return true;

        const station = session.stationOf(hit.role);
        const slot = station ? station.slotAt(hit.index) : null;
        if (!slot) {
            this.toast(ui('ui.world.toast_slot_empty'));
            return true;
        }
        if (slot.state === 'ready') {
            const result = scene.collectFromStation(hit.role, hit.index);
            if (result === 'ok') {
                this.porter.gesture(stationCenter(hit.role));
                this.sfx?.play('serve');
                this.toast(ui('ui.world.toast_collected'));
            } else if (result === 'no_room') {
                this.toast(ui('ui.world.toast_belt_full'));
            } else {
                this.toast(ui('ui.world.toast_not_ready'));
            }
            return true;
        }
        if (slot.state === 'burnt') {
            if (scene.discardStationSlot(hit.role, hit.index)) {
                this.sfx?.play('discard');
                this.toast(ui('ui.world.toast_burnt_cleared'));
            }
            return true;
        }
        this.toast(ui('ui.world.toast_cooking'));
        return true;
    }

    private hitPantryTab(x: number, y: number): boolean {
        const pages = this.mainScene?.pantryPages ?? [];
        const index = tabIndexAt(x, y, pages.length);
        if (index < 0) return false;
        const page = pages[index];
        if (!page) return true;
        if (page.items.length === 0) {
            this.toast(ui('ui.pantry.empty'));
            return true;
        }
        if (index !== this.pantryTabIndex) {
            this.pantryTabIndex = index;
            this.sfx?.play('launch');
        }
        const usableInCategory = pages
            .filter((p) => p.category === page.category)
            .reduce((sum, p) => sum + p.items.filter((item) => item.usable).length, 0);
        if (usableInCategory === 0) this.toast(ui('ui.pantry.empty'));
        return true;
    }

    private hitPantry(x: number, y: number): boolean {
        const slots = this.pantrySlots();
        const index = pantryIndexAt(x, y, slots.length);
        if (index < 0) return false;
        const scene = this.mainScene;
        if (!scene) return true;
        const slot = slots[index];
        if (!slot) return true;
        if (!slot.usable) {
            this.toast(ui('ui.pantry.locked'));
            return true;
        }
        const result = scene.launchIngredient(slot.id);
        if (result.ok) {
            this.porter.gesture(PORT_POINTS.input);
            this.sfx?.play('launch');
            this.advanceTutorial();
        } else {
            this.toast(ui(INPUT_FAIL_KEYS[result.reason ?? 'no_order']));
        }
        return true;
    }

    private hitContainer(x: number, y: number): boolean {
        const index = containerIndexAt(x, y);
        if (index < 0) return false;
        const scene = this.mainScene;
        if (!scene) return true;
        const kind = CONTAINER_KINDS[index];
        if (!kind) return true;
        if (!(scene.containerUsable[kind] ?? false)) {
            this.toast(ui('ui.pantry.locked'));
            return true;
        }
        const result = scene.dispenseContainer(kind);
        if (result.ok) {
            this.porter.gesture(PORT_POINTS.input);
            this.sfx?.play('launch');
            this.advanceTutorial();
        } else {
            this.toast(ui(INPUT_FAIL_KEYS[result.reason ?? 'no_order']));
        }
        return true;
    }

    private advanceTutorial(): void {
        if (this.tutorialStep === 0) this.tutorialStep = 1;
        if (this.transitionTimer > 0) this.transitionTimer = 0;
    }

    private hitPowerUp(x: number, y: number): boolean {
        const index = powerUpIndexAt(x, y);
        if (index < 0) return false;
        if (index === 0) {
            const ok = this.mainScene?.useTimerReset() ?? false;
            this.toast(ui(ok ? 'ui.world.toast_timer_ok' : 'ui.world.toast_timer_none'));
        } else {
            this.mainScene?.useQuickBelt();
            this.toast(ui('ui.world.toast_speed'));
        }
        return true;
    }

    // ---------------------------------------------------------------- 状态同步

    private consumeServed(): void {
        const scene = this.mainScene;
        if (!scene) return;
        for (const served of scene.drainServed()) {
            this.porter.enqueue({ kind: 'serve', target: PORT_POINTS.output, cargo: served.dishId });
            const p = beltPoint(served.phase);
            this.sfx?.play('serve');
            this.spawnFloat(p.x, p.y + 40, `+${served.reward}`, AMBER);
        }
    }

    private consumeMissedOrders(): void {
        const scene = this.mainScene;
        if (!scene) return;
        const missed = scene.drainMissedOrders();
        if (missed.length === 0) return;
        for (const miss of missed) {
            this.spawnFloat(0, CARD.y, ui('ui.world.float_miss', { dish: this.dishName(miss.dishId) }), RED);
        }
        this.sfx?.play('miss');
        this.flashTimer = DANGER_FLASH_SECONDS;
        scene.flashMoney();
    }

    private syncResult(): void {
        const scene = this.mainScene;
        if (!scene) return;
        const status = scene.status;
        if (status === this.lastStatus) return;
        this.lastStatus = status;
        if (status === 'playing') {
            this.resultOverlay?.hide();
            return;
        }
        this.sfx?.play(status === 'win' ? 'win' : 'lose');
        const reward = status === 'win' ? scene.spinReward() : undefined;
        this.resultOverlay?.show(status as ResultReason, {
            earned: scene.earned,
            target: scene.targetMoney,
            missed: scene.missedCount,
            levelName: scene.levelName,
            levelNumber: scene.levelNumber,
            hasNext: scene.hasNextLevel,
            revivePrice: status === 'win' || !scene.canRevive ? undefined : scene.revivePrice,
            reward: reward ? { base: reward.base, multiplier: reward.multiplier, total: reward.total } : undefined,
        });
    }

    private onResultAction(): void {
        const scene = this.mainScene;
        if (!scene) return;
        if (scene.status === 'win') {
            this.clearLevelVisuals();
            if (scene.hasNextLevel) scene.nextLevel();
            else scene.restartCampaign();
            return;
        }
        this.clearLevelVisuals();
        scene.restartLevel();
    }

    private clearLevelVisuals(): void {
        this.toastTimer = 0;
        this.flashTimer = 0;
        this.tutorialStep = 0;
        if (this.toastLabel) this.toastLabel.node.active = false;
        this.resultOverlay?.hide();
        this.lastStatus = 'playing';
    }

    // ---------------------------------------------------------------- 绘制：传送带

    /** 推进跑堂状态机，并把姿态贴上去。 */
    private updatePorter(dt: number): void {
        const p = this.porter;
        p.update(dt);
        const sprite = this.porterSprite;
        if (!sprite) return;
        const chibi = CHARACTER_SIZE.chibi;
        showSprite(
            sprite,
            chibiFrame(0, p.pose, p.frame, p.facing),
            chibi.w * PX,
            chibi.h * PX,
            sn(p.x),
            sn(p.y + (chibi.h * PX) / 2),
        );
        sprite.color = Color.WHITE;

        const cargo = this.porterCargo;
        if (!cargo) return;
        if (p.cargo) {
            // 端在胸前：Q 版 24 格高，手在离脚 9~10 格的位置，19 格已经高过头顶了
            showSprite(cargo, dishFrame(p.cargo), PX * 13, PX * 13, sn(p.x), sn(p.y + PX * 10));
            cargo.node.active = true;
        } else {
            cargo.node.active = false;
        }
    }

    private drawBelt(): void {
        const g = this.beltGraphics;
        if (!g) return;
        g.clear();

        const { cx, cy, half, track } = BELT;
        const outer = half + track / 2;
        const inner = half - track / 2;

        // 四条履带段（角上重叠没关系，同色）。
        // 亮度要明显高于环心地面：环与岛都是暗色时，整块中间会糊成一个洞。
        g.fillColor = colorOf(mix(STEEL_DARK, INK, 0.12));
        g.rect(sn(cx - outer), sn(cy + inner), sn(outer * 2), sn(track));
        g.rect(sn(cx - outer), sn(cy - outer), sn(outer * 2), sn(track));
        g.rect(sn(cx - outer), sn(cy - inner), sn(track), sn(inner * 2));
        g.rect(sn(cx + inner), sn(cy - inner), sn(track), sn(inner * 2));
        g.fill();

        // 内外沿：外侧高光 + 内侧阴影，让环有厚度
        g.lineWidth = PX;
        g.strokeColor = colorOf(mix(EDGE.bright, INK, 0.4));
        g.rect(sn(cx - outer), sn(cy - outer), sn(outer * 2), sn(outer * 2));
        g.stroke();
        g.strokeColor = colorOf(mix(EDGE.quiet, INK, 0.2));
        g.rect(sn(cx - inner), sn(cy - inner), sn(inner * 2), sn(inner * 2));
        g.stroke();
        // 带面靠内一侧再压一道暗边，环心那块「岛」才有边
        g.lineWidth = PX;
        g.strokeColor = colorOf(INK, 170);
        g.rect(sn(cx - inner - PX * 2), sn(cy - inner - PX * 2), sn((inner + PX * 2) * 2), sn((inner + PX * 2) * 2));
        g.stroke();

        const session = this.session;
        if (!session) return;

        // 存取区：本关启用的台，各自在带上有一段「收料窗口」，铺一层琥珀色
        this.drawStationZones(g, session);

        // 分格线：跟着带子时钟走，能看清每格在动（L1 结构层，不能亮过带上的物品）
        const offset = session.belt.phaseOf(0);
        g.lineWidth = PX;
        g.strokeColor = colorOf(mix(EDGE.quiet, INK, 0.15), 150);
        for (let i = 0; i < TREAD_LINES; i++) {
            const phase = i / TREAD_LINES + offset;
            const p = beltPoint(phase);
            const t = beltTangent(phase);
            const nx = -t.y;
            const ny = t.x;
            g.moveTo(sn(p.x - nx * track * 0.5), sn(p.y - ny * track * 0.5));
            g.lineTo(sn(p.x + nx * track * 0.5), sn(p.y + ny * track * 0.5));
        }
        g.stroke();

        // 方向箭头：每 1/14 圈一个，够看出转向就行
        g.fillColor = colorOf(mix(EDGE.normal, INK, 0.35), 150);
        for (let i = 0; i < 14; i++) {
            const phase = i / 14 + offset + 0.5 / 14;
            const p = beltPoint(phase);
            const t = beltTangent(phase);
            const len = PX * 2;
            const nx = -t.y;
            const ny = t.x;
            g.moveTo(sn(p.x + t.x * len), sn(p.y + t.y * len));
            g.lineTo(sn(p.x - t.x * len + nx * len * 0.8), sn(p.y - t.y * len + ny * len * 0.8));
            g.lineTo(sn(p.x - t.x * len - nx * len * 0.8), sn(p.y - t.y * len - ny * len * 0.8));
            g.close();
        }
        g.fill();

        // 端口：结构底板，只有缺口箭头带语义色（投料=焦点青，出餐=完成柠）
        this.drawPort(g, PORT_POINTS.input, ROLE.focus);
        this.drawPort(g, PORT_POINTS.output, ROLE.ready);
        this.drawStage(g);

        this.drawItems(session);
    }

    private drawPort(g: Graphics, p: { x: number; y: number }, tint: readonly [number, number, number]): void {
        const w = PX * 8;
        const h = PX * 4;
        g.fillColor = colorOf(mix(SURFACE.structure, INK, 0.35));
        g.rect(sn(p.x - w / 2), sn(p.y - h / 2), sn(w), sn(h));
        g.fill();
        g.lineWidth = PX;
        g.strokeColor = colorOf(EDGE.quiet);
        g.rect(sn(p.x - w / 2), sn(p.y - h / 2), sn(w), sn(h));
        g.stroke();
        g.fillColor = colorOf(tint, 200);
        for (let i = 0; i < 5; i++) g.rect(sn(p.x - w / 2 + PX + i * PX * 1.4), sn(p.y - PX), PX, PX);
        g.fill();
    }

    private drawStationZones(g: Graphics, session: LevelSession): void {
        const active = session.activeRoles;
        g.fillColor = colorOf(mix(ROLE.focus, INK, 0.72), 55);
        for (const station of session.stationList) {
            if (!active.has(station.role)) continue;
            const points = stationZonePoints(station.role);
            for (const point of points) {
                g.rect(sn(point.x - PX), sn(point.y - PX), PX * 2, PX * 2);
            }
        }
        g.fill();
    }

    /**
     * 环心舞台的动态部分：跑堂脚下的影子和一圈呼吸灯边。
     *
     * 地台本体画在背景图里（`sceneBuilders.drawIsland`），这里只补「活的」那一点：
     * 影子跟着人走，灯边随时间呼吸 —— 于是环心看着像有人在岗，而不是一块空地。
     */
    private drawStage(g: Graphics): void {
        const p = this.porter;
        g.fillColor = colorOf(INK, 150);
        g.ellipse(sn(p.x), sn(p.y - PX), sn(STAGE_RADIUS * 0.62), sn(STAGE_RADIUS * 0.2));
        g.fill();

        const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 2.0);
        g.fillColor = colorOf(mix(ROLE.focus, INK, 0.72), 26 + Math.round(pulse * 54));
        g.ellipse(sn(PORTER_HOME.x), sn(PORTER_HOME.y - PX), sn(STAGE_RADIUS * 1.15), sn(STAGE_RADIUS * 0.34));
        g.fill();
    }

    /** 带上的物品：小料罐 / 空容器 / 做好的甜品。 */
    private drawItems(session: LevelSession): void {
        let spriteIndex = 0;
        let labelIndex = 0;
        for (const entry of session.beltEntries) {
            if (entry.item === this.dragItem) continue;
            const p = beltPoint(entry.phase);
            const item = entry.item;
            const sprite = spriteAt(this.beltSpriteHost ?? this.node, this.beltSprites, spriteIndex++, 'BeltSprite');

            if (item.kind === 'ingredient') {
                showSprite(
                    sprite,
                    ingredientFrame(item.ingredientId),
                    SPRITE_SIZE.ingredient.w * PX * 0.85,
                    SPRITE_SIZE.ingredient.h * PX * 0.85,
                    sn(p.x),
                    sn(p.y),
                );
                sprite.color = Color.WHITE;
                this.setItemLabel(labelIndex++, p, this.ingredientShortName(item.ingredientId), colorOf(BONE), p.y + 48);
            } else {
                const done = item.complete;
                showSprite(
                    sprite,
                    done ? dishFrame(item.dishId) : containerFrame(item.containerKind),
                    SPRITE_SIZE.dish.w * PX * 0.8,
                    SPRITE_SIZE.dish.h * PX * 0.8,
                    sn(p.x),
                    sn(p.y),
                );
                sprite.color = Color.WHITE;
                this.setItemLabel(
                    labelIndex++,
                    p,
                    this.dishShortName(item.dishId),
                    colorOf(done ? GREEN : mix(BONE, INK, 0.2)),
                    p.y + 46,
                );
                if (done) {
                    // 成品加一圈绿框，跟「还在路上的空碗」区分开
                    const g = this.beltGraphics;
                    if (g) {
                        g.lineWidth = PX;
                        g.strokeColor = colorOf(GREEN, 200);
                        g.rect(sn(p.x - PX * 5), sn(p.y - PX * 5), PX * 10, PX * 10);
                        g.stroke();
                    }
                }
            }
        }
        for (let i = labelIndex; i < this.itemLabels.length; i++) this.itemLabels[i].node.active = false;
        for (let i = spriteIndex; i < this.beltSprites.length; i++) this.beltSprites[i].node.active = false;
    }

    private setItemLabel(index: number, point: { x: number; y: number }, text: string, color: Color, y: number): Label {
        const host = this.beltLabelHost ?? this.node;
        const label = labelAt(host, this.itemLabels, index, 'ItemLabel', 12);
        label.string = text;
        label.fontSize = 12;
        label.lineHeight = 16;
        label.color = color;
        fitLabel(label, 120, 12);
        label.node.setPosition(sn(point.x), sn(y), 0);
        label.node.active = true;
        return label;
    }

    /** 垃圾桶：点一下丢一件；拖着东西悬在上面时高亮。 */
    private drawBin(): void {
        const g = this.beltGraphics;
        if (!g) return;
        const hot = this.dragItem !== null && this.dragPoint !== null && isBinDropHit(this.dragPoint.x, this.dragPoint.y);
        const size = hot ? BIN.size + PX * 2 : BIN.size;
        // 平时是结构层的中性按钮；只有当手里拖着东西悬在桶上时才转红（那一刻才要提醒「要丢掉了」）
        drawPanel(g, BIN.x - size / 2, BIN.y + size / 2, size, size, {
            fill: hot ? mix(ROLE.dangerDim, INK, 0.35) : SURFACE.structure,
            border: hot ? ROLE.danger : EDGE.quiet,
            hi: hot ? mix(ROLE.danger, WHITE, 0.35) : mix(EDGE.normal, INK, 0.25),
            shadow: INK,
            notch: 1,
        });
        if (this.binSprite) {
            this.binSprite.color = hot ? colorOf(ROLE.danger) : colorOf(tier([168, 178, 200], 'structure'));
            const transform = this.binSprite.node.getComponent(UITransform);
            const scale = hot ? 2.3 : 2;
            if (transform) transform.setContentSize(SPRITE_SIZE.icon.w * PX * scale, SPRITE_SIZE.icon.h * PX * scale);
        }
        if (this.binLabel) this.binLabel.color = colorOf(hot ? ROLE.danger : TEXT_COLOR.tertiary);
    }

    private drawDragGhost(): void {
        const g = this.dragGraphics;
        if (!g) return;
        g.clear();
        const item = this.dragItem;
        const point = this.dragPoint;
        if (this.dragSprite) this.dragSprite.node.active = false;
        if (!item || !point) return;

        const session = this.session;
        if (!session || !session.beltEntries.some((entry) => entry.item === item)) {
            this.dragItem = null;
            this.dragPoint = null;
            return;
        }
        const overBin = isBinDropHit(point.x, point.y);
        g.lineWidth = PX;
        g.strokeColor = colorOf(overBin ? ROLE.danger : EDGE.hot, 190);
        g.ellipse(sn(point.x), sn(point.y - PX), PX * 7, PX * 7);
        g.stroke();

        if (this.dragSprite) {
            const frame = item.kind === 'ingredient' ? ingredientFrame(item.ingredientId) : item.complete ? dishFrame(item.dishId) : containerFrame(item.containerKind);
            showSprite(this.dragSprite, frame, SPRITE_SIZE.dish.w * PX * 0.9, SPRITE_SIZE.dish.h * PX * 0.9, sn(point.x), sn(point.y + PX));
        }
    }

    private drawPantry(): void {
        const scene = this.mainScene;
        const pages = scene ? scene.pantryPages : [];
        const tabs: PantryTab[] = pages.map((page) => ({
            id: page.id,
            category: page.category,
            name: ui(page.nameKey),
            count: page.items.filter((item) => item.usable).length,
            total: page.items.length,
            page: page.page,
            pages: page.pages,
        }));
        const active = resolvePantryIndex(tabs, this.pantryTabIndex);
        this.pantryTabIndex = active;
        const slots: PantrySlot[] = (pages[active]?.items ?? []).map((item) => ({
            id: item.id,
            name: this.ingredientName(item.id),
            process: item.usable ? this.ingredientProcess(item.id) : ui('ui.pantry.locked'),
            usable: item.usable,
        }));
        const usable: Record<ContainerKind, boolean> = {
            bowl: scene ? scene.containerUsable.bowl : false,
            plate: scene ? scene.containerUsable.plate : false,
        };
        this.pantryBar?.render(tabs, active, slots, usable);
        this.pantryBar?.renderPowerUps();
    }

    private pantrySlots(): { id: string; usable: boolean }[] {
        const pages = this.mainScene?.pantryPages ?? [];
        return pages[this.pantryTabIndex]?.items ?? [];
    }

    private ingredientProcess(ingredientId: string): string {
        const def = this.ingredientDef(ingredientId);
        if (!def) return '';
        if (def.prepStep === 'chop') return ui('ui.world.prep', { seconds: def.prepSeconds });
        if (def.requiresCooking) return ui('ui.world.cook', { seconds: def.cookSeconds });
        return ui('ui.world.direct_use');
    }

    // ---------------------------------------------------------------- 提示 / 飘字

    private drawHint(): void {
        const label = this.hintLabel;
        if (!label) return;
        const session = this.session;
        if (session) {
            for (const station of session.stationList) {
                for (const slot of station.slots) {
                    if (!slot || slot.state !== 'ready') continue;
                    label.string = ui('ui.world.hint_ready', { dish: this.dishName(slot.dishId) });
                    label.color = colorOf(AMBER);
                    return;
                }
            }
            for (const station of session.stationList) {
                for (const slot of station.slots) {
                    if (!slot || slot.state !== 'burnt') continue;
                    label.string = ui('ui.world.hint_burnt');
                    label.color = colorOf(RED);
                    return;
                }
            }
            for (const station of session.stationList) {
                for (const slot of station.slots) {
                    if (!slot || slot.state !== 'cooking') continue;
                    const expected = slot.build.expectedIngredientId;
                    const waitingFirst = slot.build.placedIngredientIds.length === 0;
                    label.string = waitingFirst
                        ? ui('ui.world.hint_waiting_first', {
                              dish: this.dishName(slot.dishId),
                              ingredient: expected ? this.ingredientName(expected) : '',
                          })
                        : ui('ui.world.toast_working', {
                              dish: this.dishName(slot.dishId),
                              ingredient: expected ? this.ingredientName(expected) : '',
                          });
                    label.color = colorOf(mix(AMBER, BONE, 0.4));
                    return;
                }
            }
        }
        label.string = ui('ui.world.hint_idle');
        label.color = colorOf(mix(BONE, INK, 0.25));
    }

    private drawDangerFlash(dt: number): void {
        const g = this.flashGraphics;
        if (!g) return;
        g.clear();
        if (this.flashTimer <= 0) return;
        this.flashTimer = Math.max(0, this.flashTimer - dt);
        if (this.resultOverlay?.isVisible) return;
        const strength = this.flashTimer / DANGER_FLASH_SECONDS;
        g.lineWidth = PX * 2;
        g.strokeColor = colorOf(RED, Math.round(200 * strength));
        g.rect(-534, -954, 1068, 1908);
        g.stroke();
    }

    private spawnFloat(x: number, y: number, text: string, tint: readonly [number, number, number]): void {
        let index = this.floatTimers.findIndex((timer) => timer <= 0);
        if (index < 0) index = this.floatTimers.length < MAX_FLOATS ? this.floatTimers.length : 0;
        const label = labelAt(this.node, this.floatLabels, index, 'FloatLabel', 24);
        label.string = text;
        label.fontSize = 24;
        label.lineHeight = 28;
        label.color = colorOf(tint);
        label.node.setPosition(sn(x), sn(y), 0);
        label.node.active = true;
        this.floatOrigins[index] = new Vec3(x, y, 0);
        this.floatTimers[index] = FLOAT_SECONDS;
    }

    private updateFloats(dt: number): void {
        for (let i = 0; i < this.floatTimers.length; i++) {
            if (this.floatTimers[i] <= 0) continue;
            this.floatTimers[i] -= dt;
            const remaining = Math.max(0, this.floatTimers[i]);
            const progress = 1 - remaining / FLOAT_SECONDS;
            const origin = this.floatOrigins[i];
            const label = this.floatLabels[i];
            label.node.setPosition(origin.x, origin.y + progress * 96, 0);
            label.node.active = remaining > 0;
        }
    }

    private toast(message: string): void {
        if (this.toastLabel) {
            this.toastLabel.string = message;
            this.toastLabel.node.active = true;
        }
        this.toastTimer = TOAST_SECONDS;
    }

    private updateToast(dt: number): void {
        if (this.toastTimer <= 0) return;
        this.toastTimer -= dt;
        if (this.toastTimer <= 0 && this.toastLabel) this.toastLabel.node.active = false;
    }

    // ---------------------------------------------------------------- 工具

    private refreshStaticLabels(): void {
        const set = (label: Label | null, key: string) => {
            if (!label) return;
            const text = ui(key);
            if (label.string !== text) label.string = text;
        };
        set(this.portLabels[0] ?? null, 'ui.world.port_input');
        set(this.portLabels[1] ?? null, 'ui.world.port_output');
        if (this.shopLabel) this.shopLabel.string = ui('ui.shop.name');
        if (this.emblemHint) this.emblemHint.string = ui('ui.shop.open');
        set(this.binLabel, 'ui.world.bin');
    }

    private ingredientDef(ingredientId: string) {
        return this.mainScene?.configIngredient(ingredientId) ?? null;
    }

    private ingredientName(ingredientId: string): string {
        const def = this.ingredientDef(ingredientId);
        return def ? ui(def.nameKey) : ingredientId;
    }

    private ingredientShortName(ingredientId: string): string {
        return this.ingredientName(ingredientId).slice(0, 2);
    }

    private dishName(dishId: string): string {
        const def = this.mainScene?.configDish(dishId) ?? null;
        return def ? ui(def.nameKey) : dishId;
    }

    private dishShortName(dishId: string): string {
        return this.dishName(dishId).slice(0, 2);
    }

    private dishCardInfo(dishId: string): DishCardInfo | null {
        const dish = this.mainScene?.configDish(dishId) ?? null;
        if (!dish) return null;
        const placed = this.session?.placedCountOf(dishId) ?? 0;
        return {
            name: this.dishName(dishId),
            container: dish.container,
            containerName: ui(dish.container === 'bowl' ? 'ui.world.container_bowl' : 'ui.world.container_plate'),
            steps: dish.sequence.map((stepId, index) => ({
                id: stepId,
                name: this.ingredientName(stepId),
                ready: index < placed || this.stepStocked(stepId),
            })),
        };
    }

    private stepStocked(stepId: string): boolean {
        const session = this.session;
        if (!session) return false;
        for (const station of session.stationList) {
            for (const stockId of station.stockIds) {
                if (session.fills(stepId, stockId)) return true;
            }
        }
        return false;
    }

    private dishPatience(dishId: string): number {
        return this.mainScene?.configDish(dishId)?.patienceSeconds ?? 0;
    }

    /** 环心舞台半径，给测试与调试用。 */
    static stageRadius(): number {
        return STAGE_RADIUS;
    }
}
