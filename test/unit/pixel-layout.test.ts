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
    CARD_BUST,
    CARD_CHIP,
    STAGE_RADIUS,
    HUD,
    MODAL,
    PAUSE_BUTTON,
    PANTRY,
    PORTER_HOME,
    PORT_LABEL_OFFSET,
    PORT_POINTS,
    POWERUP,
    STATION,
    STATION_LAYOUT,
    STATION_SLOT,
    STATION_STOCK,
    TICKER_Y,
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
import { BUST_SIZE, CAST, CHIBI_SIZE, OUTFITS, bustRaster, chibiRaster } from '../../assets/scripts/presentation/pixel/characters';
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
        // 卡片顶到左右各留一条窄边（18px），既撑满屏宽又不会贴边被裁
        assert.ok(row <= HALF_W * 2 - PX * 4, `票根一行 ${row} 太宽`);
        assert.ok(row >= HALF_W * 2 - PX * 16, `票根一行 ${row} 太窄，两边会漏出背景`);
        const left = cardCenter(0, CARD.maxCount);
        const right = cardCenter(CARD.maxCount - 1, CARD.maxCount);
        assert.equal(left.x, -right.x);
        assert.equal(left.y, right.y);
    });

    it('卡片半身像窗口 1:1 装得下 26×30 的画布，且不压住右栏', () => {
        assert.equal(CARD_BUST.width, BUST_SIZE.w * PX);
        assert.equal(CARD_BUST.height, BUST_SIZE.h * PX);
        assert.ok(CARD_BUST.left + CARD_BUST.width + PX * 2 <= CARD_CHIP.left, '半身像窗口压到右栏');
        assert.ok(CARD_BUST.bottom + CARD_BUST.height + PX * 2 <= CARD.height, '半身像窗口顶出票面');
        // 右栏：一个容器块 + 3 味小料刚好铺满
        const chips = CARD_CHIP.width * 4 + CARD_CHIP.gap * 3;
        assert.ok(CARD_CHIP.left + chips <= CARD.width - PX, `组合行 ${chips} 撑出票面`);
    });

    it('三张票不互相压住', () => {
        for (let i = 1; i < CARD.maxCount; i++) {
            const prev = cardCenter(i - 1, CARD.maxCount);
            const cur = cardCenter(i, CARD.maxCount);
            assert.ok(cur.x - prev.x >= CARD.width, '出餐票重叠');
        }
    });

    it('票面整段填在招牌与传送带之间，上下不留空带', () => {
        const top = CARD.y + CARD.height / 2;
        const bottom = CARD.y - CARD.height / 2;
        // 上沿贴着招牌横梁（art SCENE.signY + signH）
        const signBottom = designY(SCENE.signY + SCENE.signH);
        assert.ok(top - signBottom <= PX * 3, `票顶离招牌 ${top - signBottom}，漏出一条空带`);
        // 下沿贴着传送带外沿（outer = half + track/2）
        const beltTop = BELT.half + BELT.track / 2;
        assert.ok(bottom - beltTop <= PX * 8, `票底离传送带 ${bottom - beltTop}，漏出一条空带`);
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
        assert.ok(STAGE_RADIUS * 2 < (BELT.half - BELT.track / 2) * 2);
    });
});

describe('纵向节奏（不留空带）', () => {
    /** 某一行在屏幕上的占位（世界 y，中心 ± 半高）。 */
    function band(centerY: number, height: number): { top: number; bottom: number } {
        return { top: centerY + height / 2, bottom: centerY - height / 2 };
    }

    it('吧台四行从上到下排满，互不重叠', () => {
        const tabs = band(PANTRY.tabY, PANTRY.tabHeight);
        const slots = band(PANTRY.y, PANTRY.height);
        const props = band(POWERUP.y, POWERUP.height);
        const ticker = band(TICKER_Y, PX * 5);

        assert.ok(tabs.bottom >= slots.top, `页签压到槽位：${tabs.bottom} vs ${slots.top}`);
        assert.ok(slots.bottom >= props.top, `槽位压到道具：${slots.bottom} vs ${props.top}`);
        assert.ok(props.bottom > ticker.top, `道具压到走马灯：${props.bottom} vs ${ticker.top}`);
        // 页签上沿要贴住吧台上沿（背景里 counterY）
        const counterTop = designY(SCENE.counterY);
        assert.ok(Math.abs(tabs.top - counterTop) <= PX * 2, `页签离吧台上沿 ${tabs.top - counterTop}`);
    });

    it('走马灯条把屏幕最底下那条空带吃掉，底边不再露黑', () => {
        const ticker = band(TICKER_Y, PX * 5);
        // 走马灯下沿到屏幕底边之间的台唇厚度
        const lipDepth = ticker.bottom + HALF_H;
        assert.ok(lipDepth <= PX * 12, `走马灯之下还剩 ${lipDepth}px`);
        assert.ok(lipDepth >= PX * 3, `走马灯贴到屏幕底边只有 ${lipDepth}px`);
        // 凹槽本身在背景里是画出来的（art ticker.y .. +h）
        const grooveTop = designY(SCENE.ticker.y);
        assert.ok(ticker.top <= grooveTop + PX, '走马灯文字顶出凹槽');
        assert.ok(ticker.bottom >= designY(SCENE.ticker.y + SCENE.ticker.h) - PX * 2, '走马灯文字沉到凹槽下方');
    });

    it('传送带外沿顶到吧台上沿，中间不留一整条背景', () => {
        const outer = BELT.half + BELT.track / 2;
        const counterTop = designY(SCENE.counterY);
        assert.ok(counterTop - (-outer) <= PX * 4, `带外沿到吧台还有 ${counterTop + outer}px`);
    });

    it('环心岛把传送带内圈填满（不是留一个洞）', () => {
        const inner = BELT.half - BELT.track / 2;
        const islandHalf = (SCENE.island.w * PX) / 2;
        assert.ok(Math.abs(islandHalf * 2 - inner * 2) <= PX * 4, `岛 ${islandHalf * 2} 与内圈 ${inner * 2} 对不齐`);
    });
});

