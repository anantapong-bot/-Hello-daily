import { createLocalStore, createMemoryStore, PLAYER_KEY, rawExportFileName } from './storage/local.js';
import { createPlayerData } from './core/playerdata.js';
import { commitUpdate, bootState } from './core/reconcile.js';
import { todayLocal } from './core/dates.js';
import { speak as speakText } from './audio/speech.js';
import { esc, sideNavHtml, NAV_SCREENS, saveErrorText } from './ui/components.js';
import * as home from './ui/screens/home.js';
import * as round from './ui/screens/round.js';
import * as summary from './ui/screens/summary.js';
import * as arcade from './ui/screens/arcade.js';
import * as arcadeResult from './ui/screens/arcade-result.js';
import * as survival from './ui/screens/survival.js';
import * as survivalOver from './ui/screens/survival-over.js';
import * as dialogueList from './ui/screens/dialogue-list.js';
import * as dialogue from './ui/screens/dialogue.js';
import * as dialogueResult from './ui/screens/dialogue-result.js';
import * as mission from './ui/screens/mission.js';
import * as missionResult from './ui/screens/mission-result.js';
import * as storyMap from './ui/screens/story-map.js';
import * as lineComplete from './ui/screens/line-complete.js';
import * as storyComplete from './ui/screens/story-complete.js';
import { loadDialogues, loadStoryMap } from './core/dialogue.js';
import * as pairs from './ui/screens/pairs.js';
import * as falling from './ui/screens/falling.js';
import * as nickname from './ui/screens/nickname.js';
import * as placement from './ui/screens/placement.js';
import * as profile from './ui/screens/profile.js';
import * as grammar from './ui/screens/grammar.js';
import * as settings from './ui/screens/settings.js';
import * as weekly from './ui/screens/weekly.js';
import { bootScreen } from './core/onboarding.js';
import { availableModes } from './core/modes.js';
import { isDesktop, downloadText } from './ui/env.js';
import { msgHtml } from './ui/play-shell.js';
import { isSeedName, newestRoundDate, shiftDates } from './dev-seed.js';
import * as login from './ui/screens/login.js';
import { takeSetupFromLocation, loadSetup, applySetupText, hasSetupFragment } from './auth/setup.js';
import { BAD_SETUP_LINK_TEXT } from './ui/sync-text.js';
import { loadToken, saveToken, clearToken, isTokenShape } from './auth/token.js';
import { wasSignedIn, setSignedIn, loginSkipped, setLoginSkipped, getLastSynced, setLastSynced } from './auth/session.js';
import { createGithubStore } from './storage/github-remote.js';
import { syncNow, useCloudCopy, cancelSync, shouldAdopt } from './storage/sync.js';
import { createMounter } from './core/mounter.js';

export const screens = { login, home, round, summary, nickname, placement, profile, grammar, settings, weekly, arcade, 'arcade-result': arcadeResult, pairs, falling, survival, 'survival-over': survivalOver, 'dialogue-list': dialogueList, dialogue, 'dialogue-result': dialogueResult, mission, 'mission-result': missionResult, 'story-map': storyMap, 'line-complete': lineComplete, 'story-complete': storyComplete };

// baseline = updatedAt of the data this tab last loaded or saved; reconcile() merges if storage moved past it.
const mounter = createMounter();
const state = { unsaved: false, sync: { setup: null, remote: null, last: null, timer: null, saved: false }, hold: false, store: null, data: null, baseline: 0, items: [], vocab: [], vocabFailed: false, dialogues: [], dialoguesFailed: false, storyMap: null, storyMapFailed: false, current: 'home', params: {} };

function openStore() {
  try {
    return { store: createLocalStore(window.localStorage), saved: true };
  } catch {
    return { store: createMemoryStore(), saved: false };
  }
}

async function loadItems() {
  const parts = await Promise.all([1, 2, 3, 4].map(async (g) => {
    const res = await fetch(`content/g${g}.json`);
    if (!res.ok) throw new Error(`content g${g}: ${res.status}`);
    return res.json();
  }));
  return parts.flat();
}

