// tour.js — a step-by-step guided tour for new players.
//
// Each step points at part of the screen (a CSS selector), shows a small
// pop-up next to it, and waits for a click. To add, remove or reword steps,
// just edit the STEPS list below.

import { setTab } from './ui.js';

const STEPS = [
  { title: 'Welcome!',
    text: (s) => `Congratulations on opening your own practice, ${s.attorneys[0].name}! Let's take a quick tour of the office.` },
  { target: '.firm', title: 'Firm & Calendar',
    text: 'Your firm\'s name and today\'s date. Time moves one working day at a time, five days to a week.' },
  { target: '#hudCash', title: 'Cash',
    text: 'Money in the bank. The number below it is your weekly bills (payroll, rent, subscriptions), paid every Friday. Four weeks in a row in the red and the firm goes bankrupt.' },
  { target: '#hudPrestige', title: 'Prestige',
    text: 'Your reputation, from 0 to 10 stars. Win ambitious cases to earn it. Prestige unlocks bigger cases, bigger offices and better recruits.' },
  { target: '#hudMorality', title: 'Morality',
    text: 'What kind of lawyer are you? Dubious cases pay well but drag this down. Righteous cases raise it. Stray too far either way and there are consequences.' },
  { target: '.speed', title: 'Time Controls',
    text: 'Pause, play, fast and fastest. Shortcuts: Space to pause, 1, 2 and 3 for speed. The game also pauses itself when a decision needs you.' },
  { target: '#office', title: 'Your Office',
    text: 'This is where your attorneys work. Click one to see their details. Speech bubbles mean trouble: "!" is exhausted, "Zz" is burned out, a book means away at training. Furniture you buy appears here too.' },
  { target: '#ticker', title: 'News Feed',
    text: 'The latest happenings at the firm. The full history lives on the Firm tab.' },
  { tab: 'cases', target: '#panel', title: 'Cases',
    text: 'Active cases and new offers. There is always one dubious (red) and one righteous (green) case on the board. Each case needs Drafting, Trial or Appellate skill. Click "Take case" to choose your team.' },
  { tab: 'staff', target: '#panel', title: 'Staff',
    text: 'Your attorneys, including you. Watch their skills and energy. "Train" sends someone to a CLE course for a guaranteed skill point. As hires improve, they\'ll ask for raises. Turn them down and they might quit.' },
  { tab: 'hire', target: '#panel', title: 'Hire',
    text: 'New recruits apply every week. Better ones only apply once your prestige grows. Every hire needs a free desk.' },
  { tab: 'office', target: '#panel', title: 'Office',
    text: 'Move to a bigger office for more desks, and buy upgrades like a coffee machine or law library to help your team work better.' },
  { tab: 'log', target: '#panel', title: 'Firm',
    text: 'Your win/loss record, the full log, and the Save button. The game also autosaves every week.' },
  { title: 'Ready?',
    text: 'That\'s the tour of the office. Good luck with your law career!', button: 'Start practicing' },
];

const $ = (sel) => document.querySelector(sel);

export function runTour(game, onDone) {
  const root = $('#tour');
  root.hidden = false;
  let i = 0;

  function show() {
    const step = STEPS[i];
    if (step.tab) setTab(step.tab);
    const text = typeof step.text === 'function' ? step.text(game.state) : step.text;
    const last = i === STEPS.length - 1;

    root.innerHTML = `
      <div class="spot"></div>
      <div class="tipbox" role="dialog">
        <div class="tipcount">${i + 1} / ${STEPS.length}</div>
        <h2>${step.title}</h2>
        <p>${text}</p>
        <div class="actions">${i === 0 ? '<button class="skip">Skip intro</button>' : '<span></span>'}<button class="next">${step.button || (last ? 'Done' : 'Next ▶')}</button></div>
      </div>`;

    const spot = root.querySelector('.spot');
    const box = root.querySelector('.tipbox');
    const target = step.target && document.querySelector(step.target);

    if (!target) {
      // No target: dim everything and center the pop-up.
      spot.classList.add('none');
      box.classList.add('center');
    } else {
      target.scrollIntoView({ block: 'nearest' });
      const r = target.getBoundingClientRect();
      const pad = 6;
      Object.assign(spot.style, {
        left: r.left - pad + 'px', top: r.top - pad + 'px',
        width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px',
      });
      placeBox(box, r);
    }
  }

  // Put the pop-up beside the highlighted area, keeping it on screen.
  function placeBox(box, r) {
    const bw = box.offsetWidth, bh = box.offsetHeight, gap = 14;
    const vw = window.innerWidth, vh = window.innerHeight;
    let left, top;
    if (r.bottom + gap + bh < vh) { top = r.bottom + gap; left = r.left; }           // below
    else if (r.left - gap - bw > 0) { left = r.left - gap - bw; top = r.top; }        // left
    else if (r.right + gap + bw < vw) { left = r.right + gap; top = r.top; }          // right
    else { top = Math.max(8, r.top - gap - bh); left = r.left; }                       // above
    box.style.left = Math.min(Math.max(8, left), vw - bw - 8) + 'px';
    box.style.top = Math.min(Math.max(8, top), vh - bh - 8) + 'px';
  }

  function finish() {
    root.hidden = true;
    root.innerHTML = '';
    root.onclick = null;
    document.removeEventListener('keydown', onKey);
    onDone();
  }

  function next() {
    i += 1;
    if (i >= STEPS.length) finish();
    else show();
  }

  // Any click on the tour layer (or Enter / Space) moves to the next step.
  function onKey(e) {
    if (e.target.tagName === 'BUTTON') return; // its own click will fire
    if (e.key === 'Enter' || e.code === 'Space') { e.preventDefault(); next(); }
  }
  // "Skip intro" ends the tour; a click anywhere else moves to the next step.
  root.onclick = (e) => (e.target.closest('.skip') ? finish() : next());
  // Wait a moment before listening, so the Enter that started the game
  // doesn't also skip the first step.
  setTimeout(() => document.addEventListener('keydown', onKey), 0);
  show();
}
