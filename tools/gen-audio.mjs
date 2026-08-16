#!/usr/bin/env node
/**
 * Coil — audio generator.
 *
 * ONE-TIME asset production step. Drives the `sfx-synth`, `sfx-sample`, and
 * `music` CLI tools to produce the game's sound effects and music bed. The
 * finished .wav files land in /work/assets/audio/ and are committed; the game
 * build only bundles those files and never invokes this script.
 *
 * Usage: node tools/gen-audio.mjs
 */

import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(new URL("..", import.meta.url).pathname);
const outDir = join(root, "assets", "audio");
const scratch = join(root, "tools", ".scratch", "audio");

function run(tool, cwd, args) {
  execFileSync(tool, args, { cwd, stdio: ["ignore", "pipe", "inherit"] });
}

function makeDir(name, config) {
  const dir = join(scratch, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, configFileFor(name)), JSON.stringify(config, null, 2));
  return dir;
}

function configFileFor(name) {
  if (name.startsWith("music")) return "music.config.json";
  if (name.startsWith("sample")) return "sfx-sample.config.json";
  return "sfx-synth.config.json";
}

const synthBase = {
  sample_rate: 44100,
  channels: "stereo",
  seed: 20260816,
  actions: "actions.json",
  preview: "preview.png",
  wav: "out.wav",
};

mkdirSync(outDir, { recursive: true });

// ---------------------------------------------------------------------------
// eat.wav — short bright blip when a pellet is eaten (sfx-synth)
// ---------------------------------------------------------------------------
{
  const dir = makeDir("synth-eat", { ...synthBase, max_duration_ms: 400 });
  run("sfx-synth", dir, ["init"]);
  // Main blip: rising square, plucked.
  run("sfx-synth", dir, ["add-voice", "--name", "blip", "--wave", "square", "--freq", "523", "--gain", "-5", "--dur", "150"]);
  run("sfx-synth", dir, ["set-pitch", "--voice", "blip", "--slide-to", "988", "--over", "90"]);
  run("sfx-synth", dir, ["set-envelope", "--voice", "blip", "--env", "pluck"]);
  // Octave sparkle on top.
  run("sfx-synth", dir, ["add-voice", "--name", "spark", "--wave", "sine", "--freq", "1976", "--gain", "-16", "--start", "12", "--dur", "70"]);
  run("sfx-synth", dir, ["set-envelope", "--voice", "spark", "--env", "pluck"]);
  // Attack snap.
  run("sfx-synth", dir, ["add-voice", "--name", "snap", "--wave", "noise", "--gain", "-20", "--dur", "28"]);
  run("sfx-synth", dir, ["set-envelope", "--voice", "snap", "--env", "pluck"]);
  run("sfx-synth", dir, ["add-filter", "--voice", "snap", "--type", "highpass", "--cutoff", "2800"]);
  run("sfx-synth", dir, ["add-reverb", "--size", "0.25", "--mix", "0.12"]);
  run("sfx-synth", dir, ["render"]);
  copyFileSync(join(dir, "out.wav"), join(outDir, "eat.wav"));
  console.log("wrote assets/audio/eat.wav");
}

// ---------------------------------------------------------------------------
// combo.wav — brighter rising chirp when the multiplier increases (sfx-synth)
// ---------------------------------------------------------------------------
{
  const dir = makeDir("synth-combo", { ...synthBase, max_duration_ms: 600 });
  run("sfx-synth", dir, ["init"]);
  // Three-step rising chirp: A5 -> E6 -> A6.
  const steps = [
    ["a", 880, 0, 90],
    ["b", 1318.5, 70, 90],
    ["c", 1760, 140, 200],
  ];
  for (const [name, freq, start, dur] of steps) {
    run("sfx-synth", dir, ["add-voice", "--name", name, "--wave", "square", "--freq", String(freq), "--gain", "-7", "--start", String(start), "--dur", String(dur)]);
    run("sfx-synth", dir, ["set-envelope", "--voice", name, "--env", name === "c" ? "pluck" : "gate"]);
  }
  // Bright sheen under the last step.
  run("sfx-synth", dir, ["add-voice", "--name", "sheen", "--wave", "triangle", "--freq", "3520", "--gain", "-18", "--start", "140", "--dur", "160"]);
  run("sfx-synth", dir, ["set-envelope", "--voice", "sheen", "--env", "pluck"]);
  run("sfx-synth", dir, ["add-reverb", "--size", "0.35", "--mix", "0.18"]);
  run("sfx-synth", dir, ["render"]);
  copyFileSync(join(dir, "out.wav"), join(outDir, "combo.wav"));
  console.log("wrote assets/audio/combo.wav");
}

