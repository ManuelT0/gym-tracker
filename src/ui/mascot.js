// Pixel bodybuilder that runs along the top edge of the workout dock.
// Decoration only: hidden from screen readers, lets every tap through, never
// touches app data. Lifting: he runs in, poses, runs off. Resting: a syringe
// chases him, then he chases a pill. Rest over or a new record: he poses.
import { el } from './dom.js';

const CW = 52, CH = 40; // one cell of the sprite sheet, in art pixels
const SCALE = 2; // CSS pixels per art pixel
const H = CH + 2; // stage height, in art pixels
const FRAME_MS = 60;
const STEP = 5; // art pixels per frame
const RUN = 0, FEAR = 1, GREEDY = 2, NEEDLE = 3, PILL = 4, POSE = 5; // sheet rows
const DUST = ['#9BA1AA', '#6B717A', '#3A3F47'];

// [column of the pose row, frames it stays]
const ROUTINE = [[0, 8], [1, 3], [2, 11], [1, 3], [2, 11], [0, 5], [3, 3], [4, 11], [3, 3], [4, 11], [0, 5], [5, 4], [6, 5], [5, 4], [6, 12], [7, 6]];
const ROUTINE_LENGTH = ROUTINE.reduce((n, p) => n + p[1], 0);

const sheet = new Image();
sheet.src = new URL('../../assets/mascot/bodybuilder.png', import.meta.url).href;

function poseAt(frame) {
  let f = frame % ROUTINE_LENGTH;
  for (const [col, n] of ROUTINE) {
    if (f < n) return col;
    f -= n;
  }
  return 0;
}

// getMode() is the rest timer's mode: idle | edit | run | over.
export function createMascot(getMode) {
  const canvas = el('canvas', { class: 'mascot-stage' });
  const node = el('div', { class: 'mascot', 'aria-hidden': 'true' }, [canvas]);
  const ctx = canvas.getContext('2d');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0;
  let scene = '';
  let frame = 0;
  let party = false; // a new record: pose once, whatever the timer says
  let interval = null;

  function sprite(row, col, x, flip) {
    const px = Math.round(x);
    ctx.save();
    if (flip) { ctx.translate(px + CW, 0); ctx.scale(-1, 1); } else ctx.translate(px, 0);
    ctx.drawImage(sheet, col * CW, row * CH, CW, CH, 0, H - CH, CW, CH);
    ctx.restore();
  }

  function dust(x, dir) {
    for (let j = 0; j < 3; j++) {
      const age = (frame + j * 3) % 8;
      const size = age < 4 ? 2 : 1;
      ctx.fillStyle = DUST[Math.min(2, Math.floor(age / 3))];
      ctx.fillRect(Math.round(x - dir * (age * 2 + j * 2)), H - 2 - size - Math.floor(age / 2), size, size);
    }
  }

  const middle = () => Math.round((width - CW) / 2);
  const run = () => frame % 8;

  // Each scene draws one frame and returns true once it is finished.
  const scenes = {
    lift() {
      const stop = Math.ceil((middle() + CW) / STEP);
      if (frame < stop) {
        const x = frame * STEP - CW;
        dust(x + 14, 1); sprite(RUN, run(), x);
      } else if (frame < stop + ROUTINE_LENGTH) {
        sprite(POSE, poseAt(frame - stop), middle());
      } else {
        const x = middle() + (frame - stop - ROUTINE_LENGTH) * STEP;
        if (x < width) { dust(x + 14, 1); sprite(RUN, run(), x); }
        return x > width + STEP * 50; // a short break before the next lap
      }
      return false;
    },
    needle() {
      const x = frame * STEP - CW;
      dust(x + 14, 1);
      sprite(NEEDLE, run(), x - 60 + 6 * Math.sin(frame / 4));
      sprite(FEAR, run(), x);
      ctx.fillStyle = '#8FD4F4';
      for (let j = 0; j < 2; j++) {
        const age = (frame + j * 4) % 8;
        ctx.fillRect(x + 17 - age, 6 - Math.floor(age / 3) + j * 3, 1, 2);
      }
      return x - 70 > width;
    },
    pill() {
      const x = width - frame * STEP;
      const him = x + 34 + 5 * Math.sin(frame / 3);
      dust(him + 38, -1);
      sprite(PILL, run(), x);
      sprite(GREEDY, run(), him, true);
      return him < -CW;
    },
    pose() {
      sprite(POSE, poseAt(frame), middle());
      return party && frame >= ROUTINE_LENGTH;
    }
  };

  function pick() {
    if (party) return 'pose';
    const m = getMode();
    if (m === 'over') return 'pose';
    if (m === 'run') return scene === 'needle' || scene === 'pill' ? scene : 'needle';
    return 'lift';
  }

  function resize() {
    const w = Math.ceil(node.clientWidth / SCALE);
    if (!w || w === width) return;
    width = w;
    canvas.width = w; // also clears it
    canvas.height = H;
    canvas.style.width = w * SCALE + 'px';
    canvas.style.height = H * SCALE + 'px';
  }

  function tick() {
    resize();
    if (!width || !sheet.complete || !sheet.naturalWidth) return;
    const next = pick();
    if (next !== scene) { scene = next; frame = 0; }
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, width, H);
    if (calm.matches) { sprite(POSE, scene === 'pose' ? 2 : 0, middle()); party = false; return; }
    const done = scenes[scene]();
    frame++;
    if (!done) return;
    frame = 0;
    if (scene === 'needle') scene = 'pill';
    else if (scene === 'pill') scene = 'needle';
    else if (party) party = false;
  }

  // Nothing runs while the app is in the background.
  function sync() {
    clearInterval(interval);
    interval = document.visibilityState === 'visible' ? setInterval(tick, FRAME_MS) : null;
  }
  document.addEventListener('visibilitychange', sync);
  sync();

  return {
    node,
    celebrate() { party = true; scene = ''; },
    dispose() {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', sync);
    }
  };
}