async function loadVocab() {
  const res = await fetch('content/vocab.json');
  if (!res.ok) throw new Error(`content vocab: ${res.status}`);
  const v = await res.json();
  if (!Array.isArray(v)) throw new Error('content vocab: not an array');
  return v;
}

// opts = { multiplier } scales the rate (Survival stages); see audio/speech.js
const speak = (text, rate, opts) => speakText(text, rate ?? (state.data && state.data.settings.rate), undefined, undefined, opts);

function ctx() {
  return {
    store: state.store,
    get data() { return state.data; },
    // Replace the player data and save it (screens never mutate data in place).
    // If another tab/device saved this player after we last looked, merge instead of overwriting (reconcile).
    update(next) {
      const { data: out, replacedOther } = commitUpdate(state.store, next, state.baseline);
      state.data = out;
      state.baseline = out.updatedAt;
      state.unsaved = Boolean(state.store.lastError()); // the screen holds a round the store does not
      showSaveError(state.store.lastError() || (replacedOther ? 'player-replaced' : null));
      scheduleSync();
    },
    // Screens with unsaved UI state (an import waiting for confirmation) ask not to be redrawn by other tabs.
    holdRender(v) { state.hold = Boolean(v); },
    // Re-read the store into memory (after an import); keeps current data if the store has nothing valid.
    reload() {
      const d = state.store.load();
      if (d) { state.data = d; state.baseline = d.updatedAt; }
      state.unsaved = Boolean(state.store.lastError());
      showSaveError(state.store.lastError());
      scheduleSync(); // an import of the same player's file is uploaded too
      return d;
    },
    sync: syncApi(),
    navigate, items: state.items, vocab: state.vocab, vocabFailed: state.vocabFailed, dialogues: state.dialogues, dialoguesFailed: state.dialoguesFailed, storyMap: state.storyMap, storyMapFailed: state.storyMapFailed, speak, params: state.params,
  };
}

function message(root, text, withHome) {
  root.innerHTML = withHome ? msgHtml(text) : `<div class="msg"><p>${esc(text)}</p></div>`;
  const b = root.querySelector('[data-home]');
  if (b) b.addEventListener('click', () => navigate('home'));
}

// Stored text exists but could not be read: never silently start over. Resolves when the user chooses to.
// If the old text cannot be copied aside, starting over stays locked until it has been exported and the
// user confirms a second time that no copy is kept.
function unreadableScreen(root, store) {
  return new Promise((resolve) => {
    let exported = false;
    const paint = (noCopy) => {
      root.innerHTML = `<div class="msg"><p>${esc('อ่านข้อมูลที่บันทึกไว้ไม่ได้ ข้อมูลเดิมยังอยู่ในเครื่อง ยังไม่ถูกลบ ส่งออกไฟล์ดิบเก็บไว้ก่อน แล้วค่อยเลือกเริ่มใหม่ (สำเนาของข้อมูลเดิมจะถูกเก็บไว้ในเครื่องต่อไป)')}</p>
        ${noCopy ? `<p role="alert">${esc('เครื่องนี้เก็บสำเนาของข้อมูลเดิมไม่ได้ (พื้นที่เก็บข้อมูลเต็มหรือถูกปิดไว้) กด ส่งออกไฟล์ดิบ ก่อน ถ้าเริ่มใหม่ตอนนี้ ข้อมูลเดิมจะหายถ้าไม่ได้ส่งออกไว้')}</p>` : ''}
        <button type="button" class="cta" data-raw>ส่งออกไฟล์ดิบ</button>
        ${noCopy
          ? `<button type="button" class="cta" data-force ${exported ? '' : 'disabled'}>ยืนยันเริ่มใหม่โดยไม่เก็บสำเนา</button>`
          : '<button type="button" class="cta" data-fresh>เริ่มใหม่</button>'}</div>`;
      root.querySelector('[data-raw]').addEventListener('click', () => {
        const text = store.unreadable();
        if (text === null) return;
        downloadText(rawExportFileName(todayLocal()), text);
        exported = true;
        const f = root.querySelector('[data-force]');
        if (f) f.disabled = false;
      });
      root.querySelector('[data-fresh]')?.addEventListener('click', () => {
        if (store.acknowledgeUnreadable()) { root.innerHTML = ''; resolve(); } else paint(true);
      });
      root.querySelector('[data-force]')?.addEventListener('click', () => {
        if (!exported) return;
        store.acknowledgeUnreadable({ withoutCopy: true });
        root.innerHTML = '';
        resolve();
      });
    };
    paint(false);
  });
}

