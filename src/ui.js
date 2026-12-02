// ui.js — the HUD, the side panel tabs, and pop-up modals (all plain DOM).
//
// Pattern used here: each tab is a function that RETURNS an HTML string built
// from the current state. Buttons carry a `data-action` attribute, and one
// click listener on the panel looks at that attribute and calls the matching
// function in sim.js. Simple, and easy to follow when debugging.

import { CONFIG, SKILLS } from './config.js';
import { money, pct, clamp } from './util.js';
import { spriteEl, spriteHTML, parts, lookName } from './sprites.js';
import { teamOf, attorney } from './state.js';
import { winChance, estimateDays, completion } from './cases.js';
import { OFFICE_TIERS, UPGRADES, CLE_COURSES, cleCost, cleDays, has } from './office.js';
import { available, refusalReason, signingBonus, talentCap, xpToNext, salaryFor } from './staff.js';
import * as sim from './sim.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

let G = null;        // the game controller from main.js: { state, setSpeed, ... }
let tab = 'cases';
let pointerHeld = false;
let dirty = false;

const SKILL = Object.fromEntries(SKILLS.map((s) => [s.key, s]));

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------
export function initUI(game) {
  G = game;

  document.addEventListener('pointerdown', () => (pointerHeld = true));
  document.addEventListener('pointerup', () => {
    pointerHeld = false;
    if (dirty) setTimeout(refresh, 0);
  });

  // Static HUD icons
  $('#cashIcon').appendChild(spriteEl('coin', 2));
  $('#morLeft').appendChild(spriteEl('icon_horns', 2));
  $('#morRight').appendChild(spriteEl('icon_halo', 2));

  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    tab = b.dataset.tab;
    refresh();
  });
  document.body.addEventListener('click', onAction);
  refresh();
}

export function setTab(name) {
  tab = name;
  refresh();
}

export function selectAttorney(id) {
  G.selectedId = id;
  tab = 'staff';
  refresh();
}

function act(result) {
  if (result && result.msg) toast(result.msg, result.ok ? 'good' : 'bad');
  refresh();
}

function onAction(e) {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const s = G.state;
  const id = Number(el.dataset.id);
  switch (el.dataset.action) {
    case 'speed': G.setSpeed(Number(el.dataset.speed)); break;
    case 'take': openStaffing(id, true); break;
    case 'staff': openStaffing(id, false); break;
    case 'drop':
      if (confirmInline(el, 'Really withdraw?')) act(sim.dropCase(s, id));
      break;
    case 'hire': act(sim.hire(s, id)); break;
    case 'fire':
      if (confirmInline(el, `Pay severance?`)) act(sim.fire(s, id));
      break;
    case 'train': openTraining(id); break;
    case 'buy': act(sim.buyUpgrade(s, el.dataset.upgrade)); break;
    case 'move': act(sim.upgradeOffice(s)); break;
    case 'select': G.selectedId = id; tab = 'staff'; refresh(); break;
    case 'save': G.save(); toast('Game saved.', 'good'); break;
    case 'title': G.showTitle(); break;
  }
}

// Two-click confirmation without browser dialogs.
function confirmInline(el, question) {
  if (el.dataset.armed) return true;
  el.dataset.armed = '1';
  el.textContent = question;
  setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; refresh(); } }, 2500);
  return false;
}

// ---------------------------------------------------------------------------
// Refresh: HUD every time, panel only when not mid-click
// ---------------------------------------------------------------------------
export function refresh() {
  if (!G || !G.state) return;
  const s = G.state;
  renderHUD(s);
  if (pointerHeld) { dirty = true; return; }
  dirty = false;

  document.querySelectorAll('#tabs [data-tab]').forEach((b) =>
    b.classList.toggle('on', b.dataset.tab === tab));

  const body = $('#tabBody');
  const html = TABS[tab](s);
  if (body.innerHTML !== html) {
    const scroll = body.scrollTop;
    body.innerHTML = html;
    body.scrollTop = scroll;
  }
  renderTicker(s);
}

