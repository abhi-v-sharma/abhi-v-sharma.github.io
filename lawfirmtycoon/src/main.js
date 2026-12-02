// main.js — boots the game and runs the main loop.
//
// The game moves between three "screens":
//   'title'  the title screen and its menu (title.js)
//   'tour'   the guided tour for new players (tour.js)
//   'play'   the game itself
//
// Two clocks run here:
//   * the RENDER loop (requestAnimationFrame, ~60 fps) redraws the office so
//     animations stay smooth even when the game is paused;
//   * the SIMULATION advances one working day every CONFIG.msPerDay[speed] ms,
//     but only on the 'play' screen.

import { CONFIG } from './config.js';
import { loadSprites, installUiSkin } from './sprites.js';
import { newGame, save, load } from './state.js';
import { tick } from './sim.js';
import { drawOffice, VIEW_W, VIEW_H } from './render.js';
import {
  initUI, refresh, toast, openEvent, openRaise, openMessage, closeModal, isModalOpen, selectAttorney, setTab,
} from './ui.js';
import { showTitle, hideTitle } from './title.js';
import { runTour } from './tour.js';

const game = {
  state: null,
  screen: 'title',
  speed: 1,           // 0 = paused, 1..3 = faster
  modalOpen: false,
  selectedId: null,
  setSpeed(n) { this.speed = n; refresh(); },
  save() { if (this.state && !this.state.gameOver) save(this.state); },

  showTitle() {
    this.save();
    this.screen = 'title';
    showTitle(this);
  },

  // Title menu → "New Game" → name entry → here.
  newGame(name, look) {
    this.state = newGame(name, look);
    this.selectedId = this.state.attorneys[0].id;
    this.speed = 0;
    this.screen = 'tour';
    hideTitle();
    setTab('cases');
    refresh();
    runTour(this, () => {
      this.screen = 'play';
      this.save();
      setTab('cases');
      this.setSpeed(1);
    });
  },

  // Title menu → "Load Game".
  loadGame() {
    const saved = load();
    if (!saved || saved.gameOver) return false;
    this.state = saved;
    this.selectedId = saved.attorneys[0].id;
    this.speed = 0;            // start paused so you can get your bearings
    this.screen = 'play';
    hideTitle();
    refresh();
    if (saved.pendingEvent) openEvent();
    return true;
  },

  handleNotices(notices) {
    for (const n of notices) {
      if (n.big) {
        if (this.state.gameOver) {
          openMessage('Bankrupt', n.msg + ` You won ${this.state.stats.won} cases before closing your doors.`,
            'Back to title', () => { closeModal(); this.showTitle(); });
        } else {
          openMessage('Big News', n.msg);
        }
      } else {
        toast(n.msg, n.type);
      }
    }
  },
};

// Handy for learning/debugging: open the browser console and try
//   game.state.cash = 100000
window.game = game;

async function boot() {
  await loadSprites();
  installUiSkin();

  const canvas = document.getElementById('office');
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  initUI(game);
  game.showTitle();

  // Click an attorney in the office to select them.
  const hits = [];
  canvas.addEventListener('click', (e) => {
    if (game.screen !== 'play') return;
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * VIEW_W;
    const y = ((e.clientY - r.top) / r.height) * VIEW_H;
    const h = hits.find((h) => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h);
    if (h) selectAttorney(h.id);
  });

  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const dt = now - last;
    last = now;
    const s = game.state;

    if (s && game.screen === 'play' && !isModalOpen() && game.speed > 0 && !s.gameOver) {
      acc += dt;
      const msPerDay = CONFIG.msPerDay[game.speed];
      if (acc >= msPerDay) {
        acc = 0;
        const notices = tick(s);
        game.handleNotices(notices);
        if (s.day % CONFIG.daysPerWeek === 0) game.save();   // autosave weekly
        if (s.pendingEvent && !isModalOpen()) openEvent();
        else if (s.raiseRequests?.length && !isModalOpen()) openRaise();
        refresh();
      }
    }

    if (s) drawOffice(ctx, s, now, game.selectedId, hits);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Keyboard: space = pause/resume, 1-3 = speed (only while playing).
  document.addEventListener('keydown', (e) => {
    if (game.screen !== 'play' || e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); game.setSpeed(game.speed ? 0 : 1); }
    if (['Digit1', 'Digit2', 'Digit3'].includes(e.code)) game.setSpeed(Number(e.key));
  });
  window.addEventListener('beforeunload', () => { if (game.screen === 'play') game.save(); });
}

boot().catch((err) => {
  console.error(err);
  document.body.innerHTML = `<pre style="padding:20px">Failed to start: ${err.message}\n\n` +
    `Tip: open this game through a local web server (see README), not by double-clicking index.html.</pre>`;
});
