import type { SpriteFrame } from 'cc';
import { cachedFrame } from './canvas';
import {
    SPRITE_SIZE,
    baristaRaster,
    containerRaster,
    customerRaster,
    dishRaster,
    iconRaster,
    ingredientRaster,
    neonSignRaster,
    stationRaster,
    type IconName,
    type NeonName,
} from './artBuilders';

export { SPRITE_SIZE, type IconName };

/**
 * 素材表：把 `artBuilders.ts` 里画好的点阵缓冲上传成 SpriteFrame，并按 key 缓存。
 *
 * 每个函数都是「第一次调用时生成 + 之后复用」，所以界面每帧只是给 Sprite 换 frame 引用，
 * 没有重复的绘制开销。key 里带上所有影响画面的参数（机器是否点火、第几帧动画…）。
 */
export function ingredientFrame(id: string): SpriteFrame {
    return cachedFrame(`ing:${id}`, () => ingredientRaster(id));
}

export function dishFrame(dishId: string): SpriteFrame {
    return cachedFrame(`dish:${dishId}`, () => dishRaster(dishId));
}

export function containerFrame(kind: 'bowl' | 'plate'): SpriteFrame {
    return cachedFrame(`ctn:${kind}`, () => containerRaster(kind));
}

export function stationFrame(role: string, lit: boolean, frame = 0): SpriteFrame {
    return cachedFrame(`st:${role}:${lit ? 1 : 0}:${frame % 2}`, () => stationRaster(role, lit, frame));
}

export function iconFrame(name: IconName): SpriteFrame {
    return cachedFrame(`icon:${name}`, () => iconRaster(name));
}

export function baristaFrame(frame: number): SpriteFrame {
    return cachedFrame(`barista:${frame % 2}`, () => baristaRaster(frame));
}

export function customerFrame(mood: string): SpriteFrame {
    return cachedFrame(`cust:${mood}`, () => customerRaster(mood));
}

export function neonSignFrame(widthArt: number, tint: NeonName = 'pink'): SpriteFrame {
    return cachedFrame(`neon:${widthArt}:${tint}`, () => neonSignRaster(widthArt, tint));
}

/**
 * 旧表现层的 `artFrame(key)` 兼容入口：按 id 给图，未知 key 返回 null。
 * 像素版没有外部 PNG，所有 key 都在这里现场生成。
 */
export function pixelFrame(key: string): SpriteFrame | null {
    if (key.startsWith('ing_')) return ingredientFrame(key);
    if (key.startsWith('dish_')) return dishFrame(key);
    if (key === 'ctn_bowl') return containerFrame('bowl');
    if (key === 'ctn_plate') return containerFrame('plate');
    return null;
}

/** 调试用：当前素材表里已知的 key 前缀。 */
export const PIXEL_ART_PREFIXES = ['ing_', 'dish_', 'ctn_', 'icon:', 'st:', 'neon:'] as const;
