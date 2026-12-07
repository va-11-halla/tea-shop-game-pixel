import { Color, Graphics, Label, Node, Sprite } from 'cc';
import { CONTAINER_KINDS, type ContainerKind } from '../../domain/config/types';
import { PX, sn, snSize } from '../pixel/px';
import { INK, mix } from '../pixel/palette';
import { EDGE, ROLE, SURFACE, TEXT_COLOR, TEXT_SIZE, tier } from '../pixel/theme';
import { colorOf } from '../pixel/font';
import { SPRITE_SIZE, containerFrame, iconFrame, ingredientFrame } from '../pixel/sprites';
import {
    PANTRY,
    POWERUP,
    containerCenter,
    pantryButtonWidth,
    pantryCenter,
    powerUpCenter,
    tabCenter,
    tabWidth,
} from './layout';
import { createUiNode, fitLabel, labelAt, showSprite, spriteAt } from './widgets';
import { ui } from '../i18n/ui';

export interface PantrySlot {
    id: string;
    name: string;
    process: string;
    usable: boolean;
}

export interface PantryTab {
    id: string;
    category: string;
    name: string;
    count: number;
    total: number;
    page?: number;
    pages?: number;
}

/**
 * 底部吧台：两只容器槽 + 当前分类页的小料罐 + 分类页签 + 两个道具按钮。
 *
 * 像素版把这一块做成「吧台货架」：每个小料是一只玻璃罐，罐子上方是霓虹色的分类页签，
 * 容器摆在最左边两只大格子里。所有槽位都画成有厚度的小铁框，点到哪里一目了然。
 */
export class PantryBar {
    private readonly graphics: Graphics;
    private readonly tabLabels: Label[] = [];
    private readonly nameLabels: Label[] = [];
    private readonly descLabels: Label[] = [];
    private readonly powerLabels: Label[] = [];
    private readonly sprites: Sprite[] = [];
    private readonly containerSprites: Sprite[] = [];
    private readonly containerLabels: Label[] = [];
    private readonly containerDescLabels: Label[] = [];
    private readonly powerSprites: Sprite[] = [];

    constructor(private readonly host: Node) {
        this.graphics = createUiNode(host, 'PantryGraphics').addComponent(Graphics);
    }

    render(
        tabs: readonly PantryTab[],
        activeTab: number,
        slots: readonly PantrySlot[],
        containerUsable: Readonly<Record<ContainerKind, boolean>>,
    ): void {
        const g = this.graphics;
        g.clear();

        this.renderTabs(g, tabs, activeTab);
        this.renderContainers(g, containerUsable);

        const count = Math.min(slots.length, PANTRY.maxSlots);
        const width = pantryButtonWidth(count);
        slots.slice(0, count).forEach((slot, i) => {
            const center = pantryCenter(i, count);
            const left = sn(center.x - width / 2);
            const bottom = sn(center.y - PANTRY.height / 2);
            const w = snSize(width);
            const h = snSize(PANTRY.height);

            // 槽位：交互面（L2）。可用与否只差「底亮一档 + 描边换成常规档 + 图标饱和度」
            g.fillColor = colorOf(slot.usable ? SURFACE.slot : SURFACE.slotOff);
            g.rect(left, bottom, w, h);
            g.fill();
            g.lineWidth = PX;
            g.strokeColor = colorOf(slot.usable ? EDGE.normal : EDGE.quiet);
            g.rect(left, bottom, w, h);
            g.stroke();
            g.strokeColor = colorOf(slot.usable ? EDGE.bright : mix(EDGE.quiet, INK, 0.5));
            g.moveTo(left + PX, bottom + h - PX);
            g.lineTo(left + w - PX, bottom + h - PX);
            g.stroke();

            const sprite = spriteAt(this.host, this.sprites, i, 'PantrySprite');
            const artScale = count > 6 ? 0.44 : 0.52;
            showSprite(
                sprite,
                ingredientFrame(slot.id),
                SPRITE_SIZE.ingredient.w * PX * artScale,
                SPRITE_SIZE.ingredient.h * PX * artScale,
                center.x,
                center.y + PX * 3.5,
            );
            sprite.color = slot.usable ? Color.WHITE : colorOf(tier([92, 98, 118], 'ambient'));

            const name = labelAt(this.host, this.nameLabels, i, 'PantryName', TEXT_SIZE.body);
            name.string = slot.name;
            name.fontSize = sn(TEXT_SIZE.body);
            name.lineHeight = sn(TEXT_SIZE.body) + PX;
            name.color = colorOf(slot.usable ? TEXT_COLOR.secondary : TEXT_COLOR.muted);
            name.horizontalAlign = Label.HorizontalAlign.CENTER;
            fitLabel(name, w - PX, TEXT_SIZE.body);
            name.node.setPosition(center.x, center.y - PX * 4, 0);
            name.node.active = true;

            const desc = labelAt(this.host, this.descLabels, i, 'PantryDesc', TEXT_SIZE.caption);
            desc.string = slot.process;
            desc.fontSize = sn(TEXT_SIZE.caption);
            desc.lineHeight = sn(TEXT_SIZE.caption) + PX;
            desc.color = colorOf(slot.usable ? mix(ROLE.focus, TEXT_COLOR.tertiary, 0.55) : TEXT_COLOR.muted);
            desc.horizontalAlign = Label.HorizontalAlign.CENTER;
            fitLabel(desc, w - PX, TEXT_SIZE.caption);
            desc.node.setPosition(center.x, center.y - PX * 7, 0);
            desc.node.active = true;
        });
        for (let i = count; i < this.nameLabels.length; i++) this.nameLabels[i].node.active = false;
        for (let i = count; i < this.descLabels.length; i++) this.descLabels[i].node.active = false;
        for (let i = count; i < this.sprites.length; i++) this.sprites[i].node.active = false;
    }

