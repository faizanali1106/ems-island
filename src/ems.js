'use strict';
const { EventEmitter } = require('events');

const BASE = 'https://ems.bitandbytes.net';
const DASHBOARD_URL = `${BASE}/user-dashboard/`;
const LOGIN_URL = `${BASE}/accounts/login/?next=/user-dashboard/`;
const WS_URL = 'wss://ems.bitandbytes.net/ws/attendance-updates/';
const PARTITION = 'persist:ems';

const POLL_MS = 60 * 1000; // ask the server for a fresh snapshot
const STALE_MS = 150 * 1000; // no message for this long: reconnect
const META_EVERY = 10; // re-read the dashboard page every N polls (badge, session check)

// What the EMS page itself calls. Only used for an action that has been
// switched on in settings.json (directActions); everything else opens the page.
const ACTION_PATHS = {
  startBreak: '/navbar/start-break/',
  endBreak: '/navbar/end-break/',
  checkOut: '/navbar/check-out/',
};

const decode = (s) =>
  String(s || '')
    .replace(/&middot;/g, '·')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .trim();

class LiveProvider extends EventEmitter {
  /**
   * @param {Electron.Session} ses  the app's own EMS session (cookies only)
   * @param {() => object} getDirectActions
   */
  constructor(ses, getDirectActions) {
    super();
    this.ses = ses;
    this.getDirectActions = getDirectActions;
    this.status = { source: 'live', state: 'loading', connection: 'ok' };
    this.meta = {};
    this.ws = null;
    this.stopped = true;
    this.connecting = false;
    this.retryDelay = 5000;
    this.polls = 0;
    this.lastMessageAt = 0;
  }

  start() {
    this.stopped = false;
    this.push({ state: 'loading' });
    this.connect();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    clearInterval(this.pollTimer);
    this.closeSocket();
  }

