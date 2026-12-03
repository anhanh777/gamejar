import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const revision = 'c19416e75cbc15f9a27f7e967ee81cb108761e30';
const upstream = 'https://github.com/zb3/freej2me-web.git';
const destination = fileURLToPath(new URL('../public/j2me-runtime/', import.meta.url));
const originalJar = fileURLToPath(new URL('../../vqsv-6.jar', import.meta.url));
const suppliedCheckout = process.env.VQSV_J2ME_CHECKOUT;
const temporaryCheckout = suppliedCheckout ? undefined : mkdtempSync(join(tmpdir(), 'vqsv-j2me-'));
const checkout = suppliedCheckout ? resolve(suppliedCheckout) : temporaryCheckout;
const git = (args) => execFileSync('git', ['-c', 'safe.directory=' + checkout.replaceAll('\\', '/'), '-C', checkout, ...args],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

try {
  if (temporaryCheckout) {
    git(['init', '--quiet']);
    git(['fetch', '--quiet', '--depth', '1', upstream, revision]);
    git(['checkout', '--quiet', '--detach', 'FETCH_HEAD']);
  }
  if (git(['rev-parse', 'HEAD']) !== revision) throw new Error('Unexpected FreeJ2ME Web revision.');

  const jarDirectory = join(destination, 'jar');
  mkdirSync(jarDirectory, { recursive: true });
  for (const name of ['libjs', 'libmedia', 'libmidi', 'src', 'freej2me-web.jar', 'run.html']) {
    cpSync(join(checkout, 'web', name), join(destination, name), { recursive: true });
  }
  cpSync(join(checkout, 'LICENSE'), join(destination, 'LICENSE'));
  cpSync(originalJar, join(jarDirectory, 'game.jar'));
  writeFileSync(join(destination, 'ready.json'), JSON.stringify({ runtime: 'freej2me-web', revision, jar: 'vqsv-6.jar' }));
} finally {
  if (temporaryCheckout) rmSync(temporaryCheckout, { recursive: true, force: true });
}