    /** 分类页签：一排中性按钮，选中那条只换描边与底部指示条（焦点色）。 */
    private renderTabs(g: Graphics, tabs: readonly PantryTab[], activeTab: number): void {
        const width = tabWidth(tabs.length);
        tabs.forEach((tab, i) => {
            const c = tabCenter(i, tabs.length);
            const enabled = tab.total > 0;
            const active = i === activeTab && enabled;
            const left = sn(c.x - width / 2);
            const bottom = sn(c.y - PANTRY.tabHeight / 2);
            const w = snSize(width);
            const h = snSize(PANTRY.tabHeight);

            g.fillColor = colorOf(!enabled ? SURFACE.slotOff : active ? SURFACE.slot : SURFACE.structure);
            g.rect(left, bottom, w, h);
            g.fill();
            g.lineWidth = PX;
            g.strokeColor = colorOf(!enabled ? EDGE.quiet : active ? ROLE.focus : EDGE.quiet);
            g.rect(left, bottom, w, h);
            g.stroke();
            if (active) {
                g.fillColor = colorOf(ROLE.focus);
                g.rect(left + PX, bottom + PX, w - PX * 2, PX);
                g.fill();
            }

            const label = labelAt(this.host, this.tabLabels, i, 'PantryTab', TEXT_SIZE.body);
            label.string = enabled ? this.tabText(tab) : tab.name;
            label.fontSize = sn(TEXT_SIZE.body);
            label.lineHeight = sn(TEXT_SIZE.body) + PX;
            label.color = colorOf(!enabled ? TEXT_COLOR.muted : active ? TEXT_COLOR.primary : TEXT_COLOR.secondary);
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            fitLabel(label, w - PX * 2, TEXT_SIZE.body);
            label.node.setPosition(c.x, c.y, 0);
            label.node.active = true;
        });
        for (let i = tabs.length; i < this.tabLabels.length; i++) this.tabLabels[i].node.active = false;
    }

    private tabText(tab: PantryTab): string {
        const pages = tab.pages ?? 1;
        if (pages > 1) return `${tab.name} ${tab.page ?? 1}/${pages}`;
        return `${tab.name} ${tab.count}`;
    }

