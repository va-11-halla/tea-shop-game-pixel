import { _decorator, Color, Component, Graphics, Label, Layers, Node, Sprite } from 'cc';
import { Bootstrap } from '../../app/bootstrap/Bootstrap';
import { ui } from '../i18n/ui';
import {
    COOK_BURN,
    COOK_READY,
    STATION_SLOT_CAPACITY,
    type StationRole,
    type StationSlot,
    type Workstation,
} from '../../domain/station/workstation';
import { PX, sn } from '../pixel/px';
import { AMBER, GREEN, INK, RED, RED_DIM, WHITE, mix, shade } from '../pixel/palette';
import { EDGE, ROLE, SURFACE, TEXT_COLOR, tier } from '../pixel/theme';
import { colorOf } from '../pixel/font';
import { SPRITE_SIZE, containerFrame, dishFrame, ingredientFrame, stationFrame } from '../pixel/sprites';
import {
    STATION,
    STATION_LAYOUT,
    STATION_SLOT,
    STATION_STOCK,
    stationSlotCenter,
    stationStockCenter,
    stationTitlePoint,
} from './layout';
import { createUiNode, fitLabel, labelAt, showSprite, spriteAt } from './widgets';

const { ccclass } = _decorator;

const STATION_KEYS: Record<string, string> = {
    prepare: 'ui.station.prepare',
    stove: 'ui.station.stove',
    fryer: 'ui.station.fryer',
    boiler: 'ui.station.boiler',
};

/** 火候环的点数：内圈走得快、外圈更碎，一眼能看出「还在第几圈」。 */
const LAP1_CELLS = 16;
const LAP2_CELLS = 24;

/** 空槽提示圈的暗点。 */
function drawDottedRing(g: Graphics, cx: number, cy: number, radius: number, color: Color, cells = LAP1_CELLS): void {
    g.fillColor = color;
    for (let i = 0; i < cells; i++) {
        const angle = (i / cells) * Math.PI * 2 - Math.PI / 2;
        const x = sn(cx + Math.cos(angle) * radius);
        const y = sn(cy + Math.sin(angle) * radius);
        g.rect(x - PX / 2, y - PX / 2, PX, PX);
    }
    g.fill();
}

/** 火候环：ratio 段点亮，剩下的留暗。 */
function drawGaugeRing(
    g: Graphics,
    cx: number,
    cy: number,
    radius: number,
    ratio: number,
    from: Color,
    to: Color,
    cells: number,
): void {
    const lit = Math.round(Math.max(0, Math.min(1, ratio)) * cells);
    for (let i = 0; i < cells; i++) {
        const angle = (i / cells) * Math.PI * 2 - Math.PI / 2;
        const x = sn(cx + Math.cos(angle) * radius);
        const y = sn(cy + Math.sin(angle) * radius);
        const on = i < lit;
        g.fillColor = on ? (i === lit - 1 ? to : from) : colorOf(mix(INK, EDGE.quiet, 0.35));
        g.rect(x - PX / 2, y - PX / 2, PX, PX);
    }
    g.fill();
}

/**
 * 四个工作台的像素表现层。
 *
 * 每台一台机器（32×26 美术像素的点阵素材，两帧小动画）+ 1~2 圈分段火候环：
 * 内圈 0→50 绿转橙，外圈 50→100 橙转红（做好了没人领就在烧）。
 * 台面下方是料槽，画成 4 个小铁格。
 */
@ccclass('Workstations')
export class Workstations extends Component {
    private graphics: Graphics | null = null;
    private spriteHost: Node | null = null;
    private machines: Sprite[] = [];
    private dishes: Sprite[] = [];
    private titleLabels: Label[] = [];
    private coreLabels: Label[] = [];
    private nameLabels: Label[] = [];
    private stockLabels: Label[] = [];
    private stockSprites: Sprite[] = [];

    init(): void {
        this.node.layer = Layers.Enum.UI_2D;
        this.spriteHost = createUiNode(this.node, 'StationSprites');
        this.graphics = createUiNode(this.node, 'StationGraphics').addComponent(Graphics);
    }

