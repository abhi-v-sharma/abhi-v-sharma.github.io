// sim.js — the simulation. `tick()` advances the game by one working day.
// Everything the player does (accept, hire, buy...) is also a function here,
// so the UI never changes `state` directly. That keeps the rules in one place.

import { CONFIG, WORK_SKILLS } from './config.js';
import { chance, clamp, money, pick } from './util.js';
import { teamOf, attorney } from './state.js';
import {
  chooseTask, dailyOutput, isComplete, winChance, refillBoard,
} from './cases.js';
import {
  OFFICE_TIERS, UPGRADES, drainMult, restMult, weeklyUpkeep, cleCost, cleDays, CLE_COURSES,
} from './office.js';
import {
  addXp, refreshCandidates, refusalReason, signingBonus, available, salaryFor,
} from './staff.js';
import { EVENTS } from './events.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

export function dateLabel(day) {
  const week = Math.floor(day / CONFIG.daysPerWeek);
  const year = Math.floor(week / 52) + 1;
  return `Year ${year} · Week ${(week % 52) + 1} · ${DAYS[day % CONFIG.daysPerWeek]}`;
}

// Short form for the news feed, e.g. "Wk 3 Tue".
export function shortDate(day) {
  const week = Math.floor(day / CONFIG.daysPerWeek);
  return `Wk ${(week % 52) + 1} ${DAYS[day % CONFIG.daysPerWeek]}`;
}

export function log(state, msg, type = 'info') {
  state.log.unshift({ day: state.day, msg, type });
  if (state.log.length > 80) state.log.length = 80;
}

export function weeklyCosts(state) {
  const payroll = state.attorneys.reduce((s, a) => s + a.salary, 0);
  const rent = OFFICE_TIERS[state.officeTier].rent;
  const upkeep = weeklyUpkeep(state);
  return { payroll, rent, upkeep, total: payroll + rent + upkeep };
}

function addPrestige(state, amount, notices) {
  const before = state.prestige;
  state.prestige = clamp(state.prestige + amount, 0, CONFIG.maxPrestige);
  if (Math.floor(state.prestige) > Math.floor(before)) {
    notices.push({ msg: `Your firm is now ${Math.floor(state.prestige)}-star! Better recruits and cases await.`, type: 'good' });
  }
  if (state.prestige >= CONFIG.maxPrestige && !state.reachedMaxPrestige) {
    state.reachedMaxPrestige = true;
    notices.push({ msg: 'TEN STARS. Your firm is a legend of the bar!', type: 'good', big: true });
  }
}

// ---------------------------------------------------------------------------
// One working day
// ---------------------------------------------------------------------------
export function tick(state) {
  const notices = [];
  if (state.gameOver || state.pendingEvent) return notices;
  state.day += 1;

  // 1) Work on active cases.
  for (const c of [...state.active]) {
    const team = teamOf(state, c);
    for (const a of team) {
      if (a.burnout > 0) continue;
      const k = chooseTask(a, c);
      if (k) {
        c.progress[k] += dailyOutput(state, a, k);
        // Remember who worked on what, for XP when the case ends.
        c.effort ??= {};
        c.effort[a.id] ??= {};
        c.effort[a.id][k] = (c.effort[a.id][k] || 0) + 1;
      }
      const drain = Math.max(1.5, CONFIG.energyDrainBase - CONFIG.staminaRelief * a.skills.stamina) * drainMult(state);
      a.energy -= drain;
      if (addXp(a, 'stamina', 1).length) {
        notices.push({ msg: `${a.name}'s Stamina rose to ${a.skills.stamina}.`, type: 'good' });
        checkRaise(state, a);
      }
      if (a.energy <= 0) {
        a.energy = 0;
        a.burnout = CONFIG.burnoutDays;
        notices.push({ msg: `${a.name} burned out and is out for ${CONFIG.burnoutDays} days!`, type: 'bad' });
        log(state, `${a.name} burned out.`, 'bad');
      }
    }
    c.daysLeft -= 1;

    if (isComplete(c) || c.daysLeft <= 0) {
      resolveCase(state, c, notices);
    } else if (!state.pendingEvent && team.length && chance(CONFIG.eventChance)) {
      const options = EVENTS.filter((e) => e.when(state, c));
      if (options.length) state.pendingEvent = { caseId: c.id, eventId: pick(options).id };
    }
  }

  // 2) Rest, recovery, training.
  for (const a of state.attorneys) {
    if (a.burnout > 0) {
      a.burnout -= 1;
      a.energy = clamp(a.energy + CONFIG.energyRest * 0.5, 0, 100);
      if (a.burnout === 0) { a.energy = Math.max(a.energy, 40); log(state, `${a.name} is back from burnout.`); }
    } else if (a.caseId == null) {
      a.energy = clamp(a.energy + CONFIG.energyRest * restMult(state), 0, 100);
    }
    if (a.cle) {
      a.cle.daysLeft -= 1;
      if (a.cle.daysLeft <= 0) {
        const k = a.cle.skill;
        a.skills[k] = Math.min(10, a.skills[k] + 1);
        a.xp[k] = 0;
        notices.push({ msg: `${a.name} finished ${CLE_COURSES[k]}: ${k} is now ${a.skills[k]}!`, type: 'good' });
        log(state, `${a.name} completed ${CLE_COURSES[k]}.`, 'good');
        a.cle = null;
        checkRaise(state, a);
      }
    }
  }

  // 3) Case offers expire and get replaced.
  for (const c of state.board) c.offerDays -= 1;
  state.board = state.board.filter((c) => c.offerDays > 0);
  refillBoard(state);

  // 4) End of the week: bills, recruiting, morality fallout.
  if (state.day % CONFIG.daysPerWeek === 0) endOfWeek(state, notices);

  return notices;
}