describe('环心跑堂', () => {
    it('脚底踩在舞台上（不是悬在台上方）', () => {
        const stageCenterY = designY(SCENE.stage.cy);
        const stageHalfH = SCENE.stage.ry * PX;
        assert.ok(Math.abs(PORTER_HOME.y - stageCenterY) < stageHalfH, `站位 ${PORTER_HOME.y} 掉出舞台`);
        // 世界 y 向上：脚底应比台心高一点（站在台面上，不是台沿外）
        assert.ok(PORTER_HOME.y > stageCenterY, '站位在台心之下，看着像站在台子外');
        assert.ok(PORTER_HOME.y < stageCenterY + stageHalfH, '站位越过台子上沿');
    });

    it('舞台半径与背景画的地台对得上（呼吸灯不会露到台外）', () => {
        assert.ok(Math.abs(STAGE_RADIUS - SCENE.stage.rx * PX) <= PX * 4, `STAGE_RADIUS ${STAGE_RADIUS} 与地台 rx 不符`);
    });

    it('跑堂站在盒子中间，不会压到四台机器与端口', () => {
        for (const { role, center } of STATION_LAYOUT) {
            const dx = Math.abs(center.x - PORTER_HOME.x);
            const dy = Math.abs(center.y - PORTER_HOME.y);
            assert.ok(dx > STAGE_RADIUS || dy > STATION.h, `${role} 与跑堂站位重叠`);
        }
    });

    it('端口文字往环心方向让，不压页签也不压票面', () => {
        const half = PX * 2;
        const inputLabel = { top: PORT_POINTS.input.y + PORT_LABEL_OFFSET + half, bottom: PORT_POINTS.input.y + PORT_LABEL_OFFSET - half };
        const outputLabel = { top: PORT_POINTS.output.y - PORT_LABEL_OFFSET + half, bottom: PORT_POINTS.output.y - PORT_LABEL_OFFSET - half };
        // 投料口：字的底边要高于页签上沿
        assert.ok(inputLabel.bottom > PANTRY.tabY + PANTRY.tabHeight / 2, `投料口文字压到吧台页签（${inputLabel.bottom}）`);
        // 出餐口：字的顶边要低于票面下沿
        assert.ok(outputLabel.top < CARD.y - CARD.height / 2, `出餐口文字压到出餐票（${outputLabel.top}）`);
        // 两端都落在环心岛内，不会跑到履带上
        assert.ok(inputLabel.bottom > designY(SCENE.island.y + SCENE.island.h), '投料口文字掉出岛外');
        assert.ok(outputLabel.top < designY(SCENE.island.y), '出餐口文字掉出岛外');
    });
});

describe('角色素材', () => {
    it('Q 版画布没有多余空行：脚底就是最后一行', () => {
        for (const pose of ['idle', 'walk', 'reach', 'carry', 'toss'] as const) {
            const art = chibiRaster(OUTFITS[0], pose, 0, -1);
            assert.equal(art.w, CHIBI_SIZE.w);
            assert.equal(art.h, CHIBI_SIZE.h);
            let bottom = -1;
            for (let y = 0; y < art.h; y++) {
                for (let x = 0; x < art.w; x++) {
                    if (art.data[(y * art.w + x) * 4 + 3] > 0) bottom = Math.max(bottom, y);
                }
            }
            assert.equal(bottom, art.h - 1, `${pose} 画布底部空了 ${art.h - 1 - bottom} 行`);
        }
    });

    it('Q 版：换了姿态 / 朝向，像素确实不一样', () => {
        const base = Array.from(chibiRaster(OUTFITS[0], 'idle', 0, -1).data).join(',');
        const carried = Array.from(chibiRaster(OUTFITS[0], 'carry', 0, -1).data).join(',');
        const flipped = Array.from(chibiRaster(OUTFITS[0], 'idle', 0, 1).data).join(',');
        assert.notEqual(base, carried, 'carry 和 idle 一模一样');
        assert.notEqual(base, flipped, '左右朝向没镜像');
        // 三套配色必须真的不同
        const looks = new Set(OUTFITS.map((o) => Array.from(chibiRaster(o, 'idle', 0, -1).data).join(',')));
        assert.equal(looks.size, OUTFITS.length, '有角色长得一模一样');
    });

    it('半身像：1:1 贴进卡片窗口，三种情绪互不相同', () => {
        assert.equal(BUST_SIZE.w * PX, CARD_BUST.width);
        assert.equal(BUST_SIZE.h * PX, CARD_BUST.height);
        const member = CAST[0];
        const shots = (['normal', 'happy', 'angry'] as const).map((mood) => Array.from(bustRaster(member, mood).data).join(','));
        assert.equal(new Set(shots).size, 3, '情绪没有表现出差别');
    });

    it('八位顾客各有各的脸，不会撞脸', () => {
        const faces = new Set(CAST.map((member) => Array.from(bustRaster(member, 'normal').data).join(',')));
        assert.equal(faces.size, CAST.length, '有顾客长得一模一样');
    });
});
