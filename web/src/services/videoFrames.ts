import { MAX_FRAME_MS, MIN_FRAME_MS } from './battleAnimation.ts';
import { subjectBounds } from './battleFraming.ts';
import { removeWhiteBackground } from './whiteBackground.ts';

export const MAX_VIDEO_FRAMES = 32;
const OUTPUT_SIZE = 128;
const DECODE_SIZE = 384;

export type VideoBackground = 'none' | 'dark' | 'white';

export interface VideoFrameOptions {
  start: number;
  end: number;
  count: number;
  loop: boolean;
  background: VideoBackground;
  cropToSubject?: boolean;
}

export function videoFramePlan(duration: number, { start, end, count, loop }: VideoFrameOptions) {
  if (!Number.isFinite(duration) || !Number.isFinite(start) || !Number.isFinite(end) ||
      start < 0 || end > duration || end - start < .05) {
    throw new Error('Chọn khoảng thời gian hợp lệ, dài ít nhất 0,05 giây.');
  }
  if (!Number.isInteger(count) || count < 2 || count > MAX_VIDEO_FRAMES) {
    throw new Error('Chọn từ 2 đến ' + MAX_VIDEO_FRAMES + ' khung hình.');
  }
  const lastTime = duration - Math.min(.016, duration / 100);
  const times = Array.from({ length: count }, (_, index) =>
    Math.min(lastTime, start + (end - start) * index / (loop ? count : count - 1)));
  const frameMs = Math.min(MAX_FRAME_MS, Math.max(MIN_FRAME_MS, Math.round((end - start) * 100 / count) * 10));
  return { times, frameMs };
}

function waitForVideo(video: HTMLVideoElement, event: 'loadeddata' | 'seeked', signal: AbortSignal, start: () => void) {
  return new Promise<void>((resolve, reject) => {
    function cleanup() {
      clearTimeout(timeout);
      video.removeEventListener(event, ready);
      video.removeEventListener('error', failed);
      signal.removeEventListener('abort', stopped);
    }
    function ready() { cleanup(); resolve(); }
    function failed() { cleanup(); reject(new Error('Trình duyệt không đọc được video. Hãy thử MP4 (H.264) hoặc WebM.')); }
    function stopped() { cleanup(); reject(new DOMException('Đã hủy tách khung.', 'AbortError')); }
    const timeout = setTimeout(failed, 8000);
    if (signal.aborted) { stopped(); return; }
    video.addEventListener(event, ready, { once: true });
    video.addEventListener('error', failed, { once: true });
    signal.addEventListener('abort', stopped, { once: true });
    try { start(); } catch { failed(); }
  });
}

export async function videoDuration(video: HTMLVideoElement, signal: AbortSignal) {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  // Some WebM files only report their duration after seeking to the end.
  const beyondEnd = 1e9;
  await waitForVideo(video, 'seeked', signal, () => { video.currentTime = beyondEnd; });
  const duration = Number.isFinite(video.duration) ? video.duration : video.currentTime;
  if (!Number.isFinite(duration) || duration <= 0 || duration >= beyondEnd) throw new Error('Không đọc được thời lượng video.');
  await waitForVideo(video, 'seeked', signal, () => { video.currentTime = 0; });
  return duration;
}

function drawingSurface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ tách khung hình.');
  return { canvas, ctx };
}

type Bounds = { left: number; top: number; right: number; bottom: number };

function removeDarkBackground({ data }: ImageData) {
  for (let index = 0; index < data.length; index += 4) {
    const r = data[index], g = data[index + 1], b = data[index + 2];
    const bright = Math.max(r, g, b);
    const chroma = bright - Math.min(r, g, b);
    const alpha = Math.min(1, Math.max(0, (bright - 32) / 28, (chroma - 7) / 23));
    if (alpha > 0 && alpha < 1) {
      for (let channel = 0; channel < 3; channel++) data[index + channel] = (data[index + channel] - 23 * (1 - alpha)) / alpha;
    }
    data[index + 3] = Math.round(alpha * 255);
  }
}

