'use strict';

const $ = (id) => document.getElementById(id);
const island = $('island');
const panel = $('panel');
const nudge = $('nudge');
const nudgeText = $('nudgeText');

let layout = null;
let status = { state: 'loading' };
let expanded = false;
let pinned = false;
let dragging = false;
let collapseTimer = null;
let shapeTimer = null;
let confirming = null;
let confirmTimer = null;
let busy = false;
let noticeTimer = null;
let actionsKey = '';
let nudgeVisible = false;
let nudgeTimer = null;
let nudgeHideTimer = null;
let lastNudge = '';
let celebratedFor = null;

const NUDGES = [
  'Time for a sip of water.',
  'Stand up and stretch for a minute.',
  'Take a short walk when you can.',
  'Rest your eyes — look away from the screen.',
  'Roll your shoulders and unclench your jaw.',
  'Open a window for a breath of fresh air.',
  'A quick stretch break helps more than you think.',
  'Hydrate — your future self will thank you.',
  'Shake out your hands and wrists.',
  'Step away for a moment and reset.',
];

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const pad2 = (n) => String(Math.floor(n)).padStart(2, '0');
const hms = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  return `${pad2(s / 3600)}:${pad2((s % 3600) / 60)}:${pad2(s % 60)}`;
};
const hm = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 3600)}:${pad2((s % 3600) / 60)}`;
};
const words = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${pad2(m)}m` : `${m}m`;
};

// ---- time: tick locally from the last server snapshot -----------------------

function workedNow(now) {
  if (status.workedAtSync == null) return 0;
  const running = status.state === 'working' ? (now - status.syncedAt) / 1000 : 0;
  return status.workedAtSync + Math.max(0, running);
}

function activeBreakNow(now) {
  return status.activeBreakStartAt ? Math.max(0, (now - status.activeBreakStartAt) / 1000) : 0;
}

// Same sum the EMS page uses: finished breaks plus the running one.
function breakTotalNow(now) {
  const total = status.totalBreakSeconds || 0;
  if (status.state !== 'break' || !status.activeBreakStartAt) return total;
  return total - (status.activeBreakInitial || 0) + activeBreakNow(now);
}

// ---- geometry: the island and the mouse-sensitive shape of the window -------

function geometry(open) {
  const maxH = layout.winH - 2 * layout.pad;
  const h = Math.min(open ? panel.offsetHeight : layout.pillH, maxH);
  const w = open ? layout.panelW : layout.pillW;
  const top = clamp(layout.anchorY - h / 2, layout.pad, layout.winH - h - layout.pad);
  const x = layout.edge === 'left' ? layout.margin : layout.winW - layout.margin - w;
  return { x, top, w, h };
}

function shapeFor(g) {
  // A little room for the shadow, and all the way to the screen edge so that
  // pushing the pointer against the edge still lands on the island.
  return {
    x: layout.edge === 'left' ? 0 : g.x - layout.pad,
    y: g.top - layout.pad,
    width: g.w + layout.margin + layout.pad,
    height: g.h + 2 * layout.pad,
  };
}

function union(a, b) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

function nudgeBox(pill) {
  if (!nudgeVisible || !layout) return null;
  const w = Math.min(210, layout.panelW - layout.pillW - 16);
  const h = Math.max(nudge.offsetHeight || 44, 44);
  const gap = 10;
  const x = layout.edge === 'left' ? pill.x + pill.w + gap : pill.x - gap - w;
  const top = clamp(pill.top + (pill.h - h) / 2, layout.pad, layout.winH - h - layout.pad);
  return { x, top, w, h };
}

function placeNudge(pill) {
  const box = nudgeBox(pill);
  if (!box) {
    nudge.hidden = true;
    return null;
  }
  nudge.hidden = false;
  nudge.style.width = `${box.w}px`;
  nudge.style.left = `${box.x}px`;
  nudge.style.top = `${box.top}px`;
  return box;
}

function place() {
  if (!layout) return;
  const g = geometry(expanded);
  island.style.width = `${g.w}px`;
  island.style.height = `${g.h}px`;
  island.style.top = `${g.top}px`;

  const pill = geometry(false);
  const tip = !expanded ? placeNudge(pill) : (nudge.hidden = true, null);

  clearTimeout(shapeTimer);
  const applyShape = () => {
    let rect = shapeFor(g);
    if (expanded) rect = union(rect, shapeFor(pill));
    if (tip) {
      const pad = layout.pad;
      rect = union(rect, {
        x: Math.max(0, tip.x - pad),
        y: Math.max(0, tip.top - pad),
        width: tip.w + 2 * pad,
        height: tip.h + 2 * pad,
      });
    }
    window.ems.setShape(rect);
  };
  if (expanded || tip || dragging || !island.classList.contains('ready')) applyShape();
  else shapeTimer = setTimeout(applyShape, 300);
}

