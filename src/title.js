// title.js — the title screen and main menu.

import { spriteEl } from './sprites.js';
import { load } from './state.js';
import { drawBackdrop, VIEW_W, VIEW_H } from './render.js';
import { dateLabel } from './sim.js';
import { openNewGame, isModalOpen } from './ui.js';
import { VERSION } from './config.js';

const $ = (sel) => document.querySelector(sel);
let built = false;

function build(game) {
  // Background: the same sky/city tiles the office uses, from the sprite sheet.
  const bg = $('#titleBg');
  bg.width = VIEW_W;
  bg.height = VIEW_H;
  const ctx = bg.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  drawBackdrop(ctx);
  $('#version').textContent = VERSION;

  // A little cast of characters above the logo.
  const cast = $('#titleCast');
  for (const name of ['atty_b_0', 'atty_a_0', 'player_0', 'atty_c_0', 'atty_d_0']) {
    cast.appendChild(spriteEl(name, 2, 'bob'));
  }
  $('#titleIcons').append(spriteEl('icon_trial', 3), spriteEl('scales', 3), spriteEl('icon_draft', 3));

  $('#title').addEventListener('click', (e) => {
    const b = e.target.closest('[data-title]');
    if (!b || isModalOpen()) return;
    if (b.dataset.title === 'new') openNewGame(!!loadable());
    if (b.dataset.title === 'load') game.loadGame();
  });
  built = true;
}

function loadable() {
  const s = load();
  return s && !s.gameOver ? s : null;
}

export function showTitle(game) {
  if (!built) build(game);
  const saved = loadable();
  const loadBtn = $('[data-title="load"]');
  loadBtn.disabled = !saved;
  $('#saveHint').textContent = saved
    ? `${saved.firmName} · ${dateLabel(saved.day)} · ${saved.prestige.toFixed(1)}★`
    : 'No saved firm yet.';
  $('#title').hidden = false;
  $('[data-title="new"]').focus();
}

export function hideTitle() {
  $('#title').hidden = true;
}
