// util.js — small helpers used everywhere.

export const rand = (min, max) => Math.random() * (max - min) + min;
export const randInt = (min, max) => Math.floor(rand(min, max + 1)); // inclusive
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const chance = (p) => Math.random() < p;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const money = (n) =>
  (n < 0 ? '-$' : '$') + Math.round(Math.abs(n)).toLocaleString('en-US');

export const pct = (p) => Math.round(p * 100) + '%';

// Fill "{key}" placeholders in a template string.
export const fill = (tmpl, vars) =>
  tmpl.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