function renderHUD(s) {
  $('#firmName').textContent = s.firmName;
  $('#date').textContent = sim.dateLabel(s.day);
  $('#cash').textContent = money(s.cash);
  $('#cash').classList.toggle('neg', s.cash < 0);
  $('#burn').textContent = `-${money(sim.weeklyCosts(s).total)}/wk`;

  // Prestige: 10 stars, with half stars for the fractional part.
  const stars = $('#stars');
  const key = s.prestige.toFixed(1);
  if (stars.dataset.key !== key) {
    stars.dataset.key = key;
    stars.innerHTML = '';
    for (let i = 0; i < CONFIG.maxPrestige; i++) {
      const fill = s.prestige - i;
      const name = fill >= 1 ? 'star_full' : fill >= 0.5 ? 'star_half' : 'star_empty';
      stars.appendChild(spriteEl(name, 1.5));
    }
    stars.title = `Prestige ${s.prestige.toFixed(2)} / 10`;
  }

  const m = clamp(s.morality, 0, 100);
  $('#morFill').style.width = m + '%';
  $('#morFill').style.background = m < 30 ? '#ff004d' : m < 70 ? '#ffa300' : '#00e436';
  $('#morVal').textContent = Math.round(m);

  document.querySelectorAll('[data-action="speed"]').forEach((b) =>
    b.classList.toggle('on', Number(b.dataset.speed) === G.speed));
}

// News feed: everything from the last few weeks, newest first, scrollable.
function renderTicker(s) {
  const feed = $('#feed');
  const recent = s.log.filter((l) => l.day > s.day - CONFIG.feedDays);
  const html = recent.length
    ? recent.map((l) => `<div class="item ${l.type}"><span class="when">${sim.shortDate(l.day)}</span><span>${esc(l.msg)}</span></div>`).join('')
    : '<div class="empty">Nothing yet. Take a case!</div>';
  if (feed.innerHTML !== html) {
    const atTop = feed.scrollTop < 4;
    const keep = feed.scrollTop;
    feed.innerHTML = html;
    // Stay at the top for new items, unless you've scrolled down to read.
    feed.scrollTop = atTop ? 0 : keep;
  }
}

// ---------------------------------------------------------------------------
// Little building blocks
// ---------------------------------------------------------------------------
const icon = (name, scale = 1.5, title = '') => spriteHTML(name, scale, 'inline', title);

// Head-and-shoulders crop of an attorney sprite (people are 32x40 on the sheet).
const portrait = (a, scale = 1, title = '') =>
  spriteEl(`${a.sprite}_0`, scale, 'inline portrait', 26).outerHTML.replace('<span ', `<span title="${title}" `);

function bar(frac, cls = '') {
  return `<div class="bar ${cls}"><div style="width:${clamp(frac, 0, 1) * 100}%"></div></div>`;
}

function kindBadge(c) {
  if (c.kind === 'dubious') return `<span class="badge dubious">${icon('icon_horns', 1)} Dubious</span>`;
  if (c.kind === 'righteous') return `<span class="badge righteous">${icon('icon_halo', 1)} Righteous</span>`;
  return '';
}

function needsHTML(c) {
  return Object.entries(c.needs).map(([k, v]) =>
    `<span class="need" title="${SKILL[k].label} difficulty">${icon(SKILL[k].icon, 1)}${v}</span>`).join('');
}

function skillsHTML(a, showXp = false) {
  return SKILLS.map((sk) => {
    const lvl = a.skills[sk.key];
    const next = xpToNext(a, sk.key);
    const xp = showXp && next ? bar(a.xp[sk.key] / next, 'xp') : '';
    return `<span class="skill" title="${sk.label}">${icon(sk.icon, 1)}<b>${lvl}</b>${xp}</span>`;
  }).join('');
}