// Another tab changed the saved data: refresh memory; redraw unless the player is mid round/test/typing.
const QUIET_SCREENS = ['round', 'placement', 'nickname', 'arcade', 'pairs', 'falling', 'survival', 'dialogue', 'mission'];
// Screens that keep their own state while a sync finishes in the background (never redrawn by a sync).
const SYNC_STILL_SCREENS = ['settings', 'login'];
function adoptStored(noRender = []) {
  const d = state.store.load();
  if (!d) return;
  if (state.data && JSON.stringify(d) === JSON.stringify(state.data)) return; // our own write echoing back
  state.data = d;
  state.baseline = d.updatedAt;
  if (!QUIET_SCREENS.includes(state.current) && !noRender.includes(state.current) && !state.hold) render();
}
function onStorage(e) {
  if (e.key !== null && e.key !== PLAYER_KEY) return;
  adoptStored();
}

// ---- cloud sync (optional): only when a setup link was loaded, this device signed in, and it is online ----
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const syncReady = () => Boolean(state.sync.remote) && state.sync.saved && wasSignedIn() && loadToken() !== null;

async function runSync() {
  const sy = state.sync;
  if (!sy.remote || !sy.saved) return { status: 'needs-signin', reason: 'no-setup' };
  // A round the store could not save lives only in memory: syncing now would merge a stale stored copy over it.
  if (state.unsaved) { sy.last = { status: 'error', reason: 'save-failed' }; return sy.last; }
  const done = (r) => {
    sy.last = r;
    if (r.status === 'synced') setLastSynced(Date.now());
    if (!state.unsaved && shouldAdopt(r, state.store.lastError())) adoptStored(SYNC_STILL_SCREENS); // like another tab's save
  };
  const r = await syncNow({ local: state.store, remote: sy.remote, getToken: async () => loadToken() }, { onRerun: (rr) => { if (wasSignedIn()) done(rr); } });
  if (!wasSignedIn()) return { status: 'needs-signin', reason: 'signed-out' }; // signed out meanwhile: result ignored
  done(r);
  return r;
}

// Debounced, a no-op when not signed in. Never runs while the player is mid round/typing (QUIET_SCREENS): tries again later.
function scheduleSync(delay = 5000) {
  const sy = state.sync;
  if (!syncReady()) return;
  clearTimeout(sy.timer);
  sy.timer = setTimeout(() => {
    sy.timer = null;
    if (!syncReady() || !online()) return;
    if (QUIET_SCREENS.includes(state.current)) return scheduleSync(15000);
    runSync().catch(() => {});
    return undefined;
  }, delay);
}

