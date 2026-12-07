import type { SpriteFrame } from 'cc';
import { pixelFrame } from '../pixel/sprites';

/**
 * 素材入口。
 *
 * 像素版没有外部 PNG：所有图都由 `presentation/pixel/sprites.ts` 按 id 现场生成
 * （14×16 的小料罐、16×16 的甜品、32×26 的机器…），所以：
 * - 不再读 `art_map.csv` 里的文件路径，`preloadArt` 只做一次预热；
 * - `artFrame(key)` 与旧接口同名，调用方不用改。
 */
export function artFrame(key: string): SpriteFrame | null {
    return pixelFrame(key);
}

/**
 * 预热常用素材。
 *
 * 生成一张 14×16 的贴图只要几十微秒，预热纯粹是为了「第一次开火不卡帧」。
 * 参数保留旧签名（artMap），但内容不再使用 —— 像素版的素材表在代码里。
 */
export function preloadArt(artMap?: Readonly<Record<string, string>>): Promise<void> {
    const keys = artMap ? Object.keys(artMap).filter((key) => key.startsWith('ing_') || key.startsWith('dish_') || key.startsWith('ctn_')) : [];
    for (const key of keys) artFrame(key);
    return Promise.resolve();
}
