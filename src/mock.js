'use strict';
const { EventEmitter } = require('events');

const TARGET = 8 * 3600;
const pad = (n) => String(Math.floor(n)).padStart(2, '0');
const hhmm = (ms) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const hms = (sec) => `${pad(sec / 3600)}:${pad((sec % 3600) / 60)}:${pad(sec % 60)}`;

// Demo data only. Nothing here talks to the EMS.
class MockProvider extends EventEmitter {
  constructor(initialState) {
    super();
    this.initialState = initialState || 'working';
  }

  start() {
    const now = Date.now();
    const worked = 3 * 3600 + 3 * 60 + 1;
    const firstBreak = 23 * 60 + 57;
    this.s = {
      state: 'working',
      checkInMs: now - (worked + firstBreak) * 1000,
      workedAtSync: worked,
      syncedAt: now,
      totalBreakSeconds: firstBreak,
      activeBreakStartAt: null,
      breaks: [
        { start: hhmm(now - 2 * 3600 * 1000), end: hhmm(now - 2 * 3600 * 1000 + firstBreak * 1000), duration: hms(firstBreak) },
      ],
    };
    if (this.initialState === 'break') this.startBreak();
    else if (this.initialState === 'out') Object.assign(this.s, { state: 'out', workedAtSync: 0, totalBreakSeconds: 0, breaks: [], checkInMs: null });
    else if (this.initialState === 'done') Object.assign(this.s, { state: 'done', workedAtSync: TARGET + 240 });
    else if (this.initialState === 'signed_out') this.s.state = 'signed_out';
    this.push();
  }

  stop() {}
  refresh() {
    this.settle();
    this.push();
  }

  workedNow() {
    const s = this.s;
    return s.state === 'working' ? s.workedAtSync + (Date.now() - s.syncedAt) / 1000 : s.workedAtSync;
  }

  settle() {
    this.s.workedAtSync = Math.floor(this.workedNow());
    this.s.syncedAt = Date.now();
  }

  startBreak() {
    this.settle();
    this.s.state = 'break';
    this.s.activeBreakStartAt = Date.now();
    this.s.breaks.push({ start: hhmm(Date.now()), end: null, duration: null });
  }

  push() {
    const s = this.s;
    const worked = this.workedNow();
    const canCheckOut = worked >= TARGET;
    const done = (worked / 3600).toFixed(1);
    this.emit('status', {
      source: 'mock',
      state: s.state,
      connection: 'ok',
      badge: { working: 'Working · verified', break: 'On break', out: 'Not checked in', done: 'Checked out', signed_out: 'Signed out' }[s.state],
      shiftStart: '16:00',
      checkInTime: s.checkInMs ? hhmm(s.checkInMs) : null,
      workedAtSync: s.workedAtSync,
      syncedAt: s.syncedAt,
      targetSeconds: TARGET,
      totalBreakSeconds: s.totalBreakSeconds,
      activeBreakStartAt: s.activeBreakStartAt,
      activeBreakInitial: 0,
      breaks: s.breaks.map((b) => ({ ...b })),
      canCheckOut,
      checkoutBlockedReason: canCheckOut
        ? null
        : `You've done ${done} of 8 hours. To leave early, apply for a half-day leave on the Time off page; you can check out once it's approved.`,
      message: s.state === 'signed_out' ? 'Sign in again' : null,
      actionModes: { checkIn: 'confirm', startBreak: 'confirm', endBreak: 'confirm', checkOut: 'confirm' },
    });
  }

  async action(name) {
    const s = this.s;
    const now = Date.now();
    let message;
    if (name === 'checkIn' && s.state === 'out') {
      Object.assign(s, { state: 'working', checkInMs: now, workedAtSync: 0, syncedAt: now, totalBreakSeconds: 0, breaks: [] });
      message = 'Checked in (demo)';
    } else if (name === 'startBreak' && s.state === 'working') {
      this.startBreak();
      message = 'Break started (demo)';
    } else if (name === 'endBreak' && s.state === 'break') {
      const dur = Math.floor((now - s.activeBreakStartAt) / 1000);
      const open = s.breaks[s.breaks.length - 1];
      open.end = hhmm(now);
      open.duration = hms(dur);
      Object.assign(s, { state: 'working', totalBreakSeconds: s.totalBreakSeconds + dur, activeBreakStartAt: null, syncedAt: now });
      message = 'Break ended (demo)';
    } else if (name === 'checkOut' && s.state === 'working') {
      this.settle();
      if (s.workedAtSync < TARGET) {
        this.push();
        return { ok: false, message: 'Under 8 hours: the EMS would ask for an approved leave first (demo).' };
      }
      s.state = 'done';
      message = 'Checked out (demo)';
    } else {
      return { ok: false, message: 'Not available right now.' };
    }
    this.push();
    return { ok: true, message };
  }
}

module.exports = { MockProvider };