function statusOf(s, a) {
  if (a.cle) return `At training (${a.cle.daysLeft}d)`;
  if (a.burnout > 0) return `Burned out (${a.burnout}d)`;
  if (a.caseId != null) {
    const c = s.active.find((x) => x.id === a.caseId);
    return c ? `On: ${c.title}` : 'Working';
  }
  return 'Available';
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
const TABS = {
  cases(s) {
    const active = s.active.map((c) => {
      const team = teamOf(s, c);
      const p = winChance(s, c, team, 1);
      const bars = Object.keys(c.needs).map((k) =>
        `<div class="prog">${icon(SKILL[k].icon, 1)}${bar(c.progress[k] / c.work[k])}</div>`).join('');
      const faces = team.map((a) => portrait(a, 1, esc(a.name))).join('') || '<em>No one assigned!</em>';
      return `<div class="card">
        <div class="row"><b>${esc(c.title)}</b>${kindBadge(c)}</div>
        <div class="row small meta">Tier ${c.tier} · ${c.daysLeft} days left · ${money(c.fee * c.mods.feeMult)} · Odds if finished: ${pct(p)}</div>
        ${bars}
        <div class="row"><span class="faces">${faces}</span>
          <span><button data-action="staff" data-id="${c.id}">Staff</button>
          <button class="danger" data-action="drop" data-id="${c.id}">Withdraw</button></span></div>
      </div>`;
    }).join('') || '<p class="muted">No active cases. Take one from the offers below.</p>';

    const offers = s.board.map((c) => {
      const locked = s.prestige < c.reqPrestige;
      const mor = c.moralityDelta ? `<span class="${c.moralityDelta > 0 ? 'pos' : 'neg'}">Morality ${c.moralityDelta > 0 ? '+' : ''}${c.moralityDelta}</span>` : '';
      return `<div class="card offer ${c.kind} ${locked ? 'locked' : ''}" ${locked ? '' : `data-action="take" data-id="${c.id}" title="Click to read and staff this case (pauses time)"`}>
        <div class="row"><b>${esc(c.title)}</b>${kindBadge(c)}</div>
        <div class="row small meta">Tier ${c.tier} · ${needsHTML(c)} · up to ${c.maxStaff} staff · ${c.duration} days</div>
        <div class="row small meta">
          <span>${c.proBono ? 'Pro bono ($0)' : money(c.fee)}</span>
          <span>${icon('star_full', 1)} +${c.prestigeGain.toFixed(2)}${c.highProfile ? '' : ' (low profile)'}</span>
          ${mor}
        </div>
        <div class="row small"><span class="muted">Offer expires in ${c.offerDays}d</span>
          ${locked ? `<span class="neg">Requires ${c.reqPrestige}★</span>`
                   : `<button data-action="take" data-id="${c.id}">Take case</button>`}</div>
      </div>`;
    }).join('');

    return `<h3>Active Cases</h3>${active}<h3>Case Offers</h3>${offers}`;
  },

  staff(s) {
    const tier = OFFICE_TIERS[s.officeTier];
    return `<h3>Your Attorneys (${s.attorneys.length}/${tier.desks} desks)</h3>` +
      s.attorneys.map((a) => `<div class="card ${a.id === G.selectedId ? 'selected' : ''}">
        <div class="row"><span>${portrait(a, 1.5)} <b>${esc(a.name)}</b>${a.isPlayer ? ' <span class="badge">You</span>' : ''}</span>
          <span class="small">${a.isPlayer ? 'Owner' : money(a.salary) + '/wk'}</span></div>
        <div class="row skills">${skillsHTML(a, true)}</div>
        <div class="row small meta">Energy ${bar(a.energy / 100, 'energy')} ${Math.round(a.energy)}</div>
        ${!a.isPlayer && salaryFor(a.skills) > a.salary ? `<div class="row small neg">Underpaid: market rate is ${money(salaryFor(a.skills))}/wk</div>` : ''}
        <div class="row small"><span class="muted">${esc(statusOf(s, a))} · W${a.wins}/L${a.losses}</span>
          <span><button data-action="train" data-id="${a.id}" ${available(a) ? '' : 'disabled'}>Train</button>
          ${a.isPlayer ? '' : `<button class="danger" data-action="fire" data-id="${a.id}">Fire</button>`}</span></div>
      </div>`).join('');
  },

  hire(s) {
    const tier = OFFICE_TIERS[s.officeTier];
    const full = s.attorneys.length >= tier.desks;
    return `<h3>Recruits</h3>
      <p class="small muted">New applicants each week. Your prestige attracts talent up to skill ${talentCap(s)}.
      ${full ? '<br><span class="neg">All desks are full — move to a bigger office to hire.</span>' : ''}</p>` +
      s.candidates.map((a) => {
        const no = refusalReason(s, a);
        const trait = a.trait ? `<span class="badge">${a.trait}</span>` : '';
        return `<div class="card">
          <div class="row"><span>${portrait(a, 1.5)} <b>${esc(a.name)}</b> ${trait}</span>
            <span class="small">${money(a.salary)}/wk</span></div>
          <div class="row skills">${skillsHTML(a)}</div>
          <div class="row small"><span class="muted">Signing bonus ${money(signingBonus(a))}</span>
            ${no ? `<span class="neg">${no}</span>` : `<button data-action="hire" data-id="${a.id}" ${full ? 'disabled' : ''}>Hire</button>`}</div>
        </div>`;
      }).join('');
  },

  office(s) {
    const tier = OFFICE_TIERS[s.officeTier];
    const next = OFFICE_TIERS[s.officeTier + 1];
    const move = next ? `<div class="card">
        <div class="row"><b>Move to: ${next.name}</b><span>${money(next.cost)}</span></div>
        <div class="row small">${next.desks} desks · rent ${money(next.rent)}/wk · requires ${next.reqPrestige}★</div>
        <div class="row"><span></span><button data-action="move" ${s.prestige < next.reqPrestige ? 'disabled' : ''}>Sign the lease</button></div>
      </div>` : '<p class="muted">You have the finest office in the city.</p>';

    const ups = UPGRADES.map((u) => {
      const owned = has(s, u.id);
      const lockedTier = s.officeTier < u.minTier;
      return `<div class="card upgrade ${owned ? 'owned' : ''}">
        <div class="row"><span>${icon(u.sprite, 1)} <b>${u.name}</b></span><span>${owned ? 'Owned' : money(u.cost)}</span></div>
        <div class="row small">${u.desc}</div>
        ${owned ? '' : `<div class="row"><span class="small neg">${lockedTier ? `Needs ${OFFICE_TIERS[u.minTier].name}` : ''}</span>
          <button data-action="buy" data-upgrade="${u.id}" ${lockedTier ? 'disabled' : ''}>Buy</button></div>`}
      </div>`;
    }).join('');

    return `<h3>${tier.name}</h3><p class="small muted">${tier.desks} desks · rent ${money(tier.rent)}/wk</p>${move}
      <h3>Upgrades</h3>${ups}`;
  },

  log(s) {
    const st = s.stats;
    return `<h3>Firm Record</h3>
      <p class="small">Won ${st.won} · Lost ${st.lost} · Lifetime fees ${money(st.earned)}</p>
      <div class="actions"><button data-action="save">Save game</button> <button data-action="title">Quit to title</button></div>
      <h3>Log</h3>` +
      s.log.map((l) => `<div class="log ${l.type}"><span class="muted">${sim.dateLabel(l.day)}</span> ${esc(l.msg)}</div>`).join('');
  },
};

// ---------------------------------------------------------------------------
// Modals (the sim pauses while one is open)
// ---------------------------------------------------------------------------
function openModal(html, onClick, { closable = true } = {}) {
  const m = $('#modal');
  // While any pop-up is open, the clock is stopped (see main.js). Say so.
  const paused = G.screen === 'play' ? '<div class="paused-chip">❚❚ Time paused</div>' : '';
  m.innerHTML = `<div class="dialog">${closable ? '<button class="close" data-m="close">✕</button>' : ''}${paused}${html}</div>`;
  m.hidden = false;
  G.modalOpen = true;
  m.onclick = (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    if (b.dataset.m === 'close') return closeModal();
    onClick(b, e);
  };
}

export function closeModal() {
  $('#modal').hidden = true;
  $('#modal').innerHTML = '';
  G.modalOpen = false;
  refresh();
}

export function isModalOpen() { return !$('#modal').hidden; }

// Staff a case. Used both for taking a new offer and re-staffing an active case.
function openStaffing(caseId, isNew) {
  const s = G.state;
  const c = isNew ? s.board.find((x) => x.id === caseId) : s.active.find((x) => x.id === caseId);
  if (!c) return;
  const picked = new Set(c.team);

  const draw = () => {
    const pool = s.attorneys.filter((a) => available(a) || c.team.includes(a.id));
    const team = [...picked].map((id) => attorney(s, id));
    const p = winChance(s, c, team, 1);
    const days = estimateDays(s, c, team);
    const left = isNew ? c.duration : c.daysLeft;
    const rows = Object.keys(c.needs).map((k) => {
      const best = team.length ? Math.max(...team.map((a) => a.skills[k])) : 0;
      const cls = best >= c.needs[k] ? 'pos' : 'neg';
      return `<tr><td>${icon(SKILL[k].icon, 1.5)} ${SKILL[k].label}</td><td>${c.needs[k]}</td><td class="${cls}">${best || '-'}</td></tr>`;
    }).join('');
    const people = pool.map((a) => {
      const on = picked.has(a.id);
      const full = !on && picked.size >= c.maxStaff;
      return `<button class="pick ${on ? 'on' : ''}" data-m="toggle" data-id="${a.id}" ${full ? 'disabled' : ''}>
        ${portrait(a, 1)} ${esc(a.name)} <span class="skills">${skillsHTML(a)}</span>
        <span class="small">⚡${Math.round(a.energy)}</span></button>`;
    }).join('') || '<p class="muted">Everyone is busy. Free someone up or hire more help.</p>';

    openModal(`
      <h2>${esc(c.title)}</h2>${kindBadge(c)}
      <div class="row small meta">
        <span>Tier ${c.tier}</span>
        <span>${c.proBono ? 'Pro bono ($0)' : money(c.fee * c.mods.feeMult)}</span>
        <span>${icon('star_full', 1)} +${c.prestigeGain.toFixed(2)}${c.highProfile ? '' : ' (low profile)'}</span>
        <span>Deadline ${isNew ? c.duration : c.daysLeft} days</span>
        ${c.moralityDelta ? `<span class="${c.moralityDelta > 0 ? 'pos' : 'neg'}">Morality ${c.moralityDelta > 0 ? '+' : ''}${c.moralityDelta}</span>` : ''}
      </div>
      <p class="small">Pick up to ${c.maxStaff} attorneys. The team's <b>best</b> skill in each area decides
      your odds; <b>more people</b> finish faster. Each attorney works on the task they're best at.</p>
      <table class="needs"><tr><th>Skill</th><th>Needed</th><th>Your best</th></tr>${rows}</table>
      <div class="picks">${people}</div>
      <p>Estimated time: <b class="${days <= left ? 'pos' : 'neg'}">${days === Infinity ? '—' : days + ' days'}</b> of ${left} ·
         Win chance: <b>${pct(p)}</b></p>
      <div class="actions"><button data-m="ok" ${picked.size ? '' : 'disabled'}>${isNew ? 'Take the case' : 'Confirm team'}</button></div>
    `, (b) => {
      if (b.dataset.m === 'toggle') {
        const id = Number(b.dataset.id);
        picked.has(id) ? picked.delete(id) : picked.add(id);
        draw();
      } else if (b.dataset.m === 'ok') {
        const res = isNew ? sim.acceptCase(s, c.id, [...picked]) : sim.setTeam(s, c.id, [...picked]);
        closeModal();
        if (res.msg) toast(res.msg, res.ok ? 'good' : 'bad');
      }
    });
  };
  draw();
}

function openTraining(attorneyId) {
  const s = G.state;
  const a = attorney(s, attorneyId);
  const opts = SKILLS.map((sk) => {
    const lvl = a.skills[sk.key];
    const max = lvl >= 10;
    return `<button class="pick" data-m="cle" data-skill="${sk.key}" ${max || s.cash < cleCost(lvl) ? 'disabled' : ''}>
      ${icon(sk.icon, 2)} <b>${CLE_COURSES[sk.key]}</b><br>
      <span class="small">${sk.label} ${lvl} → ${max ? 'MAX' : lvl + 1} · ${money(cleCost(lvl))} · ${cleDays(lvl)} days away</span></button>`;
  }).join('');
  openModal(`<h2>Training for ${esc(a.name)}</h2>
    <p class="small">Continuing Legal Education. The attorney leaves the office until the course ends.</p>
    <div class="picks">${opts}</div>`, (b) => {
    if (b.dataset.m === 'cle') {
      const res = sim.startCLE(s, a.id, b.dataset.skill);
      closeModal();
      toast(res.msg, res.ok ? 'good' : 'bad');
    }
  });
}

export function openEvent() {
  const s = G.state;
  const cur = sim.currentEvent(s);
  if (!cur) return;
  const { c, ev } = cur;
  const opts = ev.options.map((o, i) => {
    const hint = typeof o.hint === 'function' ? o.hint(c) : o.hint;
    return `<button class="pick" data-m="opt" data-i="${i}"><b>${o.label}</b><br><span class="small">${hint}</span></button>`;
  }).join('');
  openModal(`<div class="evhead">${icon('bubble_bang', 2)}<h2>Case Development</h2></div>
    <p>${esc(ev.text(c))}</p><div class="picks">${opts}</div>`, (b) => {
    if (b.dataset.m === 'opt') {
      const notices = sim.resolveEvent(s, Number(b.dataset.i));
      closeModal();
      G.handleNotices(notices);
    }
  }, { closable: false });
}

export function openRaise() {
  const s = G.state;
  const cur = sim.currentRaise(s);
  if (!cur) return;
  const { a, from, to } = cur;
  const halfway = from + Math.round((to - from) / 20) * 10;
  const grudge = a.grievances ? `<p class="small neg">${esc(a.name)} has been turned down before and is losing patience.</p>` : '';
  openModal(`<div class="evhead">${portrait(a, 2)}<h2>Raise Request</h2></div>
    <p>${esc(a.name)} has been sharpening their skills and asks for a raise from
    <b>${money(from)}</b> to <b>${money(to)}</b> per week.</p>
    <div class="row skills">${skillsHTML(a)}</div>${grudge}
    <div class="picks">
      <button class="pick" data-m="raise" data-c="grant"><b>Grant it</b><br><span class="small">Pay ${money(to)}/week. Happy attorney.</span></button>
      <button class="pick" data-m="raise" data-c="half"><b>Meet them halfway</b><br><span class="small">Pay ${money(halfway)}/week. Small chance they quit.</span></button>
      <button class="pick" data-m="raise" data-c="refuse"><b>Refuse</b><br><span class="small">Keep paying ${money(from)}/week. Real chance they quit.</span></button>
    </div>`, (b) => {
    if (b.dataset.m === 'raise') {
      const res = sim.resolveRaise(s, b.dataset.c);
      closeModal();
      if (res) toast(res.msg, res.ok ? 'good' : 'bad');
    }
  }, { closable: false });
}

// New game: name + character creator.
// Arrows beside the head, face and body cycle hair style, skin tone and outfit;
// the swatches pick a hair colour. The options come from sprites.json ("parts").
const DEFAULT_LOOK = { hair: 'short', colour: 'brown', skin: 'light', outfit: 'suit' };
const LOOK_ROWS = [
  { key: 'hair', list: 'hairStyles', label: 'Hair' },
  { key: 'skin', list: 'skins', label: 'Skin' },
  { key: 'outfit', list: 'outfits', label: 'Outfit' },
];

export function openNewGame(hasSave = false) {
  const P = parts();
  const prev = G.state?.attorneys[0];
  const look = { ...DEFAULT_LOOK, ...(prev?.look || {}) };
  const optionLabel = (row) => P[row.list].find((o) => o.id === look[row.key])?.label || '';

  const arrows = LOOK_ROWS.map((row, i) => `
      <button class="cc-arrow" style="grid-row:${i + 1};grid-column:1" data-m="cycle" data-key="${row.key}" data-dir="-1" aria-label="Previous ${row.label}">◀</button>
      <button class="cc-arrow" style="grid-row:${i + 1};grid-column:3" data-m="cycle" data-key="${row.key}" data-dir="1" aria-label="Next ${row.label}">▶</button>
      <div class="cc-label" style="grid-row:${i + 1};grid-column:4"><label>${row.label}</label><div data-label="${row.key}"></div></div>`).join('');
  const swatches = P.hairColours.map((c) =>
    `<button class="swatch" data-m="colour" data-id="${c.id}" title="${c.label}" style="background:${c.hex}"></button>`).join('');

  openModal(`<h2>Hang Your Shingle</h2>
    <p>You've passed the bar, rented a tiny office, and have ${money(CONFIG.startingCash)} in the bank.
    Build the most prestigious firm in the city — and decide what kind of lawyer you'll be.</p>
    ${hasSave ? '<p class="small neg">Starting over will replace your saved firm.</p>' : ''}
    <div class="creator">
      <div class="cc-grid">${arrows}<div class="cc-preview" style="grid-row:1 / span 3;grid-column:2"></div></div>
      <div class="cc-colours"><label>Hair colour</label><div class="swatches">${swatches}</div></div>
      <button data-m="random">Randomize</button>
    </div>
    <label>Your name: <input id="pname" maxlength="18" value="${esc(prev ? prev.name : 'Abhi')}"></label>
    <div class="actions"><button data-m="start">Open for business</button></div>`, (b) => {
    const m = b.dataset.m;
    if (m === 'cycle') {
      const row = LOOK_ROWS.find((r) => r.key === b.dataset.key);
      const list = P[row.list];
      const i = list.findIndex((o) => o.id === look[row.key]);
      look[row.key] = list[(i + Number(b.dataset.dir) + list.length) % list.length].id;
      drawLook();
    } else if (m === 'colour') {
      look.colour = b.dataset.id;
      drawLook();
    } else if (m === 'random') {
      for (const row of LOOK_ROWS) look[row.key] = pickOne(P[row.list]).id;
      look.colour = pickOne(P.hairColours).id;
      drawLook();
    } else if (m === 'start') {
      const name = ($('#pname').value || 'You').trim();
      closeModal();
      G.newGame(name, { ...look });
    }
  });

  function drawLook() {
    const box = $('#modal .cc-preview');
    box.innerHTML = '';
    box.appendChild(spriteEl(`${lookName(look)}_0`, 4));
    for (const row of LOOK_ROWS) $(`#modal [data-label="${row.key}"]`).textContent = optionLabel(row);
    document.querySelectorAll('#modal .swatch').forEach((sw) => sw.classList.toggle('on', sw.dataset.id === look.colour));
  }
  drawLook();

  const input = $('#pname');
  input.focus();
  input.select();
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('#modal [data-m="start"]').click();
  });
}

const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function openMessage(title, text, button = 'OK', onOk = closeModal) {
  openModal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="actions"><button data-m="ok">${button}</button></div>`,
    (b) => { if (b.dataset.m === 'ok') onOk(); }, { closable: false });
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
export function toast(msg, type = 'info') {
  if (!msg) return;
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  $('#toasts').prepend(t);
  setTimeout(() => t.classList.add('fade'), 3500);
  setTimeout(() => t.remove(), 4200);
}
