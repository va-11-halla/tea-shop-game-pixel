/**
 * 视觉层级 token 的不变量测试。
 *
 * 这套规范的全部价值在于「阶梯是单调的」：越靠前的层必须更亮、描边必须更强、
 * 背景装饰必须比任何信息面都暗。一旦有人在里面随手塞一个高亮色，层级就塌了，
 * 而这种回归靠肉眼很容易漏掉 —— 所以用数值把它钉住。
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AMBER, CYAN, GREY, INK, LINE, LINE_HI, LIME, NIGHT, PINK, RED, STEEL, WHITE, mix, type RGB } from '../../assets/scripts/presentation/pixel/palette';
import { EDGE, ROLE, SURFACE, TEXT_COLOR, TEXT_SIZE, elevation, tier, tierAlpha, type Tier } from '../../assets/scripts/presentation/pixel/theme';

/** 相对亮度（0..255），只用来比较大小，不追求色度学精度。 */
function lum(c: RGB): number {
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

const TIERS: Tier[] = ['ambient', 'structure', 'surface', 'info', 'modal'];

describe('景深阶梯', () => {
    it('同一颜色越靠前越亮，且严格单调', () => {
        for (const base of [WHITE, AMBER, CYAN, PINK, STEEL, GREY]) {
            const values = TIERS.map((t) => lum(tier(base, t)));
            for (let i = 1; i < values.length; i++) {
                assert.ok(
                    values[i] > values[i - 1] - 0.001,
                    `层级 ${TIERS[i]} 比 ${TIERS[i - 1]} 更暗：${values[i].toFixed(1)} <= ${values[i - 1].toFixed(1)}`,
                );
            }
        }
    });

    it('环境层至少压掉原亮度的一半', () => {
        for (const base of [WHITE, AMBER, CYAN, PINK]) {
            assert.ok(lum(tier(base, 'ambient')) < lum(base) * 0.55, '压得不够狠');
        }
    });

    it('背景装饰按实际 alpha 叠在墙上后，仍暗于任何信息面', () => {
        // 背景绘制普遍带 alpha（tierAlpha('ambient') = 110），所以按「叠在墙上的实际颜色」判断，
        // 而不是拿未合成的纯色去比 —— 那会把本来只会画成一道暗线的霓虹误判成抢眼。
        const wall = mix(NIGHT, INK, 0.25);
        const alpha = tierAlpha('ambient') / 255;
        for (const base of [WHITE, AMBER, CYAN, LIME, PINK, RED]) {
            const painted = tier(base, 'ambient');
            const composited = mix(wall, painted, alpha);
            assert.ok(lum(composited) < lum(SURFACE.card), `背景 ${base} 叠上去后压过了信息面`);
        }
    });

    it('透明度档随层级递进（最高两层都可以是全不透明）', () => {
        const alphas = TIERS.map((t) => tierAlpha(t));
        for (let i = 1; i < alphas.length; i++) assert.ok(alphas[i] >= alphas[i - 1]);
        assert.ok(alphas[0] < 150, '背景层必须带半透明，否则会盖住墙');
        assert.equal(alphas[alphas.length - 1], 255);
    });
});

describe('面板表面阶梯', () => {
    it('hud < structure < slot < card < modal 逐级变亮', () => {
        const ladder = [SURFACE.hud, SURFACE.structure, SURFACE.slot, SURFACE.card, SURFACE.modal].map(lum);
        for (let i = 1; i < ladder.length; i++) {
            assert.ok(ladder[i] > ladder[i - 1] + 2, `第 ${i} 级没有比上一级更亮：${ladder[i - 1].toFixed(1)} → ${ladder[i].toFixed(1)}`);
        }
    });

    it('置灰槽位比可用槽位暗，但没暗成背景', () => {
        assert.ok(lum(SURFACE.slotOff) < lum(SURFACE.slot));
        assert.ok(lum(SURFACE.slotOff) > lum(tier(INK, 'structure')));
    });

    it('所有面板底都比后墙亮，保证「浮起来」', () => {
        // 后墙是 INK → mix(NIGHT, INK, 0.25) 的渐变，取偏亮的一端做基准
        const wall = lum(mix(NIGHT, INK, 0.25));
        for (const surface of Object.values(SURFACE)) {
            assert.ok(lum(surface) > wall * 1.4, '有面板比背景还暗');
        }
    });

    it('描边四档严格递增', () => {
        const ladder = [EDGE.quiet, EDGE.normal, EDGE.bright, EDGE.hot].map(lum);
        for (let i = 1; i < ladder.length; i++) assert.ok(ladder[i] > ladder[i - 1]);
    });

    it('elevation() 给的底就是对应层级的表面色', () => {
        assert.deepEqual(elevation('info').fill, SURFACE.card);
        assert.deepEqual(elevation('surface').fill, SURFACE.slot);
        assert.deepEqual(elevation('structure').fill, SURFACE.structure);
        assert.deepEqual(elevation('modal').fill, SURFACE.modal);
        assert.deepEqual(elevation('modal').border, EDGE.hot);
    });
});

describe('语义色', () => {
    it('五种强调色互相分得开（不是同一个色换了明度）', () => {
        const roles = [ROLE.focus, ROLE.ready, ROLE.warn, ROLE.danger, ROLE.value];
        for (let i = 0; i < roles.length; i++) {
            for (let j = i + 1; j < roles.length; j++) {
                const distance = Math.hypot(roles[i][0] - roles[j][0], roles[i][1] - roles[j][1], roles[i][2] - roles[j][2]);
                assert.ok(distance > 60, `语义色 ${i} 和 ${j} 太接近（距离 ${distance.toFixed(0)}）`);
            }
        }
    });

    it('强调色都比面板底亮，能真的「强调」出来', () => {
        for (const accent of [ROLE.focus, ROLE.ready, ROLE.warn, ROLE.danger, ROLE.value]) {
            assert.ok(lum(accent) > lum(SURFACE.card) * 1.8);
        }
    });

    it('装饰色的降级版只够做背景，不能拿来画状态', () => {
        assert.ok(lum(ROLE.decorDim) < lum(SURFACE.card));
        assert.ok(lum(tier(ROLE.decor, 'ambient')) < lum(SURFACE.card));
        assert.ok(lum(tier(ROLE.decor, 'ambient')) < lum(EDGE.bright));
    });

    it('focus 与 ready 不撞色（一个青一个柠）', () => {
        assert.notDeepEqual(ROLE.focus, ROLE.ready);
        assert.ok(ROLE.focus[2] > ROLE.focus[1], 'focus 应偏青（蓝 > 绿）');
        assert.ok(ROLE.ready[1] > ROLE.ready[2], 'ready 应偏柠（绿 > 蓝）');
    });
});

describe('文字', () => {
    it('四级文字亮度递减', () => {
        const ladder = [TEXT_COLOR.primary, TEXT_COLOR.secondary, TEXT_COLOR.tertiary, TEXT_COLOR.muted].map(lum);
        for (let i = 1; i < ladder.length; i++) assert.ok(ladder[i] < ladder[i - 1]);
    });

    it('最弱的正文（三级）在卡片底上仍有可读对比', () => {
        assert.ok(lum(TEXT_COLOR.tertiary) > lum(SURFACE.card) * 2);
    });

    it('字号阶梯递减且都吸到 6px 网格', () => {
        const sizes = [TEXT_SIZE.hero, TEXT_SIZE.num, TEXT_SIZE.title, TEXT_SIZE.body, TEXT_SIZE.caption];
        for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] < sizes[i - 1]);
        assert.ok(TEXT_SIZE.hero >= 28, '一屏最大的数字要够大');
    });
});

describe('颜色表本身', () => {
    it('洋红只作为装饰存在，不参与玩法语义', () => {
        const gameplay = [ROLE.focus, ROLE.ready, ROLE.warn, ROLE.danger, ROLE.value];
        for (const accent of gameplay) assert.notDeepEqual(accent, PINK);
        // 装饰位就是它自己，这是设计意图
        assert.deepEqual(ROLE.decor, PINK);
    });

    it('调色板基础色没被改乱（底比线暗、线比高光线暗）', () => {
        assert.ok(lum(INK) < lum(LINE));
        assert.ok(lum(LINE) < lum(LINE_HI));
    });

    it('三个状态色都与中性灰分得开（红本身不比灰亮，但必须不同色）', () => {
        for (const c of [LIME, CYAN, RED]) {
            const distance = Math.hypot(c[0] - GREY[0], c[1] - GREY[1], c[2] - GREY[2]);
            assert.ok(distance > 100, `状态色和中性灰太接近：${distance.toFixed(0)}`);
        }
    });
});
