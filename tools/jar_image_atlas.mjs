import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const isJarImage = (image) => typeof image === 'string' &&
  /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(image);

export function createAtlases(groups, temporary, task) {
  const browser = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].find((path) => path && existsSync(path));
  if (!browser) throw new Error('Cần Chrome hoặc Edge để chuyển ảnh Studio sang PNG của JAR. Có thể đặt CHROME_PATH.');
  const path = join(temporary, task + '-atlas.html');
  writeFileSync(path, `<!doctype html><meta charset="utf-8"><pre id="result"></pre>
    ${groups.map(({ images, size, columns, anchor }) => `<div hidden data-size="${size}" data-columns="${columns}" data-anchor="${anchor}">
      ${images.map((source) => `<img src="${source}">`).join('')}
    </div>`).join('')}
    <script>
    window.addEventListener('load', () => {
      const groups = Array.from(document.querySelectorAll('div'));
      try {
        const output = groups.map((group) => {
          const images = Array.from(group.querySelectorAll('img'));
          const size = Number(group.dataset.size);
          const columns = Number(group.dataset.columns);
          const canvas = document.createElement('canvas');
          canvas.width = columns * size;
          canvas.height = Math.ceil(images.length / columns) * size;
          const context = canvas.getContext('2d');
          context.imageSmoothingEnabled = false;
          for (const [index, image] of images.entries()) {
            if (!image.naturalWidth) throw new Error('invalid image');
            const ratio = size / Math.max(image.width, image.height);
            const width = Math.max(1, Math.round(image.width * ratio));
            const height = Math.max(1, Math.round(image.height * ratio));
            const top = group.dataset.anchor === 'feet' ? size - height : Math.floor((size - height) / 2);
            context.drawImage(image, index % columns * size + Math.floor((size - width) / 2),
              Math.floor(index / columns) * size + top, width, height);
          }
          return canvas.toDataURL('image/png').split(',')[1];
        });
        document.getElementById('result').textContent = output.join('|');
      } finally { groups.forEach((group) => group.remove()); }
    });
  </script>`);
  const dom = execFileSync(browser, [
    '--headless=new', '--no-first-run', '--disable-gpu', '--no-default-browser-check', '--disable-background-networking',
    `--user-data-dir=${join(temporary, task + '-chrome')}`, '--virtual-time-budget=10000', '--dump-dom', pathToFileURL(path).href,
  ], { encoding: 'utf8', timeout: 90000, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  const output = dom.match(/<pre id="result">([A-Za-z0-9+/=|]+)<\/pre>/)?.[1].split('|');
  if (output?.length !== groups.length) throw new Error('Trình duyệt không chuyển được toàn bộ ảnh Studio sang PNG.');
  return output.map((png) => Buffer.from(png, 'base64'));
}
