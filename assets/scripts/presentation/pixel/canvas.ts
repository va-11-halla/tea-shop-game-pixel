import { ImageAsset, SpriteFrame, Texture2D } from 'cc';
import { PixelCanvas } from './raster';

export { PixelCanvas } from './raster';
export type { Raster } from './raster';

/**
 * 贴图上传层：把 `raster.ts` 画好的 RGBA 缓冲变成 Cocos 的 SpriteFrame。
 *
 * 唯一的硬性要求：过滤必须是 NEAREST、且不生成 mipmap —— 否则放大后像素会被插值抹平。
 */
export function frameOf(canvas: PixelCanvas): SpriteFrame {
    const image = new ImageAsset({
        _data: canvas.data,
        width: canvas.w,
        height: canvas.h,
        format: Texture2D.PixelFormat.RGBA8888,
        _compressed: false,
    } as unknown as ConstructorParameters<typeof ImageAsset>[0]);
    const texture = new Texture2D();
    texture.image = image;
    // 采样参数必须在挂上 image 之后设置：赋图会触发一次 reset，先把 NEAREST 写进去会被覆盖。
    texture.setFilters(Texture2D.Filter.NEAREST, Texture2D.Filter.NEAREST);
    texture.setMipFilter(Texture2D.Filter.NONE);
    texture.setWrapMode(Texture2D.WrapMode.CLAMP_TO_EDGE, Texture2D.WrapMode.CLAMP_TO_EDGE);
    const frame = new SpriteFrame();
    frame.packable = false;
    frame.texture = texture;
    return frame;
}

/** 素材缓存：同一个 key 只生成一次纹理，界面每帧只是复用。 */
const frameCache = new Map<string, SpriteFrame>();

/** 取（或生成）一张素材。builder 只会在第一次调用时执行。 */
export function cachedFrame(key: string, build: () => PixelCanvas): SpriteFrame {
    const hit = frameCache.get(key);
    if (hit) return hit;
    const frame = frameOf(build());
    frameCache.set(key, frame);
    return frame;
}

/** 已生成的素材数量（调试 / 内存观察用）。 */
export function frameCacheSize(): number {
    return frameCache.size;
}