function endOfWeek(state, notices) {
  const costs = weeklyCosts(state);
  state.cash -= costs.total;
  log(state, `Week's bills: ${money(costs.total)} (payroll ${money(costs.payroll)}, rent ${money(costs.rent)}${costs.upkeep ? `, subscriptions ${money(costs.upkeep)}` : ''}).`);

  if (state.cash < 0) {
    state.debtWeeks += 1;
    const left = CONFIG.debtWeeksAllowed - state.debtWeeks;
    if (left <= 0) {
      state.gameOver = true;
      notices.push({ msg: 'The bank has called your loans. Your firm is bankrupt.', type: 'bad', big: true });
      return;
    }
    notices.push({ msg: `You're in the red! ${left} more week(s) in debt and the firm goes bankrupt.`, type: 'bad' });
  } else {
    state.debtWeeks = 0;
  }

  refreshCandidates(state);

  if (state.morality < 20 && chance(0.2)) {
    const fine = 500 + Math.round(state.prestige * 500);
    state.cash -= fine;
    addPrestige(state, -0.3, notices);
    notices.push({ msg: `Bar complaint! Fined ${money(fine)} and your reputation suffers.`, type: 'bad' });
    log(state, `Bar complaint: fined ${money(fine)}.`, 'bad');
  } else if (state.morality > 80 && chance(0.2)) {
    addPrestige(state, 0.15, notices);
    notices.push({ msg: 'A glowing newspaper profile of your firm boosts its prestige.', type: 'good' });
    log(state, 'Good press!', 'good');
  }
}

function resolveCase(state, c, notices) {
  const team = teamOf(state, c);
  const p = c.settleNow ? 1 : winChance(state, c, team);
  const won = Math.random() < p;
  // Easy cases barely impress anyone once you're famous, and every new star
  // is harder to earn than the last.
  const relevant = c.tier >= Math.floor(state.prestige) - 1 ? 1 : 0.25;
  const curve = 1.2 - 0.09 * state.prestige;

  if (won) {
    const fee = Math.round(c.fee * c.mods.feeMult);
    state.cash += fee;
    state.stats.won += 1;
    state.stats.earned += fee;
    addPrestige(state, c.prestigeGain * relevant * curve * c.mods.prestigeMult, notices);
    notices.push({ msg: `WON: ${c.title} (+${money(fee)})`, type: 'good' });
    log(state, `Won "${c.title}" for ${money(fee)}.`, 'good');
  } else {
    const fee = Math.round(c.fee * 0.2);
    state.cash += fee;
    state.stats.lost += 1;
    addPrestige(state, -0.04 * c.tier, notices);
    notices.push({ msg: `LOST: ${c.title}${fee ? ` (billed ${money(fee)})` : ''}`, type: 'bad' });
    log(state, `Lost "${c.title}".`, 'bad');
  }

  if (c.buriedEvidence && chance(0.25)) {
    const fine = 2000 * c.tier;
    state.cash -= fine;
    addPrestige(state, -1, notices);
    notices.push({ msg: `The shredded memo surfaced! Sanctions: ${money(fine)} and -1 prestige.`, type: 'bad', big: true });
    log(state, `Sanctioned for destroying evidence.`, 'bad');
  }

  // Experience. Everyone on the team learns every skill the case needed, but
  // the attorneys who actually worked a skill learn the most:
  //   share = fraction of this attorney's days spent on that skill (0..1)
  //   XP    = base x (offTask + (1 - offTask) x share)
  // and it's 1.5x if the case was harder than their current level.
  for (const a of team) {
    a.caseId = null;
    won ? a.wins++ : a.losses++;
    const eff = (c.effort && c.effort[a.id]) || {};
    const daysWorked = Object.values(eff).reduce((s, n) => s + n, 0);
    let leveled = false;
    for (const k of Object.keys(c.needs)) {
      const share = daysWorked ? (eff[k] || 0) / daysWorked : 0;
      const mult = CONFIG.xpOffTaskShare + (1 - CONFIG.xpOffTaskShare) * share;
      const stretch = a.skills[k] < c.needs[k] ? 1.5 : 1;
      const amt = Math.round((15 + c.needs[k] * 10) * (won ? 1 : 0.4) * stretch * mult);
      for (const _ of addXp(a, k, amt)) {
        notices.push({ msg: `${a.name}'s ${k} skill rose to ${a.skills[k]}!`, type: 'good' });
        leveled = true;
      }
    }
    if (leveled) checkRaise(state, a);
  }
  state.active = state.active.filter((x) => x !== c);
}