function setExpanded(on) {
  if (!layout || expanded === on) return;
  expanded = on;
  island.classList.toggle('expanded', on);
  if (!on) resetConfirm();
  if (on) hideNudge(true);
  place();
}

// ---- wellness reminders (collapsed chat bubbles) ----------------------------

function remindersOn() {
  return !!(layout && layout.reminders);
}

function nextNudgeDelay(first) {
  // First tip soon after launch so it’s noticeable; later gaps depend on mode.
  if (first) return 1000;
  if (status.source === 'mock') return (50 + Math.random() * 70) * 1000;
  return (12 + Math.random() * 23) * 60 * 1000;
}

function pickNudge() {
  let text = NUDGES[Math.floor(Math.random() * NUDGES.length)];
  if (NUDGES.length > 1) {
    while (text === lastNudge) text = NUDGES[Math.floor(Math.random() * NUDGES.length)];
  }
  lastNudge = text;
  return text;
}

function scheduleNudge(first) {
  clearTimeout(nudgeTimer);
  if (!remindersOn()) return;
  nudgeTimer = setTimeout(() => showNudge(), nextNudgeDelay(!!first));
}

function hideNudge(silent) {
  clearTimeout(nudgeHideTimer);
  if (!nudgeVisible) {
    nudge.hidden = true;
    nudge.classList.remove('show', 'hide');
    return;
  }
  nudgeVisible = false;
  if (silent) {
    nudge.hidden = true;
    nudge.classList.remove('show', 'hide');
    place();
    return;
  }
  nudge.classList.remove('show');
  nudge.classList.add('hide');
  setTimeout(() => {
    nudge.classList.remove('hide');
    nudge.hidden = true;
    place();
  }, 280);
}

function showNudge() {
  if (!remindersOn()) return;
  // Wait until the pill is idle/collapsed so the bubble isn’t eaten by expand-on-hover.
  if (expanded || dragging || pinned || island.matches(':hover')) {
    clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(() => showNudge(), 2000);
    return;
  }
  nudgeText.textContent = pickNudge();
  nudgeVisible = true;
  nudge.classList.remove('hide');
  nudge.hidden = false;
  void nudge.offsetWidth;
  nudge.classList.add('show');
  place();
  requestAnimationFrame(() => place());
  clearTimeout(nudgeHideTimer);
  nudgeHideTimer = setTimeout(() => {
    hideNudge();
    scheduleNudge();
  }, 8000);
}

nudge.addEventListener('click', (e) => {
  e.stopPropagation();
  hideNudge();
  scheduleNudge();
});

// ---- rendering ------------------------------------------------------------------

const STATE_LABEL = {
  loading: 'Loading…',
  working: 'Working',
  break: 'On break',
  out: 'Not checked in',
  done: 'Checked out',
  signed_out: 'Signed out',
  error: 'Offline',
};

const BUTTONS = {
  out: [{ name: 'checkIn', label: 'Check in', primary: true }],
  working: [
    { name: 'startBreak', label: 'Start break' },
    { name: 'checkOut', label: 'Check out', primary: true },
  ],
  break: [{ name: 'endBreak', label: 'End break', primary: true }],
  signed_out: [{ name: 'signIn', label: 'Sign in', primary: true }],
  error: [{ name: 'retry', label: 'Try again' }],
};

function render() {
  const s = status;
  for (const c of [...island.classList]) if (c.startsWith('state-')) island.classList.remove(c);
  island.classList.add(`state-${s.state}`);

  const hasDay = ['working', 'break', 'done'].includes(s.state);
  $('badge').textContent = s.badge || STATE_LABEL[s.state] || '';
  $('demoTag').hidden = s.source !== 'mock';
  $('facts').hidden = !hasDay;
  $('factIn').textContent = s.checkInTime || '–';
  $('factShift').textContent = s.shiftStart || '–';

  const list = $('breaksList');
  list.textContent = '';
  const breaks = hasDay && Array.isArray(s.breaks) ? s.breaks : [];
  for (const b of breaks) {
    const row = document.createElement('div');
    row.className = 'break-row';
    const span = document.createElement('span');
    span.textContent = `${b.start} – ${b.end || 'now'}`;
    const dur = document.createElement('span');
    if (b.end) dur.textContent = b.duration || '';
    else dur.className = 'live';
    row.append(span, dur);
    list.append(row);
  }
  $('breaks').hidden = breaks.length === 0;

  renderActions();
  tick();
  if (expanded) place();
}