    /** 两只容器槽：碗 / 碟，数量不限，所以只标「放上投料口」。 */
    private renderContainers(g: Graphics, usable: Readonly<Record<ContainerKind, boolean>>): void {
        const width = PANTRY.containerWidth;
        CONTAINER_KINDS.forEach((kind, i) => {
            const x = containerCenter(i).x;
            const bottom = sn(PANTRY.y - PANTRY.height / 2);
            const h = snSize(PANTRY.height);
            const left = sn(x - width / 2);
            const on = usable[kind];

            g.fillColor = colorOf(on ? SURFACE.slot : SURFACE.slotOff);
            g.rect(left, bottom, width, h);
            g.fill();
            g.lineWidth = PX;
            g.strokeColor = colorOf(on ? EDGE.normal : EDGE.quiet);
            g.rect(left, bottom, width, h);
            g.stroke();
            // 容器槽用一圈虚线标「这里是放容器的地方」
            g.fillColor = colorOf(on ? EDGE.bright : EDGE.quiet, 150);
            for (let px = left + PX; px < left + width - PX; px += PX * 3) {
                g.rect(px, bottom + h - PX * 2, PX, PX);
            }
            g.fill();

            const sprite = spriteAt(this.host, this.containerSprites, i, 'ContainerSprite');
            showSprite(
                sprite,
                containerFrame(kind),
                SPRITE_SIZE.container.w * PX * 0.62,
                SPRITE_SIZE.container.h * PX * 0.62,
                x,
                PANTRY.y + PX * 3,
            );
            sprite.color = on ? Color.WHITE : colorOf(tier([92, 98, 118], 'ambient'));

            const name = labelAt(this.host, this.containerLabels, i, 'ContainerLabel', TEXT_SIZE.body);
            name.string = ui(`ui.world.container_${kind}`);
            name.fontSize = sn(TEXT_SIZE.body);
            name.lineHeight = sn(TEXT_SIZE.body) + PX;
            name.color = colorOf(on ? TEXT_COLOR.secondary : TEXT_COLOR.muted);
            name.horizontalAlign = Label.HorizontalAlign.CENTER;
            fitLabel(name, width - PX, TEXT_SIZE.body);
            name.node.setPosition(x, PANTRY.y - PX * 3.2, 0);
            name.node.active = true;

            const desc = labelAt(this.host, this.containerDescLabels, i, 'ContainerDesc', TEXT_SIZE.caption);
            desc.string = on ? ui('ui.world.container_process') : ui('ui.pantry.locked');
            desc.fontSize = sn(TEXT_SIZE.caption);
            desc.lineHeight = sn(TEXT_SIZE.caption) + PX;
            desc.color = colorOf(on ? mix(ROLE.focus, TEXT_COLOR.tertiary, 0.55) : TEXT_COLOR.muted);
            fitLabel(desc, width - PX, TEXT_SIZE.caption);
            desc.node.setPosition(x, PANTRY.y - PX * 6.4, 0);
            desc.node.active = true;
        });
    }

    /** 道具按钮：加时 / 加速，图标 + 短名。 */
    renderPowerUps(): void {
        const g = this.graphics;
        const items: { icon: 'clock' | 'bolt'; name: string }[] = [
            { icon: 'clock', name: ui('ui.world.powerup_timer') },
            { icon: 'bolt', name: ui('ui.world.powerup_speed') },
        ];
        items.forEach((item, i) => {
            const c = powerUpCenter(i);
            const left = sn(c.x - POWERUP.width / 2);
            const bottom = sn(c.y - POWERUP.height / 2);
            const w = snSize(POWERUP.width);
            const h = snSize(POWERUP.height);

            g.fillColor = colorOf(SURFACE.structure);
            g.rect(left, bottom, w, h);
            g.fill();
            g.lineWidth = PX;
            g.strokeColor = colorOf(EDGE.quiet);
            g.rect(left, bottom, w, h);
            g.stroke();
            g.fillColor = colorOf(mix(EDGE.normal, INK, 0.3));
            g.rect(left + PX, bottom + h - PX, w - PX * 2, PX);
            g.fill();

            const sprite = spriteAt(this.host, this.powerSprites, i, 'PowerSprite');
            showSprite(
                sprite,
                iconFrame(item.icon),
                SPRITE_SIZE.icon.w * PX * 1.1,
                SPRITE_SIZE.icon.h * PX * 1.1,
                left + PX * 4,
                c.y,
            );

            const label = labelAt(this.host, this.powerLabels, i, 'PowerLabel', TEXT_SIZE.body);
            label.string = item.name;
            label.fontSize = sn(TEXT_SIZE.body);
            label.lineHeight = sn(TEXT_SIZE.body) + PX;
            label.color = colorOf(TEXT_COLOR.secondary);
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            fitLabel(label, w - PX * 9, TEXT_SIZE.body);
            label.node.setPosition(c.x + PX * 4, c.y, 0);
            label.node.active = true;
        });
    }

    /** 垃圾桶旁边的小提示（世界层画桶身，这里只补一个说明牌）。 */
    static binLabel(parent: Node, x: number, y: number): Label {
        const label = createUiNode(parent, 'BinLabel', x, y);
        const text = label.addComponent(Label);
        text.string = ui('ui.world.bin');
        text.fontSize = sn(TEXT_SIZE.caption);
        text.lineHeight = sn(TEXT_SIZE.caption) + PX;
        text.color = colorOf(TEXT_COLOR.tertiary);
        text.horizontalAlign = Label.HorizontalAlign.CENTER;
        return text;
    }
}