// ---------------------------------------------------------------------------
// death.wav — distinct fatal-collision sound (sfx-sample over the baked pack)
// ---------------------------------------------------------------------------
{
  const dir = makeDir("sample-death", {
    ...synthBase,
    max_duration_ms: 1200,
    sample_pack: "/opt/sample-packs/pack",
  });
  run("sfx-sample", dir, ["init"]);
  // Electric zap, pitched down, as the initial "hit".
  run("sfx-sample", dir, ["add-sample", "--name", "zap_electric", "--t", "0", "--gain", "-3", "--pitch", "-6"]);
  // Sharp transient layered on the attack.
  run("sfx-sample", dir, ["add-sample", "--name", "snap_transient", "--t", "0", "--gain", "-8"]);
  // Falling saw body.
  run("sfx-sample", dir, ["add-voice", "--name", "drop", "--wave", "saw", "--freq", "240", "--gain", "-6", "--start", "30", "--dur", "520"]);
  run("sfx-sample", dir, ["set-pitch", "--voice", "drop", "--slide-to", "48", "--over", "420"]);
  run("sfx-sample", dir, ["set-envelope", "--voice", "drop", "--attack", "4", "--decay", "480", "--sustain", "0", "--release", "40"]);
  run("sfx-sample", dir, ["add-distortion", "--voice", "drop", "--drive", "2.2"]);
  run("sfx-sample", dir, ["add-filter", "--voice", "drop", "--type", "lowpass", "--cutoff", "1600", "--sweep-to", "220", "--over", "480"]);
  // Sub thud underneath.
  run("sfx-sample", dir, ["add-voice", "--name", "thud", "--wave", "sine", "--freq", "95", "--gain", "-4", "--start", "60", "--dur", "320"]);
  run("sfx-sample", dir, ["set-pitch", "--voice", "thud", "--slide-to", "38", "--over", "240"]);
  run("sfx-sample", dir, ["set-envelope", "--voice", "thud", "--env", "punch"]);
  run("sfx-sample", dir, ["add-reverb", "--size", "0.45", "--mix", "0.2"]);
  run("sfx-sample", dir, ["add-compressor", "--threshold", "-12", "--ratio", "3"]);
  run("sfx-sample", dir, ["render"]);
  copyFileSync(join(dir, "out.wav"), join(outDir, "death.wav"));
  console.log("wrote assets/audio/death.wav");
}

// ---------------------------------------------------------------------------
// music.wav — low-key looping background bed (music tool, gm-lite bank)
// ---------------------------------------------------------------------------
{
  const dir = makeDir("music-bed", {
    ...synthBase,
    max_duration_ms: 23000,
    instrument_bank: "/opt/instrument-banks/gm-lite",
    mid: "out.mid",
  });
  run("music", dir, ["init"]);
  run("music", dir, ["set-tempo", "--bpm", "92"]);
  run("music", dir, ["set-time-signature", "--num", "4", "--den", "4"]);

  // 8 bars of 4/4 (32 beats). Chord loop: Am / F / C / G, two bars each.
  run("music", dir, ["define-track", "--name", "pad", "--instrument", "synth_pad"]);
  run("music", dir, ["set-track-fx", "--track", "pad", "--gain", "-2", "--reverb", "0.35", "--env", "swell"]);
  const chords = [
    { t: 0, notes: ["A2", "C3", "E3"] },
    { t: 8, notes: ["F2", "A2", "C3"] },
    { t: 16, notes: ["G2", "C3", "E3"] },
    { t: 24, notes: ["G2", "B2", "D3"] },
  ];
  for (const ch of chords) {
    for (const n of ch.notes) {
      run("music", dir, ["add-note", "--track", "pad", "--pitch", n, "--t", String(ch.t), "--dur", "8", "--velocity", "64"]);
    }
  }

  run("music", dir, ["define-track", "--name", "bass", "--instrument", "bass_electric"]);
  run("music", dir, ["set-track-fx", "--track", "bass", "--gain", "-2", "--env", "pluck"]);
  const bassNotes = [
    ["A1", 0], ["A1", 4], ["F1", 8], ["F1", 12], ["C2", 16], ["C2", 20], ["G1", 24], ["G1", 28],
  ];
  for (const [n, t] of bassNotes) {
    run("music", dir, ["add-note", "--track", "bass", "--pitch", n, "--t", String(t), "--dur", "2", "--velocity", "72"]);
  }

  run("music", dir, ["define-track", "--name", "melody", "--instrument", "music_box"]);
  run("music", dir, ["set-track-fx", "--track", "melody", "--gain", "-6", "--reverb", "0.3", "--env", "gate"]);
  const melody = [
    ["E4", 0, 1.5], ["C4", 2, 0.5], ["D4", 3, 1],
    ["E4", 6, 1], ["G4", 7.5, 0.5],
    ["A4", 8, 1.5], ["G4", 10, 0.5], ["E4", 11, 1],
    ["C4", 14, 2],
    ["E4", 16, 1.5], ["D4", 18, 0.5], ["C4", 19, 1],
    ["D4", 22, 2],
    ["B3", 24, 1.5], ["D4", 26, 0.5], ["G4", 27, 1],
    ["A4", 30, 2],
  ];
  for (const [n, t, d] of melody) {
    run("music", dir, ["add-note", "--track", "melody", "--pitch", n, "--t", String(t), "--dur", String(d), "--velocity", "58"]);
  }

  run("music", dir, ["define-track", "--name", "hat", "--instrument", "drum_hat_closed"]);
  run("music", dir, ["set-track-fx", "--track", "hat", "--gain", "-14"]);
  for (let bar = 0; bar < 8; bar++) {
    for (const off of [1.5, 3.5]) {
      run("music", dir, ["add-note", "--track", "hat", "--pitch", "C4", "--t", String(bar * 4 + off), "--dur", "0.25", "--velocity", "38"]);
    }
  }

  run("music", dir, ["define-track", "--name", "kick", "--instrument", "drum_kick"]);
  run("music", dir, ["set-track-fx", "--track", "kick", "--gain", "-6"]);
  for (let bar = 0; bar < 8; bar++) {
    run("music", dir, ["add-note", "--track", "kick", "--pitch", "C2", "--t", String(bar * 4), "--dur", "0.5", "--velocity", "66"]);
  }

  run("music", dir, ["render"]);
  copyFileSync(join(dir, "out.wav"), join(outDir, "music.wav"));
  copyFileSync(join(dir, "out.mid"), join(outDir, "music.mid"));
  console.log("wrote assets/audio/music.wav (+ music.mid)");
}

console.log("done");
