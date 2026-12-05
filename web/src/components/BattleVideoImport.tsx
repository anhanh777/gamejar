import { useEffect, useRef, useState } from 'react';
import { Film } from 'lucide-react';
import { MAX_VIDEO_FRAMES, videoDuration, videoFramePlan } from '../services/videoFrames';
import type { VideoBackground, VideoFrameOptions } from '../services/videoFrames';

interface Props {
  label: string;
  loop?: boolean;
  pending: boolean;
  hasFrames: boolean;
  maxFrames?: number;
  uploadLabel?: string;
  initialFile?: File;
  onFileChange?: (file: File | undefined) => void;
  onExtract: (file: File, options: VideoFrameOptions) => Promise<boolean>;
}

export function BattleVideoImport({ label, loop = false, pending, hasFrames, maxFrames = MAX_VIDEO_FRAMES,
  uploadLabel = 'Tải video', initialFile, onFileChange, onExtract }: Props) {
  const [file, setFile] = useState(initialFile);
  const [url, setUrl] = useState<string>();
  const [duration, setDuration] = useState<number>();
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState('');
  const [count, setCount] = useState(String(Math.min(12, maxFrames)));
  const [background, setBackground] = useState<VideoBackground>('none');
  const [error, setError] = useState('');
  const videoProbe = useRef<AbortController>();

  useEffect(() => {
    if (!file) return;
    const source = URL.createObjectURL(file);
    setUrl(source);
    return () => { videoProbe.current?.abort(); URL.revokeObjectURL(source); };
  }, [file]);

  function choose(next: File | undefined) {
    videoProbe.current?.abort();
    setUrl(undefined);
    setDuration(undefined);
    setError('');
    setStart('0');
    setEnd('');
    setFile(next);
    onFileChange?.(next);
  }

  async function readDuration(video: HTMLVideoElement) {
    videoProbe.current?.abort();
    const request = new AbortController();
    videoProbe.current = request;
    try {
      const length = await videoDuration(video, request.signal);
      if (request.signal.aborted) return;
      setDuration(length);
      setEnd(String(Math.floor(length * 1000) / 1000));
    } catch (error) {
      if (!request.signal.aborted) setError(error instanceof Error ? error.message : 'Không đọc được thời lượng video.');
    }
  }

  async function extract() {
    if (!file || duration === undefined || pending) return;
    const options = { start: Number(start), end: Number(end), count: Number(count),
      loop, background };
    try {
      if (options.count > maxFrames) throw new Error('Bộ này nhận tối đa ' + maxFrames + ' khung hình.');
      videoFramePlan(duration, options);
      setError('');
      if (await onExtract(file, options)) choose(undefined);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không tách được video.');
    }
  }

  return <>
    <label className="btn btn-secondary file-button"><Film size={16} /> {uploadLabel}
      <input type="file" accept="video/mp4,video/webm,.mp4,.webm" aria-label={'Tải video · ' + label} disabled={pending}
        onChange={(event) => {
          const next = event.target.files?.[0];
          event.target.value = '';
          if (next) choose(next);
        }} />
    </label>
    {file && url && <section className="battle-video-import" aria-label={'Tách video · ' + label}>
      <header><strong>{file.name}</strong><small className="muted">MP4 (H.264) hoặc WebM</small></header>
      <video controls muted playsInline preload="auto" key={url} src={url}
        aria-label={'Xem video · ' + label}
        onLoadedData={(event) => void readDuration(event.currentTarget)}
        onError={() => setError('Trình duyệt không mở được video. Hãy thử MP4 (H.264) hoặc WebM.')} />
      {duration !== undefined && <div className="battle-video-fields">
        <label>Bắt đầu (giây)<input type="number" min={0} max={duration} step="any" disabled={pending}
          value={start} onChange={(event) => setStart(event.target.value)} /></label>
        <label>Kết thúc (giây)<input type="number" min={0} max={duration} step="any" disabled={pending}
          value={end} onChange={(event) => setEnd(event.target.value)} /></label>
        <label>Số khung<input type="number" min={2} max={maxFrames} step={1} disabled={pending}
          value={count} onChange={(event) => setCount(event.target.value)} /></label>
      </div>}
      <label className="battle-video-check">Tách nền video
        <select value={background} disabled={pending} onChange={(event) => setBackground(event.target.value as VideoBackground)}>
          <option value="none">Giữ nền gốc</option>
          <option value="white">Nền trắng trơn</option>
          <option value="dark">Nền tối đồng nhất</option>
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary"
          disabled={pending || duration === undefined || !start.trim() || !end.trim() || !count.trim()}
          onClick={() => void extract()}>{hasFrames ? 'Tách video và thay bộ ' + label : 'Tách video thành khung'}</button>
        <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => choose(undefined)}>Đóng video</button>
      </div>
    </section>}
  </>;
}
