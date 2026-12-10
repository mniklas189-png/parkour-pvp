import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800-italic.css';
import '@fontsource/barlow-condensed/700-italic.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './styles.css';
import { App } from './ui/app';

const bar = document.getElementById('bootbar') as HTMLElement;
const boot = document.getElementById('boot') as HTMLElement;
bar.style.width = '35%';

function webglOk() {
  try { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); } catch { return false; }
}

async function start() {
  if (!webglOk()) {
    boot.innerHTML = '<div style="text-align:center;max-width:420px;padding:20px"><div class="boot-mark">VECTOR<b>/</b>RUSH</div><p style="margin-top:16px;color:#8a929c;font-size:18px">This device or browser does not support WebGL2. Try a recent Chrome, Edge, Firefox or Safari.</p></div>';
    return;
  }
  await document.fonts?.ready;
  bar.style.width = '70%';
  const app = new App(document.getElementById('game') as HTMLCanvasElement, document.getElementById('ui') as HTMLElement);
  (window as any).__vr = app;
  (window as any).__vrShop = await import('./game/shop');
  bar.style.width = '100%';
  setTimeout(() => boot.classList.add('done'), 150);
  setTimeout(() => boot.remove(), 700);
}
start();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