    /** 由 WorldView 每帧传入四个工作台、本关启用的工序与累计时间（做两帧动画）。 */
    render(stations: readonly Workstation[], activeRoles: ReadonlySet<string>, elapsed: number): void {
        const g = this.graphics;
        if (!g) return;
        g.clear();

        const frame = Math.floor(elapsed * 2.5) % 2;
        let machineIndex = 0;
        let dishIndex = 0;
        let slotLabelIndex = 0;

        STATION_LAYOUT.forEach((placement, stationIndex) => {
            const station = stations.find((s) => s.role === placement.role);
            const active = activeRoles.has(placement.role);
            const { x, y } = placement.center;

            // 台脚投影：一块压暗的菱形（像素画靠这个把机器「按」在地面上）
            g.fillColor = new Color(0, 0, 0, 90);
            g.ellipse(x, y - STATION.h / 2 + PX, STATION.w / 2 - PX * 2, PX * 2);
            g.fill();

            const machine = spriteAt(this.spriteHost ?? this.node, this.machines, machineIndex++, 'Machine');
            const size = { w: STATION.w, h: STATION.h };
            const shown = showSprite(machine, stationFrame(placement.role, active, frame), size.w, size.h, x, y);
            if (machine && !shown) machine.node.active = false;
            // 本关用不到的台整体压暗，但依然看得见形状
            machine.color = active ? Color.WHITE : colorOf(tier([110, 118, 140], 'ambient'));

            const capacity = STATION_SLOT_CAPACITY[placement.role];
            for (let index = 0; index < capacity; index++) {
                const slot = station ? station.slotAt(index) : null;
                const center = stationSlotCenter(placement.role, index);
                this.drawSlot(g, center.x, center.y, slot, active, slotLabelIndex, dishIndex, elapsed);
                dishIndex += slot ? 1 : 0;
                slotLabelIndex += 1;
            }

            this.drawStock(g, placement.role, station, active, stationIndex);
            this.drawTitle(placement.role, stationIndex, active);
        });

        for (let i = machineIndex; i < this.machines.length; i++) this.machines[i].node.active = false;
        for (let i = dishIndex; i < this.dishes.length; i++) this.dishes[i].node.active = false;
        for (let i = slotLabelIndex; i < this.coreLabels.length; i++) this.coreLabels[i].node.active = false;
        for (let i = slotLabelIndex; i < this.nameLabels.length; i++) this.nameLabels[i].node.active = false;
        for (let i = STATION_LAYOUT.length * STATION_STOCK.max; i < this.stockLabels.length; i++) {
            this.stockLabels[i].node.active = false;
        }
        for (let i = STATION_LAYOUT.length * STATION_STOCK.max; i < this.stockSprites.length; i++) {
            this.stockSprites[i].node.active = false;
        }
    }

    /** 一个工作区：两圈火候 + 中间的甜品 + 状态字。 */
    private drawSlot(
        g: Graphics,
        x: number,
        y: number,
        slot: StationSlot | null,
        active: boolean,
        labelIndex: number,
        dishIndex: number,
        elapsed: number,
    ): void {
        const lap1 = PX * STATION_SLOT.lap1.r;
        const lap2 = PX * STATION_SLOT.lap2.r;

        // 底盘：结构层的小圆盘，让火候环有落点
        g.fillColor = colorOf(mix(SURFACE.structure, INK, 0.3));
        g.ellipse(x, y, lap1, lap1);
        g.fill();
        g.lineWidth = PX;
        g.strokeColor = colorOf(EDGE.quiet);
        g.ellipse(x, y, lap1, lap1);
        g.stroke();

        if (!slot) {
            drawDottedRing(g, x, y, lap1, colorOf(active ? mix(EDGE.normal, INK, 0.15) : EDGE.quiet));
            this.setText(this.coreLabels, labelIndex, '', 18, colorOf(TEXT_COLOR.secondary), x, y);
            return;
        }

        const ratio1 = Math.min(1, slot.heat / COOK_READY);
        const ratio2 = Math.max(0, Math.min(1, (slot.heat - COOK_READY) / (COOK_BURN - COOK_READY)));
        const burnt = slot.state === 'burnt';
        const ready = slot.state === 'ready';

        drawGaugeRing(g, x, y, lap1, burnt ? 1 : ratio1, colorOf(GREEN), colorOf(AMBER), LAP1_CELLS);
        drawGaugeRing(g, x, y, lap2, burnt ? 1 : ratio2, colorOf(AMBER), colorOf(RED), LAP2_CELLS);

        // 中间的甜品 / 空碗：比例 0.6 塞得进内圈
        const sprite = spriteAt(this.spriteHost ?? this.node, this.dishes, dishIndex, 'SlotDish');
        const inProgress = slot.state === 'cooking' && slot.build.placedIngredientIds.length < slot.build.sequenceLength;
        const scale = 0.62;
        if (inProgress) {
            // 还没做出来的：画空容器 + 颜色提示，避免提前剧透成品
            showSprite(
                sprite,
                containerFrame(slot.containerKind),
                SPRITE_SIZE.container.w * PX * scale,
                SPRITE_SIZE.container.h * PX * scale,
                x,
                y + PX,
            );
        } else {
            showSprite(
                sprite,
                dishFrame(slot.dishId),
                SPRITE_SIZE.dish.w * PX * scale,
                SPRITE_SIZE.dish.h * PX * scale,
                x,
                y + PX,
            );
        }
        sprite.color = burnt ? colorOf([80, 66, 62]) : Color.WHITE;

        // 状态字：√ / 焦 / 2/3 —— 直接写在环心，不额外占地方
        const total = slot.build.sequenceLength;
        const placed = slot.build.placedIngredientIds.length;
        const overheat = !ready && !burnt && !slot.build.isComplete && slot.heat >= COOK_READY;
        const core = ready ? '√' : burnt ? '焦' : overheat ? '!' : `${placed}/${total}`;
        const coreColor = ready ? colorOf(ROLE.ready) : burnt ? colorOf(ROLE.danger) : overheat ? colorOf(ROLE.warn) : colorOf(TEXT_COLOR.secondary);
        // 文字压在甜品上方一点点，避免糊成一团
        this.setText(this.coreLabels, labelIndex, core, ready || burnt ? 24 : 18, coreColor, x, y - PX * 3);
        if (!active) this.coreLabels[labelIndex].color = colorOf(TEXT_COLOR.muted);

        // 做好了给一圈脉冲外框，提示「点我领走」
        if (ready) {
            const pulse = 0.5 + 0.5 * Math.sin(elapsed * 6);
            g.lineWidth = PX;
            g.strokeColor = colorOf(ROLE.ready, 110 + Math.round(pulse * 130));
            g.ellipse(x, y, lap2 + PX * 2, lap2 + PX * 2);
            g.stroke();
        }

        const nameY = y - lap2 - PX * 3;
        this.setText(
            this.nameLabels,
            labelIndex,
            this.dishShortName(slot.dishId),
            18,
            ready ? colorOf(ROLE.ready) : burnt ? colorOf(ROLE.danger) : colorOf(TEXT_COLOR.secondary),
            x,
            nameY,
        );
        if (!active) this.nameLabels[labelIndex].color = colorOf(TEXT_COLOR.muted);
        if (burnt) {
            // 焦掉的甜品上盖一道裂纹
            g.lineWidth = PX;
            g.strokeColor = colorOf(RED_DIM);
            g.moveTo(x - PX * 3, y + PX * 4);
            g.lineTo(x + PX, y);
            g.lineTo(x - PX, y - PX * 3);
            g.stroke();
        }
    }