function syncApi() {
  const sy = state.sync;
  return {
    get configured() { return Boolean(sy.setup); },
    // Paste-setup (the installed iPhone app cannot open a #setup= link). Returns {ok} or {ok:false, reason}; never throws.
    applySetup(text) {
      if (!sy.saved) return { ok: false, reason: 'save-failed' };
      const r = applySetupText(localStorage, text);
      if (!r.ok) return { ok: false, reason: r.reason };
      try { sy.setup = r.cfg; sy.remote = createGithubStore(r.cfg); } catch { sy.setup = null; sy.remote = null; return { ok: false, reason: 'save-failed' }; }
      return { ok: true };
    },
    signedIn: () => wasSignedIn(),
    lastResult: () => sy.last,
    lastSynced: () => getLastSynced(),
    // Pasted access token: shape check, then one real call to GitHub; only a token that works is stored. Never throws, never keeps the text.
    async connect(text) {
      const t = typeof text === 'string' ? text.trim() : '';
      if (!sy.remote || !isTokenShape(t)) return { ok: false, reason: 'shape' };
      try { await sy.remote.get(t); } catch (e) { return { ok: false, reason: e && typeof e.reason === 'string' ? (e.reason === 'network' || e.reason === 'timeout' ? 'offline' : e.reason) : 'failed' }; }
      if (!saveToken(t)) return { ok: false, reason: 'save-failed' };
      return { ok: true };
    },
    markSignedIn() { setSignedIn(true); setLoginSkipped(false); },
    markSkipped() { setLoginSkipped(true); },
    signOut() { setSignedIn(false); cancelSync(state.store); clearToken(); clearTimeout(sy.timer); sy.last = null; },
    run: runSync,
    // The player chose the cloud copy over this device's doc (the local doc goes to the backup slots first).
    async useCloud() {
      const r = await useCloudCopy({ local: state.store, remote: sy.remote, getToken: async () => loadToken() });
      sy.last = r;
      if (r.status === 'synced') { setLastSynced(Date.now()); state.unsaved = false; adoptStored(SYNC_STILL_SCREENS); }
      return r;
    },
  };
}

// A plain dismissible notice (not tied to a save error).
function showNotice(text) {
  const n = document.createElement('div');
  n.className = 'notice';
  n.setAttribute('role', 'alert');
  const t = document.createElement('span');
  t.textContent = text;
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = 'ปิด';
  b.style.textDecoration = 'underline';
  b.addEventListener('click', () => n.remove());
  n.append(t, b);
  document.body.prepend(n);
}

// Visible, dismissible notice outside #app so screen renders do not wipe it; cleared when a save succeeds.
function showSaveError(err) {
  let n = document.getElementById('save-error');
  if (!err) { if (n) n.remove(); return; }
  if (n && n.dataset.code === String(err)) return;
  if (n) n.remove();
  n = document.createElement('div');
  n.dataset.code = String(err);
  n.id = 'save-error';
  n.className = 'notice';
  n.setAttribute('role', 'alert');
  const t = document.createElement('span');
  t.textContent = saveErrorText(err);
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = 'ปิด';
  b.style.textDecoration = 'underline';
  b.addEventListener('click', () => n.remove());
  n.append(t, b);
  document.body.prepend(n);
}

function render() {
  mounter.mount(renderScreen); // screens may return an unmount function
}

function renderScreen() {
  const app = document.getElementById('app');
  const screen = screens[state.current];
  let root = app;
  if (screen && NAV_SCREENS.includes(state.current)) {
    // Side navigation only on the main screens; round, placement, nickname and summary stay in focus mode.
    app.innerHTML = `<div class="shell">${sideNavHtml(state.current, availableModes(state.data, !isDesktop(), state.items, state.vocab, state.dialogues, state.storyMap))}<div class="shell-main"></div></div>`;
    root = app.querySelector('.shell-main');
    for (const b of app.querySelectorAll('[data-nav]')) b.addEventListener('click', () => navigate(b.dataset.nav));
  } else {
    app.innerHTML = '';
  }
  if (!screen) { message(root, 'ไม่พบหน้านี้', true); return undefined; }
  try {
    return screen.render(root, ctx());
  } catch (e) {
    console.error(e);
    message(root, 'เกิดข้อผิดพลาดในหน้านี้', true);
    return undefined;
  }
}

export function navigate(screen, params = {}) {
  // a stale announcement from the previous screen must not linger for a screen-reader user (a screen that
  // announces on open does so after this, through announce())
  const live = typeof document === 'undefined' ? null : document.getElementById('live');
  if (live) live.textContent = '';
  state.hold = false;
  state.current = screen;
  state.params = params;
  render();
}

