// sprites.js — loads the sprite sheet + atlas and draws sprites by name.
//
// The sheet (assets/sprites.png) holds every picture in the game. The atlas
// (assets/sprites.json) says where each named sprite lives on the sheet.
// Code only ever asks for sprites BY NAME, so you can repaint or rearrange
// the sheet without touching any game code — just keep the atlas in sync.

let sheet = null;   // HTMLImageElement
let atlas = null;   // { tileSize, image, parts, sprites: { name: {x,y,w,h} } }

// ---------------------------------------------------------------------------
// Custom characters ("looks").
// A look is written as a name like  look-curly-auburn-olive-blazer  and its
// frames as  look-curly-auburn-olive-blazer_0 / _1, just like any sprite.
// The first time one is asked for, we stack its layers from the sheet onto a
// small canvas and remember it. No new art is invented: every pixel still
// comes from sprites.png.
// ---------------------------------------------------------------------------
const composites = new Map(); // name -> { canvas, url, w, h }

export function lookName({ hair, colour, skin, outfit }) {
  return `look-${hair}-${colour}-${skin}-${outfit}`;
}

export function parts() {
  return atlas.parts;
}

function lookLayers(name) {
  const m = /^look-(\w+)-(\w+)-(\w+)-(\w+)_(\d)$/.exec(name);
  if (!m) return null;
  const [, hair, colour, skin, outfit, frame] = m;
  const layers = [];
  if (atlas.sprites[`p_hairb_${hair}_${colour}`]) layers.push(`p_hairb_${hair}_${colour}`);
  layers.push(`p_body_${outfit}_${frame}`, `p_hands_${skin}_${frame}`, `p_head_${skin}`, `p_hair_${hair}_${colour}`);
  return layers.every((l) => atlas.sprites[l]) ? layers : null;
}

function composite(name) {
  if (composites.has(name)) return composites.get(name);
  const layers = lookLayers(name);
  if (!layers) return null;
  const { w, h } = atlas.sprites[layers[1]];
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  for (const l of layers) {
    const s = atlas.sprites[l];
    ctx.drawImage(sheet, s.x, s.y, s.w, s.h, 0, 0, s.w, s.h);
  }
  const c = { canvas, url: canvas.toDataURL(), w, h };
  composites.set(name, c);
  return c;
}

export async function loadSprites(base = 'assets/') {
  atlas = await (await fetch(base + 'sprites.json')).json();
  sheet = new Image();
  sheet.src = base + atlas.image;
  await sheet.decode();
  return atlas;
}

// ---------------------------------------------------------------------------
// Interface skin. Every sprite named ui_* (panels, buttons, cards, tabs...) is
// cut out of the sheet, doubled in size with hard pixel edges, and handed to
// the stylesheet as a CSS variable:  ui_button  ->  --ui-button.
// style.css then uses them as stretchable "border-image" frames.
// ---------------------------------------------------------------------------
export function installUiSkin(scale = 2) {
  const root = document.documentElement.style;
  for (const [name, s] of Object.entries(atlas.sprites)) {
    if (!name.startsWith('ui_')) continue;
    const c = document.createElement('canvas');
    c.width = s.w * scale; c.height = s.h * scale;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sheet, s.x, s.y, s.w, s.h, 0, 0, c.width, c.height);
    root.setProperty('--' + name.replace(/_/g, '-'), `url(${c.toDataURL()})`);
  }
}

export function spriteSize(name) {
  const c = name.startsWith('look-') && composite(name);
  if (c) return { w: c.w, h: c.h };
  const s = atlas.sprites[name];
  return s ? { w: s.w, h: s.h } : { w: 0, h: 0 };
}

export function hasSprite(name) {
  return !!atlas.sprites[name];
}

// Draw onto a canvas. (x, y) are in the canvas's own pixel units.
export function drawSprite(ctx, name, x, y, scale = 1) {
  if (name.startsWith('look-')) {
    const c = composite(name);
    if (c) ctx.drawImage(c.canvas, Math.round(x), Math.round(y), c.w * scale, c.h * scale);
    return;
  }
  const s = atlas.sprites[name];
  if (!s) { console.warn('Missing sprite:', name); return; }
  ctx.drawImage(sheet, s.x, s.y, s.w, s.h,
    Math.round(x), Math.round(y), s.w * scale, s.h * scale);
}

// Make a DOM element that shows a sprite, for the HUD and menus.
// It uses the same PNG as a CSS background, cropped with background-position.
// `cropH` (optional) shows only the top `cropH` pixels, e.g. a head-and-shoulders portrait.
export function spriteEl(name, scale = 2, extraClass = '', cropH = null) {
  const el = document.createElement('span');
  el.className = 'sprite ' + extraClass;
  const c = name.startsWith('look-') && composite(name);
  if (c) {
    el.style.width = c.w * scale + 'px';
    el.style.height = (cropH ?? c.h) * scale + 'px';
    el.style.backgroundImage = `url(${c.url})`;
    el.style.backgroundSize = `${c.w * scale}px ${c.h * scale}px`;
    return el;
  }
  const s = atlas.sprites[name];
  if (!s) return el;
  el.style.width = s.w * scale + 'px';
  el.style.height = (cropH ?? s.h) * scale + 'px';
  el.style.backgroundImage = `url(assets/${atlas.image})`;
  el.style.backgroundSize = `${sheet.width * scale}px ${sheet.height * scale}px`;
  el.style.backgroundPosition = `${-s.x * scale}px ${-s.y * scale}px`;
  return el;
}

// Same thing as an HTML string, handy inside template literals.
export function spriteHTML(name, scale = 2, extraClass = '', title = '') {
  return spriteEl(name, scale, extraClass).outerHTML.replace(
    '<span ', `<span title="${title}" `);
}
