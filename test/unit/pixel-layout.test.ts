/**
 * 像素版布局 / 素材的不变量测试。
 *
 * 这些用例全部跑在纯逻辑层（layout 与 pixel/raster 都不 import 'cc'），
 * 所以能在 node --test 里直接验证「版式不重叠、判定可逆、素材不出界」。
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONVEYOR_SLOT_COUNT } from '../../assets/scripts/domain/conveyor/conveyor';
import { STATION_SLOT_CAPACITY } from '../../assets/scripts/domain/station/workstation';
import {
    BELT,
    BIN,
    CARD,
    EMBLEM_RADIUS,
    HUD,
    MODAL,
    PAUSE_BUTTON,
    PANTRY,
    POWERUP,
    STATION,
    STATION_LAYOUT,
    STATION_SLOT,
    STATION_STOCK,
    beltPoint,
    beltTangent,
    containerIndexAt,
    containerCenter,
    isBinHit,
    isPauseButtonHit,
    cardCenter,
    modalButtonAt,
    modalButtonCenters,
    pantryCenter,
    pantryIndexAt,
    pantryButtonWidth,
    powerUpCenter,
    powerUpIndexAt,
    stationCenter,
    stationSlotAt,
    stationSlotCenter,
    stationStockCenter,
    tabCenter,
    tabIndexAt,
    tabWidth,
} from '../../assets/scripts/presentation/world/layout';
import { ART_H, ART_W, PX } from '../../assets/scripts/presentation/pixel/px';
import {
    SPRITE_SIZE,
    customerRaster,
    dishRaster,
    iconRaster,
    ingredientRaster,
    stationRaster,
} from '../../assets/scripts/presentation/pixel/artBuilders';
import { SCENE, backgroundRaster, beltTileRaster, crtOverlayRaster, whitePixelRaster } from '../../assets/scripts/presentation/pixel/sceneBuilders';

const HALF_W = 540;
const HALF_H = 960;

/** SCENE 用「美术像素、y 向下」记账，换算成世界坐标（原点居中、y 向上）。 */
function designY(artY: number): number {
    return (ART_H / 2 - artY) * PX;
}

/** 素材里有多少个不透明像素 —— 用来判断「画出来了没有」。 */
function inkCount(canvas: { data: Uint8Array }): number {
    let n = 0;
    for (let i = 3; i < canvas.data.length; i += 4) if (canvas.data[i] > 0) n++;
    return n;
}