// ---------------------------------------------------------------------------
// Player actions. Each returns { ok, msg }.
// ---------------------------------------------------------------------------
export function acceptCase(state, caseId, teamIds) {
  const c = state.board.find((x) => x.id === caseId);
  if (!c) return { ok: false, msg: 'That offer is gone.' };
  if (state.prestige < c.reqPrestige) return { ok: false, msg: `Requires ${c.reqPrestige} prestige.` };
  if (!teamIds.length) return { ok: false, msg: 'Assign at least one attorney.' };
  state.board = state.board.filter((x) => x !== c);
  state.active.push(c);
  if (c.moralityDelta) state.morality = clamp(state.morality + c.moralityDelta, 0, 100);
  setTeam(state, c.id, teamIds);
  refillBoard(state);
  log(state, `Took on "${c.title}".`);
  return { ok: true };
}

export function setTeam(state, caseId, teamIds) {
  const c = state.active.find((x) => x.id === caseId);
  if (!c) return { ok: false };
  for (const id of c.team) { const a = attorney(state, id); if (a) a.caseId = null; }
  c.team = teamIds.slice(0, c.maxStaff).filter((id) => {
    const a = attorney(state, id);
    return a && available(a);
  });
  for (const id of c.team) attorney(state, id).caseId = c.id;
  return { ok: true };
}

export function dropCase(state, caseId) {
  const c = state.active.find((x) => x.id === caseId);
  if (!c) return { ok: false };
  setTeam(state, caseId, []);
  state.active = state.active.filter((x) => x !== c);
  state.stats.lost += 1;
  addPrestige(state, -0.1 * c.tier, []);
  log(state, `Withdrew from "${c.title}". Clients talk...`, 'bad');
  return { ok: true };
}

export function hire(state, candId) {
  const cand = state.candidates.find((x) => x.id === candId);
  if (!cand) return { ok: false, msg: 'Candidate is gone.' };
  const reason = refusalReason(state, cand);
  if (reason) return { ok: false, msg: reason };
  if (state.attorneys.length >= OFFICE_TIERS[state.officeTier].desks) {
    return { ok: false, msg: 'No free desks. Upgrade your office first.' };
  }
  const cost = signingBonus(cand);
  if (state.cash < cost) return { ok: false, msg: `Signing bonus is ${money(cost)}.` };
  state.cash -= cost;
  state.candidates = state.candidates.filter((x) => x !== cand);
  state.attorneys.push(cand);
  log(state, `Hired ${cand.name} for ${money(cand.salary)}/week.`, 'good');
  return { ok: true, msg: `Welcome aboard, ${cand.name}!` };
}

export function fire(state, id) {
  const a = attorney(state, id);
  if (!a || a.isPlayer) return { ok: false };
  removeAttorney(state, a);
  state.cash -= a.salary; // one week severance
  log(state, `Let ${a.name} go (severance ${money(a.salary)}).`);
  return { ok: true };
}

export function buyUpgrade(state, id) {
  const u = UPGRADES.find((x) => x.id === id);
  if (!u || state.upgrades[id]) return { ok: false };
  if (state.officeTier < u.minTier) return { ok: false, msg: `Needs a bigger office.` };
  if (state.cash < u.cost) return { ok: false, msg: 'Not enough cash.' };
  state.cash -= u.cost;
  state.upgrades[id] = true;
  if (id === 'art') addPrestige(state, 0.5, []);
  log(state, `Bought ${u.name}.`, 'good');
  return { ok: true, msg: `${u.name} installed!` };
}

