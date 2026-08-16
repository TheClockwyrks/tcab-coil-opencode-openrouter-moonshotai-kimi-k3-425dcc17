/**
 * Coil — Web Audio playback of the produced sound effects and music bed
 * (specs/assets.md, specs/ui.md). Decodes the committed .wav files once, plays
 * them on game events, loops the music bed, and honors the mute toggle.
 * Playback is fully guarded: if audio is unavailable the game runs on
 * unaffected.
 */

import { AUDIO_URLS } from "./assets";

type CueName = "eat" | "combo" | "death";

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private musicSource: AudioBufferSourceNode | null = null;
  private unlocked = false;
  private failed = false;
  muted = false;

  /** Create the context and start decoding. Safe to call at boot; the
   *  context stays suspended until the first user gesture (unlock()). */
  init(): void {
    try {
      const AC: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) {
      this.failed = true;
      return;
    }
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.9;
      this.sfxGain.connect(this.master);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.85;
      this.musicGain.connect(this.master);
      void this.decodeAll();
    } catch {
      this.failed = true;
    }
  }

  private async decodeAll(): Promise<void> {
    if (!this.ctx) return;
    const entries = Object.entries(AUDIO_URLS) as [string, string][];
    await Promise.all(
      entries.map(async ([name, url]) => {
        try {
          const res = await fetch(url);
          const buf = await res.arrayBuffer();
          const audio = await this.ctx!.decodeAudioData(buf);
          this.buffers.set(name, audio);
        } catch {
          // A missing or undecodable cue must never break the game.
        }
      }),
    );
    // If the first gesture arrived before decoding finished, start the bed now.
    if (this.unlocked) this.startMusic();
  }

  /** Called on the first user interaction: resume the context and start the
   *  looping music bed (browsers block autoplay before a gesture). */
  unlock(): void {
    if (this.failed || !this.ctx || this.unlocked) return;
    this.unlocked = true;
    try {
      void this.ctx.resume().then(() => this.startMusic());
    } catch {
      /* ignore */
    }
  }

  private startMusic(): void {
    if (!this.ctx || this.musicSource) return;
    const buf = this.buffers.get("music");
    if (!buf) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(this.musicGain!);
      src.start();
      this.musicSource = src;
    } catch {
      /* ignore */
    }
  }

  play(cue: CueName): void {
    if (this.failed || !this.ctx || this.ctx.state !== "running") return;
    const buf = this.buffers.get(cue);
    if (!buf) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.sfxGain!);
      src.start();
    } catch {
      /* ignore */
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      try {
        this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.01);
      } catch {
        this.master.gain.value = muted ? 0 : 1;
      }
    }
  }
}