// Dev hook: localhost only, ?seed=<name> loads tests/fixtures/<name>.json with dates shifted to the present.
async function applySeed(store) {
  const host = location.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') return;
  const name = new URLSearchParams(location.search).get('seed');
  if (!isSeedName(name)) return;
  const res = await fetch(`tests/fixtures/${name}.json`);
  if (!res.ok) return;
  let d = await res.json();
  const anchor = newestRoundDate(d);
  if (anchor) {
    const t = new Date();
    if (name === 'week-in') t.setDate(t.getDate() - 1); // newest round = yesterday, today still to play
    const pad = (n) => String(n).padStart(2, '0');
    d = shiftDates(d, anchor, `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`);
  }
  const r = store.importText(JSON.stringify(d));
  if (!r.ok) console.warn('seed import failed:', r.reason);
}

async function boot() {
  const root = document.getElementById('app');
  const { store, saved } = openStore();
  state.store = store;
  // Setup link (#setup=...): save the config under its own key and clear the fragment. Never blocks boot.
  try {
    const hadLink = hasSetupFragment(location);
    const took = saved ? takeSetupFromLocation(location, history, localStorage) : false;
    if (hadLink && !took) showNotice(BAD_SETUP_LINK_TEXT);
  } catch { /* optional */ }
  state.sync.saved = saved;
  try {
    state.sync.setup = saved ? loadSetup(localStorage) : null;
    state.sync.remote = state.sync.setup ? createGithubStore(state.sync.setup) : null;
  } catch { state.sync.setup = null; state.sync.remote = null; }
  try {
    await applySeed(store);
  } catch { /* seed is optional */ }
  const { data: loaded, unreadable } = bootState(store);
  if (unreadable) await unreadableScreen(root, store);
  state.data = loaded ?? createPlayerData(`p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, Date.now());
  state.baseline = state.data.updatedAt;
  if (saved) window.addEventListener('storage', onStorage);
  if (!saved) {
    const n = document.createElement('div');
    n.className = 'notice';
    n.textContent = 'เครื่องนี้เก็บความคืบหน้าไม่ได้ ปิดหน้านี้แล้วข้อมูลจะหาย';
    document.body.prepend(n);
  }
  try {
    state.items = await loadItems();
  } catch {
    return message(root, 'โหลดเนื้อหาไม่สำเร็จ ลองรีเฟรชหน้านี้อีกครั้ง', false);
  }
  try {
    state.vocab = await loadVocab();
  } catch {
    state.vocab = []; // the card game says so; everything else still works
    state.vocabFailed = true;
  }
  try {
    state.dialogues = await loadDialogues(fetch);
  } catch {
    state.dialogues = []; // the dialogue mode says so; everything else still works
    state.dialoguesFailed = true;
  }
  try {
    state.storyMap = await loadStoryMap(fetch);
  } catch {
    state.storyMap = null; // story missions say so; everything else still works
    state.storyMapFailed = true;
  }
  // First run: login (only when a setup link was loaded and not skipped) -> nickname -> placement -> home.
  const dev = devScreen();
  navigate(dev ?? bootScreen({ loaded, hasSetup: Boolean(state.sync.setup), skipped: loginSkipped() }), dev ? devParams() : undefined);
  scheduleSync(0); // after the first render, non-blocking; a no-op unless signed in
}

// Dev hook: localhost only, ?screen=<name> opens that screen at boot (after the seed import).
function devScreen() {
  const host = location.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') return null;
  const name = new URLSearchParams(location.search).get('screen');
  return typeof name === 'string' && Object.hasOwn(screens, name) ? name : null;
}

// Dev hook: ?params=<json> passes params to the ?screen= screen (localhost only; bad JSON is ignored).
function devParams() {
  try {
    const v = JSON.parse(new URLSearchParams(location.search).get('params'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : undefined;
  } catch { return undefined; }
}

if (typeof document !== 'undefined') {
  boot().catch((e) => {
    console.error(e);
    message(document.getElementById('app'), 'เปิดแอปไม่สำเร็จ ลองรีเฟรชหน้านี้อีกครั้ง', false);
  });
}