function includeAlphaBounds({ data, width }: ImageData, bounds: Bounds) {
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] < 128) continue;
    const pixel = (index - 3) / 4;
    const x = pixel % width, y = Math.floor(pixel / width);
    bounds.left = Math.min(bounds.left, x);
    bounds.top = Math.min(bounds.top, y);
    bounds.right = Math.max(bounds.right, x + 1);
    bounds.bottom = Math.max(bounds.bottom, y + 1);
  }
}

export function videoSubjectCrop(frames: Pick<ImageData, 'data' | 'width' | 'height'>[]): Bounds | undefined {
  const first = frames[0];
  if (!first) return;
  const bounds = { left: first.width, top: first.height, right: 0, bottom: 0 };
  for (const frame of frames) {
    const region = subjectBounds(frame);
    if (!region) continue;
    bounds.left = Math.min(bounds.left, region.left);
    bounds.top = Math.min(bounds.top, region.top);
    bounds.right = Math.max(bounds.right, region.right);
    bounds.bottom = Math.max(bounds.bottom, region.bottom);
  }
  if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) return;
  const padding = Math.max(2, Math.ceil(Math.max(bounds.right - bounds.left, bounds.bottom - bounds.top) * .04));
  return {
    left: Math.max(0, bounds.left - padding),
    top: Math.max(0, bounds.top - padding),
    right: Math.min(first.width, bounds.right + padding),
    bottom: Math.min(first.height, bounds.bottom + padding),
  };
}

export async function extractVideoFrames(file: File, options: VideoFrameOptions, signal: AbortSignal) {
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    await waitForVideo(video, 'loadeddata', signal, () => { video.src = url; });
    const { times, frameMs } = videoFramePlan(await videoDuration(video, signal), options);
    const scale = DECODE_SIZE / Math.max(video.videoWidth, video.videoHeight);
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const { canvas, ctx } = drawingSurface(width, height);
    const output = drawingSurface(OUTPUT_SIZE, OUTPUT_SIZE);
    output.ctx.imageSmoothingQuality = 'high';
    const keyed = options.background !== 'none';
    let bounds: Bounds = keyed
      ? { left: width, top: height, right: 0, bottom: 0 }
      : { left: 0, top: 0, right: width, bottom: height };
    const frames: ImageData[] = [];
    for (const time of times) {
      signal.throwIfAborted();
      if (Math.abs(video.currentTime - time) > .001) {
        await waitForVideo(video, 'seeked', signal, () => { video.currentTime = time; });
      }
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(video, 0, 0, width, height);
      const frame = ctx.getImageData(0, 0, width, height);
      if (options.background === 'dark') removeDarkBackground(frame);
      if (options.background === 'white' && !removeWhiteBackground(frame, true)) {
        throw new Error('Không tìm thấy nền trắng đều nối với mép video. Hãy chọn đoạn có nền trắng trơn hoặc đổi chế độ tách nền.');
      }
      if (keyed && !options.cropToSubject) includeAlphaBounds(frame, bounds);
      frames.push(frame);
    }
    if (keyed && options.cropToSubject) {
      bounds = videoSubjectCrop(frames) ?? bounds;
    }
    const cropWidth = bounds.right - bounds.left;
    const cropHeight = bounds.bottom - bounds.top;
    if (cropWidth <= 0 || cropHeight <= 0) throw new Error('Không thấy hình sau khi tách nền. Hãy kiểm tra màu nền và đoạn video đã chọn.');
    const fit = (OUTPUT_SIZE - 8) / Math.max(cropWidth, cropHeight);
    const targetWidth = Math.round(cropWidth * fit), targetHeight = Math.round(cropHeight * fit);
    const base = file.name.replace(/\.[^.]+$/, '').trim() || 'video';
    const uploads = frames.map((frame, index) => {
      ctx.putImageData(frame, 0, 0);
      output.ctx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      output.ctx.drawImage(canvas, bounds.left, bounds.top, cropWidth, cropHeight,
        Math.floor((OUTPUT_SIZE - targetWidth) / 2), Math.floor((OUTPUT_SIZE - targetHeight) / 2), targetWidth, targetHeight);
      return { name: base + '-' + String(index + 1).padStart(2, '0') + '.png', data: output.canvas.toDataURL('image/png') };
    });
    return { uploads, frameMs };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
