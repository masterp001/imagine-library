import { safeName } from './offline.svelte';
import { offline } from './offline.svelte';
import { fmtDur, secondsOf } from './format';
import type { Item } from './types';

/**
 * Film export without extra programs: the clips play one after another (offline copies,
 * so everything is same-origin), every frame is drawn onto a canvas of one fixed size
 * (letterboxed), the sound runs through Web Audio, and MediaRecorder records canvas +
 * sound into one file. Works the same in the desktop app, the Android WebView and the
 * browser; it takes as long as the film runs.
 */

const TYPES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm'
];

export function exportSupported(): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype &&
    typeof AudioContext !== 'undefined'
  );
}

function pickType(): string {
  for (const t of TYPES) if (MediaRecorder.isTypeSupported(t)) return t;
  return '';
}

function once(el: HTMLMediaElement, ev: string, timeout = 30_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => (cleanup(), reject(new Error(`Clip didn't load (${ev})`))), timeout);
    const ok = () => (cleanup(), resolve());
    const bad = () => (cleanup(), reject(new Error("Clip couldn't be played")));
    const cleanup = () => {
      clearTimeout(t);
      el.removeEventListener(ev, ok);
      el.removeEventListener('error', bad);
    };
    el.addEventListener(ev, ok, { once: true });
    el.addEventListener('error', bad, { once: true });
  });
}

export interface ExportOptions {
  onProgress: (msg: string, fraction?: number) => void;
  /** Element the canvas is shown in while recording (preview). */
  mount?: HTMLElement;
  signal?: AbortSignal;
}

/** Records the clips into one video file and saves it; returns a status line. */
export async function exportFilm(name: string, clips: Item[], o: ExportOptions): Promise<string> {
  if (!exportSupported()) throw new Error('Video export is not supported on this device');
  const type = pickType();
  if (!type) throw new Error('No video recording format available');

  // 1. every clip as a local file
  o.onProgress('Downloading clips…');
  const missing = await offline.ensure(clips.map((c) => c.id));
  if (missing.length) throw new Error(`${missing.length} clip${missing.length === 1 ? '' : 's'} couldn't be downloaded`);
  const srcs = clips.map((c) => offline.src(c, true)!);

  // 2. size of the film = size of the first clip (long side ≤ 1920, even numbers)
  const probe = document.createElement('video');
  probe.muted = true;
  probe.preload = 'metadata';
  probe.src = srcs[0];
  await once(probe, 'loadedmetadata');
  let W = probe.videoWidth || 1280, H = probe.videoHeight || 720;
  const k = Math.min(1, 1920 / Math.max(W, H));
  W = Math.round((W * k) / 2) * 2;
  H = Math.round((H * k) / 2) * 2;
  probe.removeAttribute('src');
  probe.load();

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  canvas.className = 'h-full w-full object-contain';
  const g = canvas.getContext('2d', { alpha: false })!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  o.mount?.appendChild(canvas);

  const ac = new AudioContext();
  const dest = ac.createMediaStreamDestination();
  const stream = canvas.captureStream(30);
  for (const t of dest.stream.getAudioTracks()) stream.addTrack(t);

  // two players take turns so the next clip is ready when one ends
  const players = [0, 1].map(() => {
    const v = document.createElement('video');
    v.playsInline = true;
    v.preload = 'auto';
    ac.createMediaElementSource(v).connect(dest); // sound goes only into the recording
    return v;
  });

  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: W * H >= 1920 * 1080 ? 12_000_000 : 8_000_000, audioBitsPerSecond: 160_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));

  const total = clips.reduce((n, c) => n + (secondsOf(c.dur) || 6), 0);
  let done = 0;
  let drawing = true;
  let current: HTMLVideoElement | null = null;
  const draw = () => {
    if (!drawing) return;
    const v = current;
    if (v && v.readyState >= 2 && v.videoWidth) {
      const s = Math.min(W / v.videoWidth, H / v.videoHeight);
      const w = v.videoWidth * s, h = v.videoHeight * s;
      g.fillRect(0, 0, W, H);
      g.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
      o.onProgress(`Recording ${fmtDur(done + v.currentTime)} / ${fmtDur(total)}`, Math.min(1, (done + v.currentTime) / total));
    }
    requestAnimationFrame(draw);
  };

  const load = (v: HTMLVideoElement, src: string) => {
    v.src = src;
    v.load();
    return once(v, 'canplaythrough', 60_000).catch(() => once(v, 'canplay', 30_000));
  };

  try {
    await ac.resume();
    let next = load(players[0], srcs[0]);
    rec.start(1000);
    requestAnimationFrame(draw);
    for (let i = 0; i < srcs.length; i++) {
      if (o.signal?.aborted) throw new Error('Export cancelled');
      const v = players[i % 2];
      await next;
      current = v;
      v.currentTime = 0;
      await v.play();
      // load the following clip in the other player meanwhile
      if (i + 1 < srcs.length) next = load(players[(i + 1) % 2], srcs[i + 1]);
      await new Promise<void>((resolve, reject) => {
        const end = () => (cleanup(), resolve());
        const abort = () => (cleanup(), v.pause(), reject(new Error('Export cancelled')));
        const cleanup = () => {
          v.removeEventListener('ended', end);
          o.signal?.removeEventListener('abort', abort);
        };
        v.addEventListener('ended', end);
        o.signal?.addEventListener('abort', abort);
      });
      done += v.duration || secondsOf(clips[i].dur);
    }
  } finally {
    drawing = false;
    if (rec.state !== 'inactive') rec.stop();
    await stopped;
    for (const p of players) {
      p.pause();
      p.removeAttribute('src');
      p.load();
    }
    for (const t of stream.getTracks()) t.stop();
    await ac.close().catch(() => {});
    canvas.remove();
  }

  // 3. save
  o.onProgress('Saving…', 1);
  const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm';
  const blob = new Blob(chunks, { type: type.split(';')[0] });
  const where = await offline.saveBlob(blob, 'Films', `${safeName(name) || 'film'}.${ext}`);
  return `Film saved · ${where}`;
}
