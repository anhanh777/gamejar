import { useEffect, useRef, useState } from 'react';

const launchUrl = '/j2me-runtime/run.html?fractionScale=1&mobile=1';
const slowAfterMs = 20_000;
type LaunchState = 'loading' | 'slow' | 'ready' | 'failed';

export function JarPlayer({ jar, revision, onPlayWeb }: { jar: string; revision: string; onPlayWeb: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<LaunchState>('loading');

  useEffect(() => {
    const start = Date.now();
    const timer = window.setInterval(() => {
      const doc = frame.current?.contentDocument;
      const loading = doc?.getElementById('loading');
      if (loading?.hidden) {
        setStatus('ready');
        window.clearInterval(timer);
      } else if (/crash/i.test(loading?.textContent ?? '') ||
        (doc?.readyState === 'complete' && doc.URL !== 'about:blank' && !loading)) {
        setStatus('failed');
        window.clearInterval(timer);
      } else if (Date.now() - start >= slowAfterMs) {
        setStatus('slow');
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [attempt]);

  return <section className="panel jar-player" aria-label="Chạy JAR">
    <header className="jar-player-header">
      <strong>{jar}</strong>
      <a href={launchUrl} target="_blank" rel="noopener">Mở JAR ở tab riêng</a>
      <a href={'https://github.com/zb3/freej2me-web/tree/' + revision}>FreeJ2ME Web</a>
      <a href="https://cheerpj.com/">Built with CheerpJ</a>
    </header>
    {status !== 'ready' && <div className="jar-launch-status">
      <p role={status === 'failed' ? 'alert' : 'status'}>{
        status === 'failed' ? 'Không khởi động được JAR.' :
          status === 'slow' ? 'Bộ chạy JAR đang tải lâu. Bạn có thể chờ thêm, thử lại hoặc chuyển sang bản web.' :
            'Đang tải bộ chạy Java. Lần mở đầu có thể mất một lúc.'
      }</p>
      {(status === 'slow' || status === 'failed') && <div className="sheet-actions">
        <button type="button" className="btn btn-secondary" onClick={() => {
          setStatus('loading');
          setAttempt((current) => current + 1);
        }}>Thử lại</button>
        <button type="button" className="btn btn-primary" onClick={onPlayWeb}>Chuyển sang bản web</button>
      </div>}
    </div>}
    <iframe key={attempt} ref={frame} title="Màn chơi JAR" src={launchUrl} />
  </section>;
}
