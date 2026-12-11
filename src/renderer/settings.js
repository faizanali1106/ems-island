'use strict';

const $ = (id) => document.getElementById(id);
const save = (patch) => window.ems.setSettings(patch).then(show);

function applyTheme(resolved) {
  document.documentElement.dataset.theme = resolved === 'light' ? 'light' : 'dark';
}

function show({ settings, displays, sourceLocked, resolvedTheme }) {
  applyTheme(resolvedTheme || (settings.theme === 'light' ? 'light' : 'dark'));
  const shown = { ...settings, source: sourceLocked ? 'mock' : settings.source };
  for (const seg of document.querySelectorAll('.seg')) {
    for (const btn of seg.querySelectorAll('button')) {
      btn.setAttribute('aria-pressed', String(shown[seg.dataset.key] === btn.dataset.value));
      if (seg.dataset.key === 'source') btn.disabled = !!sourceLocked;
    }
  }

  const select = $('display');
  select.textContent = '';
  const auto = new Option('Primary screen', '');
  select.append(auto);
  for (const d of displays) select.append(new Option(d.label, String(d.id)));
  select.value = settings.displayId == null ? '' : String(settings.displayId);
  if (select.selectedIndex < 0) select.value = '';

  if (document.activeElement !== $('position')) $('position').value = Math.round(settings.position * 100);
  if (document.activeElement !== $('opacity')) $('opacity').value = Math.round(settings.opacity * 100);
  $('positionOut').textContent = `${Math.round(settings.position * 100)}%`;
  $('opacityOut').textContent = `${Math.round(settings.opacity * 100)}%`;
  $('startOnLogin').checked = settings.startOnLogin;
  $('visible').checked = settings.visible;
  $('reminders').checked = settings.reminders !== false;
  $('sourceHint').textContent = sourceLocked
    ? 'Started in demo mode, so the data source is fixed until the app restarts.'
    : settings.source === 'mock'
      ? 'Demo data never contacts the EMS.'
      : 'Live reads your attendance from the EMS with the session from the sign-in window.';
}

for (const seg of document.querySelectorAll('.seg')) {
  seg.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (btn && !btn.disabled) save({ [seg.dataset.key]: btn.dataset.value });
  });
}
$('display').addEventListener('change', (e) => save({ displayId: e.target.value === '' ? null : Number(e.target.value) }));
$('position').addEventListener('input', (e) => save({ position: Number(e.target.value) / 100 }));
$('opacity').addEventListener('input', (e) => save({ opacity: Number(e.target.value) / 100 }));
$('startOnLogin').addEventListener('change', (e) => save({ startOnLogin: e.target.checked }));
$('visible').addEventListener('change', (e) => save({ visible: e.target.checked }));
$('reminders').addEventListener('change', (e) => save({ reminders: e.target.checked }));

window.ems.onSettings(show);
window.ems.getSettings().then(show);