  refresh() {
    if (this.stopped) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.requestUpdate();
      this.refreshMeta();
    } else {
      this.retryDelay = 5000;
      this.connect();
    }
  }

  actionModes() {
    const direct = this.getDirectActions() || {};
    const mode = (name) => (direct[name] === true ? 'confirm' : 'page');
    // Check-in always goes through the EMS page: it can ask for a report or a
    // request first, and its form could not be inspected while checked in.
    return { checkIn: 'page', startBreak: mode('startBreak'), endBreak: mode('endBreak'), checkOut: mode('checkOut') };
  }

  push(patch) {
    this.status = { ...this.status, ...patch, source: 'live', actionModes: this.actionModes() };
    this.emit('status', this.status);
  }

  // ---- reading ----------------------------------------------------------

  async connect() {
    if (this.stopped || this.connecting) return;
    this.connecting = true;
    clearTimeout(this.retryTimer);
    try {
      const meta = await this.fetchMeta();
      if (!meta.signedIn) {
        this.signedOut();
        return;
      }
      this.meta = meta;
      await this.openSocket();
    } catch (err) {
      this.offline(err);
    } finally {
      this.connecting = false;
    }
  }

  signedOut() {
    clearInterval(this.pollTimer);
    this.closeSocket();
    this.status = { source: 'live' };
    this.push({ state: 'signed_out', connection: 'ok', message: 'Sign in again' });
  }

  offline(err) {
    const hadData = ['working', 'break', 'out', 'done'].includes(this.status.state);
    if (hadData) this.push({ connection: 'reconnecting' });
    else this.push({ state: 'error', connection: 'reconnecting', message: "Can't reach the EMS" });
    if (err) console.error('EMS connection problem:', err.message);
    if (this.stopped) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, 60 * 1000);
  }

  // GET of the dashboard page: tells us whether the session is still valid and
  // gives the two things the live feed lacks (status badge, shift start).
  async fetchMeta() {
    const res = await this.ses.fetch(DASHBOARD_URL, {
      credentials: 'include',
      redirect: 'follow',
      headers: { Accept: 'text/html' },
    });
    const html = await res.text();
    // An expired session is redirected to the sign-in page. Electron's fetch
    // doesn't report the final URL, so recognise that page by its login form.
    const onLogin =
      /\/accounts\/login/.test(res.url || '') ||
      /id=["']loginForm["']/.test(html) ||
      /<form[^>]+action=["']\/(accounts\/)?login\/["']/i.test(html);
    if (onLogin) return { signedIn: false };
    if (!res.ok) throw new Error(`EMS answered ${res.status}`);
    const chip = html.match(/id="attStatusChip"[^>]*data-working="([^"]*)"/) || html.match(/id="attStatusChip"[^>]*>([^<]*)</);
    const shift = html.match(/shift starts (\d{1,2}:\d{2})/);
    return { signedIn: true, badge: chip ? decode(chip[1]) : null, shiftStart: shift ? shift[1] : null };
  }

  async refreshMeta() {
    try {
      const meta = await this.fetchMeta();
      if (!meta.signedIn) return this.signedOut();
      this.meta = meta;
      if (this.raw) this.apply(this.raw, this.status.syncedAt);
    } catch {
      /* the socket will notice if the connection is really gone */
    }
  }

  async openSocket() {
    this.closeSocket();
    const cookies = await this.ses.cookies.get({ url: BASE });
    const cookie = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const ws = new WebSocket(WS_URL, { headers: { Cookie: cookie, Origin: BASE } });
    this.ws = ws;
    this.lastMessageAt = Date.now();

    ws.addEventListener('message', (ev) => {
      if (this.ws !== ws) return;
      this.lastMessageAt = Date.now();
      this.retryDelay = 5000;
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      this.onMessage(msg);
    });
    ws.addEventListener('error', () => {});
    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      clearInterval(this.pollTimer);
      this.offline();
    });

    clearInterval(this.pollTimer);
    this.polls = 0;
    this.pollTimer = setInterval(() => {
      if (Date.now() - this.lastMessageAt > STALE_MS) {
        this.closeSocket();
        this.offline(new Error('no update from the EMS'));
        return;
      }
      this.requestUpdate();
      if (++this.polls % META_EVERY === 0) this.refreshMeta();
    }, POLL_MS);
  }

  closeSocket() {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try {
        ws.close();
      } catch {
        /* already closed */
      }
    }
  }

  // "request_update" only asks the server to send the current snapshot again.
  requestUpdate() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'request_update' }));
    }
  }

  onMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (['initial_data', 'attendance_update', 'break_update'].includes(msg.type) && msg.data) {
      const before = this.status.state;
      this.apply(msg.data, Date.now());
      if (before !== this.status.state && before !== 'loading') this.refreshMeta();
    } else if (msg.type === 'timer_update' && msg.data && this.raw) {
      this.raw.timer_seconds = msg.data.timer_seconds;
      this.apply(this.raw, Date.now());
    }
  }

  apply(d, syncedAt) {
    this.raw = d;
    const state = d.checked_in ? (d.on_break ? 'break' : 'working') : d.checked_out ? 'done' : 'out';
    const breaks = Array.isArray(d.breaks) ? d.breaks : [];
    const open = breaks.find((b) => !b.end_time);
    const startAt = d.active_break_start_at ? Date.parse(d.active_break_start_at) : NaN;
    const required = Number(d.required_hours) || 8;
    let worked = Number(d.timer_seconds);
    if (!Number.isFinite(worked)) worked = Math.round((Number(d.hours_worked) || 0) * 3600);

    const badge =
      state === 'break' ? 'On break' : state === 'working' ? this.meta.badge || 'Working' : state === 'done' ? 'Checked out' : 'Not checked in';

    this.push({
      state,
      connection: 'ok',
      message: null,
      badge,
      shiftStart: this.meta.shiftStart || null,
      checkInTime: d.check_in_time ? String(d.check_in_time).slice(0, 5) : null,
      workedAtSync: Math.max(0, worked),
      syncedAt,
      targetSeconds: required * 3600,
      totalBreakSeconds: Number(d.total_break_seconds) || 0,
      activeBreakStartAt: state === 'break' && Number.isFinite(startAt) ? startAt : null,
      activeBreakInitial: open ? Number(open.duration_seconds) || 0 : 0,
      breaks: breaks.map((b) => ({ start: b.start_time, end: b.end_time || null, duration: b.end_time ? b.duration : null })),
      canCheckOut: d.can_check_out === true,
      checkoutBlockedReason: d.can_check_out ? null : d.checkout_blocked_reason || null,
      leaveNeeded: d.checkout_leave_needed || null,
    });
  }

  // ---- actions ----------------------------------------------------------

  async action(name) {
    const mode = this.actionModes()[name];
    if (!mode) return { ok: false, message: 'Unknown action.' };
    if (mode === 'page' || !ACTION_PATHS[name]) {
      this.emit('open-page');
      return { ok: true, opened: true, message: 'Opened the EMS page. Finish it there.' };
    }
    try {
      const csrf = (await this.ses.cookies.get({ url: BASE, name: 'csrftoken' }))[0];
      if (!csrf) {
        this.emit('open-page');
        return { ok: false, opened: true, message: 'No CSRF token yet. Opened the EMS page instead.' };
      }
      const res = await this.ses.fetch(BASE + ACTION_PATHS[name], {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRFToken': csrf.value,
          Origin: BASE,
          Referer: DASHBOARD_URL,
        },
      });
      const data = await res.json().catch(() => ({}));
      this.requestUpdate();
      if (res.ok && data.success) return { ok: true, message: data.message || 'Done.' };
      // Anything the server wants first (leave, report, a redirect) is shown as
      // the server worded it and finished on the real page, never worked around.
      const needsPage = data.require_report || data.redirect;
      if (needsPage) this.emit('open-page');
      return {
        ok: false,
        opened: !!needsPage,
        message: data.error || data.message || (data.require_report ? "Today's daily report is missing. Finish on the EMS page." : `The EMS refused (${res.status}).`),
      };
    } catch (err) {
      return { ok: false, message: "Couldn't reach the EMS. Nothing was changed as far as the app can tell; check the page." };
    }
  }
}

module.exports = { LiveProvider, BASE, DASHBOARD_URL, LOGIN_URL, PARTITION };