export function upgradeOffice(state) {
  const next = OFFICE_TIERS[state.officeTier + 1];
  if (!next) return { ok: false };
  if (state.prestige < next.reqPrestige) return { ok: false, msg: `Landlords want ${next.reqPrestige}-star prestige.` };
  if (state.cash < next.cost) return { ok: false, msg: 'Not enough cash.' };
  state.cash -= next.cost;
  state.officeTier += 1;
  log(state, `Moved into the ${next.name}!`, 'good');
  return { ok: true, msg: `Welcome to your ${next.name}!` };
}

export function startCLE(state, attorneyId, skill) {
  const a = attorney(state, attorneyId);
  if (!a || !available(a)) return { ok: false, msg: 'Attorney is busy.' };
  if (a.skills[skill] >= 10) return { ok: false, msg: 'Already maxed.' };
  const cost = cleCost(a.skills[skill]);
  if (state.cash < cost) return { ok: false, msg: 'Not enough cash.' };
  state.cash -= cost;
  a.cle = { skill, daysLeft: cleDays(a.skills[skill]) };
  log(state, `${a.name} enrolled in ${CLE_COURSES[skill]}.`);
  return { ok: true, msg: `${a.name} is off to ${CLE_COURSES[skill]}.` };
}

function removeAttorney(state, a) {
  for (const c of state.active) c.team = c.team.filter((x) => x !== a.id);
  state.attorneys = state.attorneys.filter((x) => x !== a);
  state.raiseRequests = (state.raiseRequests || []).filter((r) => r.id !== a.id);
}

// ---------------------------------------------------------------------------
// Raises. When a hired attorney levels up and their market rate passes their
// salary, they queue a request. main.js shows it as a pop-up.
// ---------------------------------------------------------------------------
export function checkRaise(state, a) {
  if (a.isPlayer) return;
  const target = salaryFor(a.skills);
  if (target <= a.salary) return;
  state.raiseRequests ??= [];
  const existing = state.raiseRequests.find((r) => r.id === a.id);
  if (existing) existing.to = target;
  else state.raiseRequests.push({ id: a.id, to: target });
}

export function currentRaise(state) {
  const reqs = state.raiseRequests || [];
  while (reqs.length) {
    const a = attorney(state, reqs[0].id);
    if (a && reqs[0].to > a.salary) return { a, from: a.salary, to: reqs[0].to };
    reqs.shift();
  }
  return null;
}

// choice: 'grant' | 'half' | 'refuse'
export function resolveRaise(state, choice) {
  const cur = currentRaise(state);
  if (!cur) return null;
  const { a, from, to } = cur;
  state.raiseRequests.shift();
  if (choice === 'grant') {
    a.salary = to;
    a.grievances = 0;
    log(state, `Gave ${a.name} a raise to ${money(to)}/week.`, 'good');
    return { ok: true, msg: `${a.name} is delighted with the raise.` };
  }
  const half = choice === 'half';
  const quitChance = (half ? CONFIG.raiseHalfQuit : CONFIG.raiseRefuseQuit)
    + CONFIG.raiseGrievanceQuit * (a.grievances || 0);
  if (half) a.salary = from + Math.round((to - from) / 20) * 10;
  a.grievances = (a.grievances || 0) + (half ? 0.5 : 1);
  if (chance(quitChance)) {
    removeAttorney(state, a);
    log(state, `${a.name} quit after you ${half ? 'lowballed' : 'refused'} their raise.`, 'bad');
    return { ok: false, msg: `${a.name} cleaned out their desk and quit!` };
  }
  log(state, half ? `${a.name} grudgingly accepted ${money(a.salary)}/week.` : `${a.name} didn't get a raise. They're not happy.`);
  return { ok: half, msg: half ? `${a.name} accepts ${money(a.salary)}/week... for now.` : `${a.name} stays, but they'll remember this.` };
}

export function currentEvent(state) {
  if (!state.pendingEvent) return null;
  const c = state.active.find((x) => x.id === state.pendingEvent.caseId);
  const ev = EVENTS.find((e) => e.id === state.pendingEvent.eventId);
  if (!c || !ev) { state.pendingEvent = null; return null; }
  return { c, ev };
}

export function resolveEvent(state, optionIndex) {
  const cur = currentEvent(state);
  if (!cur) return [];
  const { c, ev } = cur;
  const msg = ev.options[optionIndex].apply(state, c, teamOf(state, c));
  log(state, msg);
  state.pendingEvent = null;
  const notices = [];
  if (c.settleNow) resolveCase(state, c, notices);
  return notices;
}

export { WORK_SKILLS };
