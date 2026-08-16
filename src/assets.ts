/**
 * Coil — produced-asset loading. Every URL is resolved by the bundler from
 * the committed files under assets/, so all references stay page-relative and
 * work under any base path (specs/assets.md).
 */

import bodyUrl from "../assets/snake/body.png";
import cornerUrl from "../assets/snake/corner.png";
import tailUrl from "../assets/snake/tail.png";
import head0Url from "../assets/snake/head/0.png";
import head1Url from "../assets/snake/head/1.png";
import head2Url from "../assets/snake/head/2.png";
import head3Url from "../assets/snake/head/3.png";
import eatUrl from "../assets/audio/eat.wav";
import comboUrl from "../assets/audio/combo.wav";
import deathUrl from "../assets/audio/death.wav";
import musicUrl from "../assets/audio/music.wav";

export const SPRITE_URLS = {
  body: bodyUrl,
  corner: cornerUrl,
  tail: tailUrl,
  head: [head0Url, head1Url, head2Url, head3Url],
} as const;

export const AUDIO_URLS = {
  eat: eatUrl,
  combo: comboUrl,
  death: deathUrl,
  music: musicUrl,
} as const;

export interface SpriteSet {
  body: HTMLImageElement;
  corner: HTMLImageElement;
  tail: HTMLImageElement;
  head: HTMLImageElement[];
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load image: ${url}`));
    img.src = url;
  });
}

export async function loadSprites(): Promise<SpriteSet> {
  const [body, corner, tail, ...head] = await Promise.all([
    loadImage(SPRITE_URLS.body),
    loadImage(SPRITE_URLS.corner),
    loadImage(SPRITE_URLS.tail),
    ...SPRITE_URLS.head.map(loadImage),
  ]);
  return { body, corner, tail, head };
}
