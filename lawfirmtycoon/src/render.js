// render.js — draws the office scene on the canvas, using only sprites.
//
// The canvas is a 640x384 "virtual screen": 20 x 12 tiles of 32 px.
// CSS scales it to fit with `image-rendering: pixelated`, which keeps the
// pixel art crisp instead of blurry.
//
// Sprites come in different sizes (a desk is 48x32, a person 32x40), so most
// things are "anchored": placed so their bottom edge sits on the floor tile.

import { drawSprite, spriteSize } from './sprites.js';
import { OFFICE_TIERS, has } from './office.js';

export const VIEW_W = 640;
export const VIEW_H = 384;
export const T = 32;
const COLS = VIEW_W / T; // 20
const ROWS = VIEW_H / T; // 12

// Where the clouds hang in the sky (in canvas pixels).
export const CLOUDS = [[48, 36], [240, 80], [400, 24], [560, 112], [120, 140]];

// Sky, clouds and city skyline. Also used by the title screen.
export function drawBackdrop(ctx) {
  for (let x = 0; x < COLS; x++) {
    for (let y = 0; y < ROWS; y++) {
      drawSprite(ctx, y < 6 ? 'sky' : y === 6 ? 'city_top' : 'city', x * T, y * T);
    }
  }
  for (const [cx, cy] of CLOUDS) drawSprite(ctx, 'cloud', cx, cy);
}

// Draw a sprite centred on a tile column with its bottom at pixel row `bottom`.
function drawAnchored(ctx, name, tileX, bottom) {
  const { w, h } = spriteSize(name);
  drawSprite(ctx, name, tileX * T + (T - w) / 2, bottom - h);
}

// Work out where the room, desks and furniture go for an office tier.
export function layout(tierIndex) {
  const tier = OFFICE_TIERS[tierIndex];
  const x0 = Math.floor((COLS - tier.w) / 2);
  const y0 = ROWS - tier.h;
  const x1 = x0 + tier.w - 1;          // last column inside the room
  const floorTop = y0 + 3;

  const desks = [];
  for (let row = floorTop + 1; row <= ROWS - 2; row += 3) {
    for (let col = x0 + 1; col <= x1 - 2; col += 3) desks.push({ x: col, y: row });
  }
  desks.length = Math.min(desks.length, tier.desks);

  // Furniture spots, in tiles.
  const slots = {
    door:     { x: x0,                    y: y0 + 2 },
    art:      { x: x0 + Math.floor(tier.w / 2), y: y0 + 1 },
    library:  { x: x1 - 2,                y: y0 + 2 },
    research: { x: x1 - 3 < x0 + 1 ? x0 + 1 : x1 - 3, y: y0 + 2 },
    trophy:   { x: x0 + 2,                y: y0 + 2 },
    coffee:   { x: x1,                    y: floorTop },
    cooler:   { x: x1,                    y: floorTop + 2 },
    plant:    { x: x0,                    y: ROWS - 1 },
    couch:    { x: x0 + Math.floor(tier.w / 2), y: ROWS - 1 },
    podium:   { x: x1 - 1,                y: ROWS - 1 },
  };
  return { tier, x0, y0, x1, floorTop, desks, slots };
}

const UPGRADE_SPRITES = {
  plant: 'plant', coffee: 'coffee', cooler: 'cooler', research: 'server',
  library: 'bookshelf', couch: 'couch', art: 'painting', podium: 'podium',
};

// `hits` is filled with clickable rectangles so the UI can tell which
// attorney was clicked.
export function drawOffice(ctx, state, t, selectedId, hits) {
  const L = layout(state.officeTier);
  hits.length = 0;

  drawBackdrop(ctx);

  // Walls and floor.
  for (let x = L.x0; x <= L.x1; x++) {
    drawSprite(ctx, 'wall_top', x * T, L.y0 * T);
    const windowHere = (x - L.x0) % 3 === 1 && x !== L.slots.art.x;
    drawSprite(ctx, windowHere ? 'wall_window' : 'wall', x * T, (L.y0 + 1) * T);
    drawSprite(ctx, 'wall_base', x * T, (L.y0 + 2) * T);
    for (let y = L.floorTop; y < ROWS; y++) drawSprite(ctx, L.tier.floor, x * T, y * T);
  }
  drawAnchored(ctx, 'door', L.slots.door.x, L.floorTop * T);

  // Furniture you bought. Wall-mounted art is centred on its tile; things
  // standing against the wall sit on the floor line; the rest stand on their tile.
  const items = Object.entries(UPGRADE_SPRITES)
    .filter(([id]) => has(state, id))
    .map(([id, sprite]) => ({ sprite, ...L.slots[id] }));
  if (state.stats.won >= 10) items.push({ sprite: 'trophy', ...L.slots.trophy });
  for (const it of items.filter((i) => i.y < L.floorTop)) {
    if (it.sprite === 'painting') {
      const { w, h } = spriteSize(it.sprite);
      drawSprite(ctx, it.sprite, it.x * T + (T - w) / 2, it.y * T + (T - h) / 2);
    } else {
      drawAnchored(ctx, it.sprite, it.x, L.floorTop * T + 6);
    }
  }

  // Desks and attorneys, interleaved with floor furniture row by row (back to front).
  const deskDraws = L.desks.map((d, i) => ({ ...d, a: state.attorneys[i] }));
  const floorItems = items.filter((it) => it.y >= L.floorTop);
  const rows = [...new Set([...deskDraws.map((d) => d.y), ...floorItems.map((f) => f.y)])].sort((a, b) => a - b);
  const bob = (speed) => Math.round(Math.sin(t / speed) * 1.5);

  for (const row of rows) {
    for (const it of floorItems.filter((f) => f.y === row)) drawAnchored(ctx, it.sprite, it.x, (it.y + 1) * T - 2);
    for (const d of deskDraws.filter((d) => d.y === row)) {
      const px = d.x * T, py = d.y * T;
      const a = d.a;
      if (a && !a.cle) {
        const working = a.caseId != null && a.burnout === 0;
        const frame = working && Math.floor(t / 250 + a.id) % 2 ? 1 : 0;
        drawSprite(ctx, `${a.sprite}_${frame}`, px, py - 28);
        hits.push({ id: a.id, x: px - 8, y: py - 28, w: 48, h: 72 });
      }
      drawSprite(ctx, 'desk', px - 8, py);
      if (a) {
        const bubble = a.cle ? 'bubble_book' : a.burnout > 0 ? 'bubble_zzz' : a.energy < 25 ? 'bubble_bang' : null;
        if (bubble) drawSprite(ctx, bubble, px + 20, py - 50 + (a.cle ? 18 : 0) + bob(300));
        if (a.id === selectedId) drawSprite(ctx, 'cursor', px + 8, py - 42 + bob(150));
      }
    }
  }
}