function renderActions(force) {
  const s = status;
  const defs = BUTTONS[s.state] || [];
  const modes = s.actionModes || {};
  const key = [s.state, JSON.stringify(modes), confirming, busy, s.canCheckOut].join('|');
  if (!force && key === actionsKey) return;
  actionsKey = key;

  const box = $('actions');
  box.textContent = '';
  for (const def of defs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn';
    const opensPage = modes[def.name] === 'page';
    const locked = def.name === 'checkOut' && s.canCheckOut === false;
    if (def.primary) btn.classList.add('primary');
    if (locked) btn.classList.add('locked');
    if (confirming === def.name) {
      btn.classList.add('confirming');
      btn.textContent = 'Tap to confirm';
    } else {
      btn.textContent = opensPage && !locked ? `${def.label} ↗` : def.label;
    }
    if (opensPage) btn.title = 'Opens the EMS page to finish this';
    btn.disabled = busy;
    btn.addEventListener('click', () => onAction(def));
    box.append(btn);
  }
}

function tick() {
  const s = status;
  const now = Date.now();
  const target = s.targetSeconds || 8 * 3600;
  const hasDay = ['working', 'break', 'done'].includes(s.state);
  const worked = hasDay ? workedNow(now) : 0;
  const pct = clamp(worked / target, 0, 1);

  $('pillHours').textContent = hasDay ? hm(worked) : s.state === 'out' ? '0:00' : '–';
  $('pillFill').style.height = `${pct * 100}%`;
  $('barFill').style.width = `${pct * 100}%`;
  $('timer').textContent = s.state === 'signed_out' || s.state === 'error' || s.state === 'loading' ? '--:--:--' : hms(worked);

  let sub;
  const of = `${Math.round(pct * 100)}% of ${Math.round(target / 3600)}h`;
  if (s.state === 'working') sub = worked >= target ? `${of} · target reached` : `${of} · ${words(target - worked)} left`;
  else if (s.state === 'break') sub = `On break for ${hms(activeBreakNow(now))} · timer paused`;
  else if (s.state === 'done') sub = `${of} · day complete`;
  else if (s.state === 'out') sub = s.shiftStart ? `Shift starts ${s.shiftStart}` : 'Not checked in yet';
  else if (s.state === 'signed_out') sub = 'Sign in to see your attendance';
  else if (s.state === 'error') sub = s.message || "Can't reach the EMS";
  else sub = 'Connecting…';
  $('sub').textContent = sub;

  $('factBreak').textContent = hms(breakTotalNow(now));
  const live = document.querySelector('.break-row .live');
  if (live) live.textContent = hms(activeBreakNow(now));

  let foot;
  if (s.source === 'mock') foot = 'Demo data · nothing is sent to the EMS';
  else if (s.connection === 'reconnecting') foot = 'Reconnecting…';
  else if (s.syncedAt) {
    const ago = Math.max(0, Math.floor((now - s.syncedAt) / 1000));
    foot = ago < 10 ? 'Synced just now' : ago < 90 ? `Synced ${ago}s ago` : `Synced ${Math.floor(ago / 60)} min ago`;
  } else foot = ' ';
  $('foot').textContent = foot;

  // Full-screen confetti once when the day's target hours are reached.
  if (!hasDay) {
    celebratedFor = null;
  } else if (worked >= target) {
    const dayKey = s.checkInTime || 'day';
    if (celebratedFor !== dayKey) {
      celebratedFor = dayKey;
      window.ems.celebrate();
    }
  }
}

// ---- actions ----------------------------------------------------------------------

function showNotice(text, kind, ms) {
  const el = $('notice');
  el.textContent = text;
  el.className = `notice ${kind || ''}`;
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    el.hidden = true;
  }, ms || 6000);
}

function resetConfirm() {
  clearTimeout(confirmTimer);
  if (confirming) {
    confirming = null;
    renderActions(true);
  }
}

async function onAction(def) {
  if (busy) return;
  if (def.name === 'signIn') return window.ems.signIn();
  if (def.name === 'retry') return window.ems.refresh();

  // Same as the EMS page: when the server says check-out is locked, show its
  // reason instead of sending anything.
  if (def.name === 'checkOut' && status.canCheckOut === false && status.checkoutBlockedReason) {
    return showNotice(status.checkoutBlockedReason, 'warn', 14000);
  }

  const mode = (status.actionModes || {})[def.name] || 'page';
  if (mode === 'confirm' && confirming !== def.name) {
    confirming = def.name;
    clearTimeout(confirmTimer);
    confirmTimer = setTimeout(resetConfirm, 4000);
    return renderActions(true);
  }

  clearTimeout(confirmTimer);
  confirming = null;
  busy = true;
  renderActions(true);
  let result;
  try {
    result = await window.ems.action(def.name);
  } catch {
    result = { ok: false, message: 'Something went wrong inside the app.' };
  }
  busy = false;
  renderActions(true);
  if (result && result.message) showNotice(result.message, result.ok ? 'ok' : 'err', result.ok ? 5000 : 14000);
}

