import type { SpriteFrame } from 'cc';
import { cachedFrame } from './canvas';
import {
    SCENE,
    backgroundRaster,
    beltTileRaster,
    crtOverlayRaster,
    deadNeonRaster,
    whitePixelRaster,
} from './sceneBuilders';

export { SCENE };

/**
 * 场景级贴图（整屏背景、CRT 覆盖层、履带砖、未通电的霓虹管）。
 *
 * 绘制在 `sceneBuilders.ts`（纯 TypeScript），这里只负责上传与缓存：
 * 一张 180×320 的整屏背景只生成一次，之后整局复用。
 */
export function backgroundFrame(): SpriteFrame {
    return cachedFrame('bg:main', backgroundRaster);
}

export function crtOverlayFrame(): SpriteFrame {
    return cachedFrame('bg:crt', crtOverlayRaster);
}

export function whitePixelFrame(): SpriteFrame {
    return cachedFrame('bg:white', whitePixelRaster);
}

export function beltTileFrame(): SpriteFrame {
    return cachedFrame('bg:beltTile', beltTileRaster);
}

export function deadNeonFrame(): SpriteFrame {
    return cachedFrame('bg:deadNeon', deadNeonRaster);
}
