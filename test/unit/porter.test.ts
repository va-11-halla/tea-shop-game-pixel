/**
 * 环心跑堂状态机的单测。
 *
 * `porterState.ts` 不 import 'cc'，所以这里能按秒推进，验证三件事：
 * 派活之后真的会走、走完真的会回、连点不会排出一条无限长的队伍。
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Porter, PORTER_SPEED, type PorterTask } from '../../assets/scripts/presentation/world/porterState';

const HOME = { x: 0, y: -18 };
const OUTPUT = { x: 0, y: 420 };
const FRYER = { x: -286, y: -286 };

/** 按固定步长把状态机推一段时间，返回推了多少秒。 */
function run(porter: Porter, seconds: number, dt = 1 / 60): number {
    let t = 0;
    while (t < seconds) {
        porter.update(dt);
        t += dt;
    }
    return t;
}

describe('跑堂 · 接出餐', () => {
    it('派活就出发，并把盘子拿在手上', () => {
        const p = new Porter(HOME);
        assert.equal(p.busy, false);
        p.enqueue({ kind: 'serve', target: OUTPUT, cargo: 'dish_red_bean_soup' });
        assert.equal(p.busy, true);
        assert.equal(p.cargo, 'dish_red_bean_soup');
        assert.equal(p.pose, 'walk');
    });

    it('走到出餐口 → 停留 → 端着走回舞台 → 收尾抛一下', () => {
        const p = new Porter(HOME);
        p.enqueue({ kind: 'serve', target: OUTPUT, cargo: 'dish_mango_pomelo' });

        // 到出餐口之前一直是「走」，且确实在往目标方向移动
        run(p, 0.16);
        assert.equal(p.pose, 'walk');
        assert.ok(p.y > HOME.y + 100, `走了 0.16 秒才到 ${p.y}`);
        assert.equal(p.cargo, 'dish_mango_pomelo');

        // 停留那一段：端着（carry），位置已经贴在出餐口
        run(p, 0.25);
        assert.equal(p.pose, 'carry');
        assert.ok(Math.abs(p.y - OUTPUT.y) < 1, `没停在出餐口：${p.y}`);
        assert.equal(p.cargo, 'dish_mango_pomelo', '接到的盘子不该在中途丢掉');

        // 走回来，手上还端着
        run(p, 0.35);
        assert.equal(p.pose, 'carry');
        assert.ok(p.y < OUTPUT.y - 100);

        // 到家用 toss 收尾，并且清空手上的东西
        run(p, 0.4);
        assert.equal(p.cargo, null);
        assert.equal(Math.abs(p.x - HOME.x) < 1e-6, true);
        assert.equal(Math.abs(p.y - HOME.y) < 1e-6, true);
    });

    it('一次往返不超过 1.4 秒（不拖玩法节奏）', () => {
        const p = new Porter(HOME);
        p.enqueue({ kind: 'serve', target: OUTPUT, cargo: 'dish_x' });
        let t = 0;
        while (p.busy && t < 5) {
            p.update(1 / 60);
            t += 1 / 60;
        }
        assert.ok(t < 1.4, `往返用了 ${t.toFixed(2)} 秒`);
    });

    it('接盘子是从出餐口一路端回来的，中途不会提前松手', () => {
        const p = new Porter(HOME);
        p.enqueue({ kind: 'serve', target: OUTPUT, cargo: 'dish_y' });
        for (let i = 0; i < 200; i++) {
            p.update(1 / 60);
            if (p.pose === 'toss') break;
            assert.equal(p.cargo, 'dish_y', '还没到家就把盘子丢了');
        }
    });
});

describe('跑堂 · 原地手势', () => {
    it('收菜只做手势，人不离开舞台', () => {
        const p = new Porter(HOME);
        p.gesture(FRYER);
        assert.equal(p.pose, 'toss');
        assert.equal(p.facing, -1, '目标在左边，应该朝左');
        assert.equal(p.x, HOME.x);
        assert.equal(p.y, HOME.y);
        run(p, 0.3);
        assert.equal(p.pose, 'idle');
        assert.equal(p.x, HOME.x, '手势不该挪动他');
    });

    it('朝右的目标会把朝向翻过来', () => {
        const p = new Porter(HOME);
        p.gesture({ x: 286, y: -286 });
        assert.equal(p.facing, 1);
    });

    it('手上正忙着跑任务时，手势不会打断他', () => {
        const p = new Porter(HOME);
        p.enqueue({ kind: 'serve', target: OUTPUT, cargo: 'dish_z' });
        p.gesture(FRYER);
        assert.equal(p.cargo, 'dish_z');
        assert.equal(p.pose, 'walk');
    });
});

describe('跑堂 · 跟着手指走', () => {
    it('跟手时整个人被摆到手指位置，手上抬着东西', () => {
        const p = new Porter(HOME);
        p.followPointer(120, 200);
        assert.equal(p.x, 120);
        assert.equal(p.y, 200);
        assert.equal(p.pose, 'carry');
        assert.equal(p.busy, true);
        run(p, 0.5);
        assert.equal(p.x, 120, '跟手期间不能被状态机拉走');
        assert.equal(p.y, 200);
    });

    it('跟手期间不接新任务，松手后走回舞台', () => {
        const p = new Porter(HOME);
        p.followPointer(120, 200);
        p.enqueue({ kind: 'serve', target: OUTPUT, cargo: 'dish_q' });
        assert.equal(p.pending, 0, '跟手期间不该收任务');
        p.endFollow();
        assert.equal(p.pose, 'walk');
        run(p, 0.8);
        assert.equal(Math.abs(p.x - HOME.x) < 1e-6, true);
        assert.equal(Math.abs(p.y - HOME.y) < 1e-6, true);
    });
});

describe('跑堂 · 队列', () => {
    it('排队上限 3，连点不会排出一条长队', () => {
        const p = new Porter(HOME);
        for (let i = 0; i < 6; i++) {
            p.enqueue({ kind: 'serve', target: OUTPUT, cargo: `dish_${i}` } as PorterTask);
        }
        assert.ok(p.pending <= 3, `排了 ${p.pending} 个`);
        assert.equal(p.cargo, 'dish_0', '第一个应该立刻出发');
    });

    it('回到家之后会自己把队列清干净（不留残余动作）', () => {
        const p = new Porter(HOME);
        p.enqueue({ kind: 'serve', target: OUTPUT, cargo: 'dish_a' });
        p.enqueue({ kind: 'serve', target: OUTPUT, cargo: 'dish_b' });
        run(p, 3);
        assert.equal(p.pending, 0);
        assert.equal(p.busy, false);
        assert.equal(p.cargo, null);
    });

    it('dt 非正数时状态不变', () => {
        const p = new Porter(HOME);
        p.enqueue({ kind: 'serve', target: OUTPUT, cargo: 'dish_s' });
        const before = { x: p.x, y: p.y };
        p.update(0);
        p.update(-1);
        assert.equal(p.x, before.x);
        assert.equal(p.y, before.y);
    });

    it('走位速度够快：从舞台到最远的机器不到 0.35 秒', () => {
        const far = Math.hypot(FRYER.x - HOME.x, FRYER.y - HOME.y);
        assert.ok(far / PORTER_SPEED < 0.35, `到最远台子要 ${(far / PORTER_SPEED).toFixed(2)} 秒`);
    });
});