describe('传送带', () => {
    it('14 格都落在方形环上，且互不重合', () => {
        const seen = new Set<string>();
        for (let slot = 0; slot < CONVEYOR_SLOT_COUNT; slot++) {
            const p = beltPoint(slot / CONVEYOR_SLOT_COUNT);
            const radius = Math.max(Math.abs(p.x), Math.abs(p.y));
            assert.ok(Math.abs(radius - BELT.half) < 0.001, `第 ${slot} 格不在环上：${radius}`);
            seen.add(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
        }
        assert.equal(seen.size, CONVEYOR_SLOT_COUNT, '有格子位置重复');
    });

    it('整圈都在安全区内（物品半宽留足）', () => {
        const pad = (PX * 14) / 2 + PX;
        for (let slot = 0; slot < CONVEYOR_SLOT_COUNT; slot++) {
            const p = beltPoint(slot / CONVEYOR_SLOT_COUNT);
            assert.ok(Math.abs(p.x) + pad <= HALF_W, `第 ${slot} 格 x 出界`);
            assert.ok(Math.abs(p.y) + pad <= HALF_H, `第 ${slot} 格 y 出界`);
        }
    });

    it('切向为单位向量，转角处不退化', () => {
        for (let slot = 0; slot < CONVEYOR_SLOT_COUNT; slot++) {
            const t = beltTangent(slot / CONVEYOR_SLOT_COUNT);
            assert.ok(Math.abs(Math.hypot(t.x, t.y) - 1) < 0.01);
        }
    });
});

describe('工作台', () => {
    it('四台都在环内，且不压出餐票区', () => {
        for (const { role, center } of STATION_LAYOUT) {
            assert.ok(Math.abs(center.x) + STATION.w / 2 < BELT.half, `${role} 横向压到履带`);
            assert.ok(center.y + STATION.h / 2 < CARD.y - CARD.height / 2, `${role} 顶到出餐票`);
            assert.ok(center.y - STATION.h / 2 > designY(SCENE.counterY), `${role} 压到吧台`);
        }
    });

    it('槽位点击可逆：点哪个槽中心就命中哪个槽', () => {
        for (const { role } of STATION_LAYOUT) {
            const capacity = STATION_SLOT_CAPACITY[role];
            for (let index = 0; index < capacity; index++) {
                const c = stationSlotCenter(role, index);
                const hit = stationSlotAt(c.x, c.y);
                assert.deepEqual(hit, { role, index }, `${role}#${index} 点不准`);
            }
        }
    });

    it('双槽台的判定圆是重叠的，但取最近仍不串槽', () => {
        const dual = STATION_LAYOUT.find((l) => STATION_SLOT_CAPACITY[l.role] === 2);
        assert.ok(dual, '没有双槽台，用例前提不成立');
        const role = dual.role;
        const first = stationSlotCenter(role, 0);
        const second = stationSlotCenter(role, 1);
        const gap = Math.hypot(first.x - second.x, first.y - second.y);
        assert.ok(gap < STATION_SLOT.hitRadius * 2, `两槽相距 ${gap}，判定圆本应重叠`);
        // 稍稍偏向右边那个槽，也必须命中右边那个。
        assert.deepEqual(stationSlotAt(second.x - 4, second.y), { role, index: 1 });
        assert.deepEqual(stationSlotAt(first.x + 4, first.y), { role, index: 0 });
    });

    it('判定半径不给到台子外面去', () => {
        assert.ok(STATION_SLOT.hitRadius <= STATION.w / 2);
        const z = STATION_SLOT.hitRadius + 2;
        const p = stationCenter('fryer');
        assert.equal(stationSlotAt(p.x + z + 100, p.y), null);
    });

    it('料槽按份数居中，不越出机器宽度', () => {
        for (const { role } of STATION_LAYOUT) {
            const capacity = STATION_SLOT_CAPACITY[role];
            for (let i = 0; i < capacity; i++) {
                for (let count = 1; count <= 4; count++) {
                    const c = stationStockCenter(role, i, count);
                    assert.ok(Math.abs(c.x - stationCenter(role).x) + STATION_STOCK.chip / 2 <= STATION.w / 2,
                        `${role} 料槽伸出机器外`);
                }
            }
        }
    });
});

describe('出餐票', () => {
    it('三张并排装得下，且左右对称', () => {
        const row = CARD.maxCount * CARD.width + (CARD.maxCount - 1) * CARD.gap;
        assert.ok(row <= HALF_W * 2 - 48, `票根一行 ${row} 太宽`);
        const left = cardCenter(0, CARD.maxCount);
        const right = cardCenter(CARD.maxCount - 1, CARD.maxCount);
        assert.equal(left.x, -right.x);
        assert.equal(left.y, right.y);
    });

    it('三张票不互相压住', () => {
        for (let i = 1; i < CARD.maxCount; i++) {
            const prev = cardCenter(i - 1, CARD.maxCount);
            const cur = cardCenter(i, CARD.maxCount);
            assert.ok(cur.x - prev.x >= CARD.width, '出餐票重叠');
        }
    });
});

describe('底部吧台', () => {
    it('小料位在任何页都留在屏内', () => {
        for (let count = 1; count <= PANTRY.maxSlots; count++) {
            const width = pantryButtonWidth(count);
            const first = pantryCenter(0, count);
            const last = pantryCenter(count - 1, count);
            assert.ok(first.x - width / 2 >= -HALF_W, `${count} 味时最左出界`);
            assert.ok(last.x + width / 2 <= HALF_W, `${count} 味时最右出界`);
            assert.ok(width > 0);
        }
    });

    it('小料位点击可逆', () => {
        for (let count = 1; count <= PANTRY.maxSlots; count++) {
            for (let i = 0; i < count; i++) {
                const c = pantryCenter(i, count);
                assert.equal(pantryIndexAt(c.x, c.y, count), i, `${count} 味 #${i} 点不准`);
            }
        }
    });

    it('容器槽不和小料位抢', () => {
        for (let i = 0; i < 2; i++) {
            const c = containerCenter(i);
            assert.equal(containerIndexAt(c.x, c.y), i);
            assert.equal(pantryIndexAt(c.x, c.y, 4), -1, '容器区被判成小料');
        }
    });

    it('页签点击可逆且不越界', () => {
        for (let count = 1; count <= 6; count++) {
            const width = tabWidth(count);
            for (let i = 0; i < count; i++) {
                const c = tabCenter(i, count);
                assert.equal(tabIndexAt(c.x, c.y, count), i);
                assert.ok(c.x - width / 2 >= -HALF_W);
                assert.ok(c.x + width / 2 <= HALF_W);
            }
            // 相邻页签不重叠
            for (let i = 1; i < count; i++) {
                assert.ok(tabCenter(i, count).x - tabCenter(i - 1, count).x >= width);
            }
        }
    });

    it('道具、垃圾桶、暂停按钮都在屏内且点击可逆', () => {
        for (let i = 0; i < POWERUP.count; i++) {
            const c = powerUpCenter(i);
            assert.equal(powerUpIndexAt(c.x, c.y), i);
            assert.ok(Math.abs(c.x) + POWERUP.width / 2 <= HALF_W);
            assert.ok(Math.abs(c.y) + POWERUP.height / 2 <= HALF_H);
        }
        assert.ok(isBinHit(BIN.x, BIN.y));
        assert.ok(BIN.x + BIN.size / 2 <= HALF_W);
        assert.ok(isPauseButtonHit(PAUSE_BUTTON.x, PAUSE_BUTTON.y));
        assert.ok(PAUSE_BUTTON.y + PAUSE_BUTTON.height / 2 <= HALF_H);
        assert.ok(PAUSE_BUTTON.y - PAUSE_BUTTON.height / 2 >= HUD.y - PAUSE_BUTTON.height / 2);
        // 底部按钮互不干扰
        assert.equal(isBinHit(POWERUP.x, POWERUP.y), false);
        assert.equal(powerUpIndexAt(BIN.x, BIN.y), -1);
        assert.equal(isPauseButtonHit(BIN.x, BIN.y), false);
    });
});

describe('弹窗', () => {
    it('1~3 个按钮都排得开、点得准', () => {
        for (let count = 1; count <= 3; count++) {
            const centers = modalButtonCenters(count);
            assert.equal(centers.length, count);
            for (let i = 0; i < count; i++) {
                assert.equal(modalButtonAt(centers[i].x, centers[i].y, count), i);
                assert.ok(Math.abs(centers[i].x) + (MODAL.width - MODAL.padding * 2) / count / 2 <= MODAL.width / 2);
            }
        }
    });
});

describe('像素素材', () => {
    it('尺寸全在图集格子里', () => {
        for (const [name, size] of Object.entries(SPRITE_SIZE)) {
            assert.ok(size.w > 0 && size.h > 0, `${name} 尺寸非法`);
            assert.ok(size.w <= ART_W && size.h <= ART_H, `${name} 超出画布`);
        }
    });

    it('小料 / 甜品都画出了东西，同一容器下的甜品不重样', () => {
        const ids = ['ing_red_bean', 'ing_mango', 'ing_watermelon', 'ing_taro_ball'];
        for (const id of ids) {
            const art = ingredientRaster(id);
            assert.equal(art.w, SPRITE_SIZE.ingredient.w);
            assert.equal(art.h, SPRITE_SIZE.ingredient.h);
            assert.ok(inkCount(art) > 20, `${id} 几乎是空的`);
        }
        const dishes = ['dish_red_bean_soup', 'dish_mango_pomelo', 'dish_taro_sago', 'dish_watermelon_ice', 'dish_sesame_ball'];
        const signatures = new Set<string>();
        for (const id of dishes) {
            const art = dishRaster(id);
            assert.equal(art.w, SPRITE_SIZE.dish.w);
            assert.ok(inkCount(art) > 40, `${id} 几乎是空的`);
            signatures.add(Array.from(art.data).join(','));
        }
        assert.equal(signatures.size, dishes.length, '有甜品长得一模一样');
    });

    it('未知 id 走兜底而不是崩', () => {
        assert.ok(inkCount(ingredientRaster('nope')) > 0);
        assert.ok(inkCount(dishRaster('nope')) > 0);
    });

    it('机器亮 / 灭两态不同，两帧有呼吸差', () => {
        const on = stationRaster('fryer', true, 0);
        const off = stationRaster('fryer', false, 0);
        const on2 = stationRaster('fryer', true, 1);
        assert.equal(on.w, SPRITE_SIZE.station.w);
        assert.notEqual(Array.from(on.data).join(','), Array.from(off.data).join(','));
        assert.notEqual(Array.from(on.data).join(','), Array.from(on2.data).join(','));
    });

    it('图标与顾客表情都非空', () => {
        for (const name of ['coin', 'clock', 'bolt', 'trash', 'pause', 'star', 'check', 'cross', 'skull', 'arrow', 'lock'] as const) {
            assert.ok(inkCount(iconRaster(name)) > 3, `图标 ${name} 是空的`);
        }
        for (const mood of ['calm', 'happy', 'angry']) {
            assert.ok(inkCount(customerRaster(mood)) > 10, `表情 ${mood} 是空的`);
        }
    });
});

describe('场景图', () => {
    it('背景铺满整个美术画布', () => {
        const bg = backgroundRaster();
        assert.equal(bg.w, ART_W);
        assert.equal(bg.h, ART_H);
        assert.equal(inkCount(bg), ART_W * ART_H, '背景有透明洞');
    });

    it('CRT 覆盖层是隔行扫描：偶数行明显更暗一档', () => {
        const crt = crtOverlayRaster();
        assert.equal(crt.w, ART_W);
        assert.equal(crt.h, ART_H);
        const sum = [0, 0];
        const rows = [0, 0];
        for (let y = 0; y < ART_H; y++) {
            for (let x = 0; x < ART_W; x++) {
                sum[y % 2] += crt.data[(y * ART_W + x) * 4 + 3];
                rows[y % 2]++;
            }
        }
        const even = sum[0] / rows[0];
        const odd = sum[1] / rows[1];
        assert.ok(even > odd * 1.5, `扫描线太弱：even=${even.toFixed(1)} odd=${odd.toFixed(1)}`);
        assert.ok(odd > 0, '上下压暗没铺到奇数行');
    });

    it('白点与履带贴片都只有一格大小', () => {
        assert.equal(whitePixelRaster().w, 1);
        assert.equal(whitePixelRaster().h, 1);
        const tile = beltTileRaster();
        assert.equal(tile.w, PX);
        assert.equal(tile.h, PX);
        assert.ok(inkCount(tile) > 0);
    });

    it('徽标半径小于环内空当', () => {
        assert.ok(EMBLEM_RADIUS * 2 < (BELT.half - BELT.track / 2) * 2);
    });
});