    /** 料槽：台面下方 4 个小格，看得见「备了几份什么料」。 */
    private drawStock(
        g: Graphics,
        role: StationRole,
        station: Workstation | undefined,
        active: boolean,
        stationIndex: number,
    ): void {
        const ids = station ? station.stockIds.slice(0, STATION_STOCK.max) : [];
        for (let i = 0; i < STATION_STOCK.max; i++) {
            const slotIndex = stationIndex * STATION_STOCK.max + i;
            const id = ids[i];
            if (!id) {
                const emptyLabel = this.stockLabels[slotIndex];
                if (emptyLabel) emptyLabel.node.active = false;
                const emptySprite = this.stockSprites[slotIndex];
                if (emptySprite) emptySprite.node.active = false;
                continue;
            }
            const c = stationStockCenter(role, i, ids.length);
            g.fillColor = colorOf(active ? mix(SURFACE.structure, INK, 0.25) : mix(INK, SURFACE.structure, 0.45));
            g.rect(c.x - STATION_STOCK.chip / 2, c.y - STATION_STOCK.chip / 2, STATION_STOCK.chip, STATION_STOCK.chip);
            g.fill();
            g.lineWidth = PX;
            g.strokeColor = colorOf(active ? EDGE.quiet : mix(EDGE.quiet, INK, 0.4));
            g.rect(c.x - STATION_STOCK.chip / 2, c.y - STATION_STOCK.chip / 2, STATION_STOCK.chip, STATION_STOCK.chip);
            g.stroke();

            const sprite = spriteAt(this.spriteHost ?? this.node, this.stockSprites, slotIndex, 'StockSprite');
            showSprite(
                sprite,
                ingredientFrame(id),
                SPRITE_SIZE.ingredient.w * PX * 0.34,
                SPRITE_SIZE.ingredient.h * PX * 0.34,
                c.x,
                c.y + PX,
            );
            sprite.color = active ? Color.WHITE : colorOf(tier([110, 118, 140], 'ambient'));
        }
    }

    /** 台名：贴在台子朝向圆心的一侧，带一块小铭牌。 */
    private drawTitle(role: StationRole, index: number, active: boolean): void {
        const point = stationTitlePoint(role);
        const name = STATION_KEYS[role] ? ui(STATION_KEYS[role]) : role;
        const label = labelAt(this.node, this.titleLabels, index, 'StationTitle', 18);
        label.string = active ? name : `${name}·${ui('ui.station.idle')}`;
        label.fontSize = 18;
        label.lineHeight = 22;
        label.color = colorOf(active ? TEXT_COLOR.secondary : TEXT_COLOR.muted);
        fitLabel(label, 150, 18);
        label.node.setPosition(point.x, point.y, 0);
        label.node.active = true;
    }

    private setText(pool: Label[], index: number, text: string, fontSize: number, color: Color, x: number, y: number): void {
        const label = labelAt(this.node, pool, index, 'StationLabel', fontSize);
        label.string = text;
        label.fontSize = sn(fontSize);
        label.lineHeight = sn(fontSize) + PX;
        label.color = color;
        label.node.setPosition(sn(x), sn(y), 0);
        label.node.active = text.length > 0;
    }

    private dishShortName(dishId: string): string {
        const services = Bootstrap.services;
        const def = services?.config.dishes.find((item) => item.id === dishId);
        if (!def || !services) return '';
        return services.i18n.t(def.nameKey).slice(0, 2);
    }
}

export { WHITE as PIXEL_WHITE_STATION, shade as pixelShadeStation };