// ---- drag to move along the edge ----------------------------------------------------

function endDrag(e) {
  if (!dragging) return;
  dragging = false;
  island.classList.remove('dragging');
  if (e && e.currentTarget && e.currentTarget.releasePointerCapture && e.pointerId != null) {
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  }
  window.ems.dragEnd();
}

function overDragHandle(node) {
  return !!(node && node.closest && node.closest('.drag-handle'));
}

function expandFromHover() {
  if (dragging || !layout || layout.expandOn !== 'hover') return;
  setExpanded(true);
}

function bindDrag(el) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    clearTimeout(collapseTimer);
    dragging = true;
    island.classList.add('dragging');
    el.setPointerCapture(e.pointerId);
    window.ems.setIgnoreMouse(false);
    window.ems.drag(e.screenY);
  });
  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    e.preventDefault();
    window.ems.drag(e.screenY);
  });
  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);
  // Don't let a finished drag count as "click to expand".
  el.addEventListener('click', (e) => e.stopPropagation());
  // Leaving the handle into the rest of the island can expand as usual.
  el.addEventListener('mouseleave', (e) => {
    if (dragging || pinned) return;
    if (island.contains(e.relatedTarget) && !overDragHandle(e.relatedTarget)) expandFromHover();
  });
}
bindDrag($('pillDrag'));
bindDrag($('panelDrag'));

// ---- wiring -------------------------------------------------------------------------

island.addEventListener('mouseenter', (e) => {
  clearTimeout(collapseTimer);
  if (dragging) return;
  // Grabbing the handle must not open the panel.
  const under = document.elementFromPoint(e.clientX, e.clientY);
  if (overDragHandle(under) || overDragHandle(e.target)) return;
  expandFromHover();
});
island.addEventListener('mouseleave', () => {
  if (!layout || layout.expandOn !== 'hover' || pinned || dragging) return;
  clearTimeout(collapseTimer);
  collapseTimer = setTimeout(() => setExpanded(false), 380);
});
island.addEventListener('click', (e) => {
  if (dragging || overDragHandle(e.target)) return;
  if (layout && layout.expandOn === 'click' && !expanded) setExpanded(true);
});
$('btnCollapse').addEventListener('click', (e) => {
  e.stopPropagation();
  setExpanded(false);
});
$('btnDashboard').addEventListener('click', () => window.ems.openDashboard());
$('btnSettings').addEventListener('click', () => window.ems.openSettings());

// Where the window can't be cut to a shape (macOS, Windows) it lets the mouse
// through everywhere except while the pointer is over the island itself.
let overIsland = false;
function setOverIsland(over) {
  if (!layout || layout.hitTest !== 'forward' || over === overIsland) return;
  if (dragging) over = true;
  overIsland = over;
  window.ems.setIgnoreMouse(!over);
}
window.addEventListener('mousemove', (e) => setOverIsland(dragging || island.contains(e.target) || nudge.contains(e.target)));
document.addEventListener('mouseleave', () => {
  if (!dragging) setOverIsland(false);
});

new ResizeObserver(() => {
  if (expanded) place();
}).observe(panel);

window.ems.onLayout((l) => {
  const remindersChanged = !layout || layout.reminders !== l.reminders;
  layout = l;
  document.documentElement.dataset.theme = l.theme === 'light' ? 'light' : 'dark';
  document.body.className = `edge-${l.edge}${l.expandOn === 'click' ? ' click-mode' : ''}`;
  island.classList.toggle('dragging', dragging);
  const root = document.documentElement.style;
  root.setProperty('--pill-w', `${l.pillW}px`);
  root.setProperty('--panel-w', `${l.panelW}px`);
  root.setProperty('--margin', `${l.margin}px`);
  root.setProperty('--rest-opacity', String(l.restOpacity));
  $('btnCollapse').hidden = l.expandOn !== 'click';
  if (expanded && !pinned && !dragging && !island.matches(':hover')) {
    expanded = false;
    island.classList.remove('expanded');
  }
  if (!l.reminders) hideNudge(true);
  else if (remindersChanged) scheduleNudge(true);
  place();
  requestAnimationFrame(() => island.classList.add('ready'));
});

window.ems.onStatus((s) => {
  status = s || { state: 'loading' };
  render();
});

window.ems.onForceExpand((on) => {
  pinned = on;
  setExpanded(on);
});

setInterval(tick, 500);
render();
window.ems.ready();
