// ホーム・記録・結果の画面と、アプリの起動

import * as db from './db.js';
import { $, element, showScreen } from './dom.js';
import { KINDS } from './csv.js';
import { createStudy } from './study.js';
import { createSettings, SIZES } from './settings.js';
import { canSpeak } from './speech.js';
import {
  SESSION_SIZE, toDay, applyRating, groupWords, selectWords, selectInOrder, createSession,
} from './srs.js';
import {
  activityFromProgress, addActivity, todayCount, streak, countLearned, summarizeBlocks, backupDue,
} from './stats.js';

const DEFAULT_RANGE = { from: 1, to: 100 };

const state = {
  words: [],
  progress: new Map(),
  activity: null, // 日ごとの記録
  lastBackup: null, // 最後に書き出した日
  mode: '単語',
  format: 'card', // 'card' / 'choice' / 'typing'
  direction: 'enja', // 4択の向き: 'enja'(英→日) / 'jaen'(日→英)
  order: 'number', // カードの順番: 'number'(番号順) / 'random'
  cursor: Object.fromEntries(KINDS.map((kind) => [kind, 0])), // 番号順で最後に答えた番号
  autoSpeak: false,
  size: SESSION_SIZE, // 1回の語数
  ranges: Object.fromEntries(KINDS.map((kind) => [kind, { ...DEFAULT_RANGE }])),
};

const study = createStudy({
  record: async ({ key, kind, no }, rating, session) => {
    const today = toDay();
    const record = applyRating(state.progress.get(key), key, rating, today);
    const activity = addActivity(state.activity, key, today);
    // 「ダメ」の出し直しでは、続きの番号を戻さない
    const advances = session.inOrder && !session.firstRatings.has(key);
    await db.saveStudy(record, activity);
    state.progress.set(key, record);
    state.activity = activity;
    if (advances) {
      state.cursor[kind] = no;
      saveSettings();
    }
  },
  finish: renderResult,
  fail: showError,
});

const settings = createSettings({
  state, pickSettings, saveSettings, reload: loadData, fail: showError,
});

// ---------- 保存と読み込み ----------

function pickSettings() {
  const { mode, format, direction, order, cursor, autoSpeak, size, ranges } = state;
  return { mode, format, direction, order, cursor, autoSpeak, size, ranges };
}

function saveSettings() {
  db.setMeta('settings', pickSettings()).catch(showError);
}

async function loadData() {
  const [words, records, saved, activity, lastBackup] = await Promise.all([
    db.getAllWords(),
    db.getAllProgress(),
    db.getMeta('settings'),
    db.getMeta('activity'),
    db.getMeta('lastBackup'),
  ]);
  state.words = words;
  state.progress = new Map(records.map((record) => [record.key, record]));
  state.activity = activity ?? activityFromProgress(records, toDay());
  state.lastBackup = lastBackup ?? null;
  if (saved) {
    const { ranges, cursor, ...rest } = saved;
    Object.assign(state, rest);
    Object.assign(state.ranges, ranges);
    Object.assign(state.cursor, cursor);
    if (!SIZES.includes(state.size)) state.size = SESSION_SIZE;
  }
}

// ---------- ホーム ----------

const wordsOfMode = () => state.words.filter((word) => word.kind === state.mode);

function wordsInRange() {
  const { from, to } = state.ranges[state.mode];
  return wordsOfMode().filter((word) => word.no >= from && word.no <= to);
}

// 番号順は、フラッシュカードだけで使う
const isInOrder = () => state.format === 'card' && state.order === 'number';

/** 次の回で出す単語 */
function pickWords() {
  const words = wordsInRange();
  return isInOrder()
    ? selectInOrder(words, state.cursor[state.mode], state.size)
    : selectWords(words, state.progress, toDay(), state.size);
}

function markPressed(name) {
  document.querySelectorAll(`[data-${name}]`).forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset[name] === state[name]));
  });
}

function renderHome({ keepInputs = false } = {}) {
  ['mode', 'format', 'direction', 'order'].forEach(markPressed);
  $('direction-group').hidden = state.format !== 'choice';
  $('order-group').hidden = state.format !== 'card';

  const today = toDay();
  $('home-today').textContent = todayCount(state.activity, today);
  $('home-streak').textContent = streak(state.activity, today);
  $('backup-reminder').hidden = !backupDue(state.lastBackup, state.activity, today);

  const all = wordsOfMode();
  const hasData = all.length > 0;
  $('home-empty').hidden = hasData;
  $('home-summary').hidden = !hasData;
  $('study-options').hidden = !hasData;
  if (!hasData) return;

  const numbers = all.map((word) => word.no);
  $('registered').textContent =
    `登録 ${Math.min(...numbers)}〜${Math.max(...numbers)}番（${all.length}語）`;

  const { from, to } = state.ranges[state.mode];
  if (!keepInputs) {
    $('range-from').value = from || '';
    $('range-to').value = to || '';
  }

  const target = wordsInRange();
  const { due, fresh } = groupWords(target, state.progress, today);
  $('count-due').textContent = due.length;
  $('count-fresh').textContent = fresh.length;
  $('count-learned').textContent = countLearned(target, state.progress);
  $('count-total').textContent = `/${target.length}`;

  const next = pickWords();
  let note = '';
  let canRewind = false;
  if (!from || !to) note = '出題範囲の番号を入れてください。';
  else if (from > to) note = '範囲の始まりが終わりより大きくなっています。';
  else if (target.length === 0) note = 'この範囲に単語がありません。';
  else if (isInOrder()) {
    note = `${next[0].no}番から出題します。`;
    canRewind = next[0].no !== Math.min(...target.map((word) => word.no));
  } else if (due.length === 0 && fresh.length === 0) {
    note = '今日の復習は終わっています。練習として出題します。';
  }
  $('range-note').textContent = note;
  $('order-rewind').hidden = !canRewind;

  const size = next.length;
  $('start-button').disabled = size === 0;
  $('start-button').textContent = size === 0 ? 'スタート' : `スタート（${size}語）`;
}

function onRangeInput() {
  state.ranges[state.mode] = {
    from: Number($('range-from').value) || 0,
    to: Number($('range-to').value) || 0,
  };
  renderHome({ keepInputs: true });
  saveSettings();
}

function startSession() {
  const words = pickWords();
  if (words.length === 0) return;
  study.start({
    session: createSession(words, { inOrder: isInOrder() }),
    format: state.format,
    direction: state.direction,
    pool: wordsOfMode(),
    autoSpeak: state.autoSpeak,
  });
}

// ---------- 記録 ----------

function renderRecords() {
  const today = toDay();
  const words = wordsOfMode();
  $('records-today').textContent = todayCount(state.activity, today);
  $('records-streak').textContent = streak(state.activity, today);
  $('records-title').textContent = `覚えた${state.mode}`;
  $('records-total').textContent = words.length === 0
    ? 'データなし'
    : `${countLearned(words, state.progress)} / ${words.length}語`;

  $('records-list').replaceChildren(...summarizeBlocks(words, state.progress).map((block) => {
    const item = element('li');
    const label = element('div', 'block-label');
    label.append(
      element('span', '', `${block.from}〜${block.to}番`),
      element('strong', '', `${block.learned} / ${block.total}`),
    );
    const bar = element('progress');
    bar.max = block.total;
    bar.value = block.learned;
    bar.setAttribute('aria-label', `${block.from}〜${block.to}番で覚えた割合`);
    item.append(label, bar);
    return item;
  }));

  showScreen('records');
}

// ---------- 結果 ----------

function renderResult(session) {
  const ratings = [...session.firstRatings.values()];
  const countOf = (rating) => ratings.filter((value) => value === rating).length;

  $('result-total').textContent = `${session.total}語を学習しました`;
  $('result-good').textContent = countOf('good');
  $('result-unsure').textContent = countOf('unsure');
  $('result-bad').textContent = countOf('bad');

  const missed = [...session.missed.values()];
  $('result-missed').hidden = missed.length === 0;
  $('result-list').replaceChildren(...missed.map((word) => {
    const item = element('li');
    item.append(element('strong', '', word.word), element('span', '', word.meaning));
    return item;
  }));

  showScreen('result');
}

function goHome() {
  study.stop();
  renderHome();
  showScreen('home');
}

// ---------- 起動 ----------

function showError(error) {
  console.error(error);
  $('error-banner').textContent =
    'データの保存や読み出しに失敗しました。アプリを開き直してください。';
  $('error-banner').hidden = false;
}

function bindEvents() {
  for (const name of ['mode', 'format', 'direction', 'order']) {
    document.querySelectorAll(`[data-${name}]`).forEach((button) => {
      button.addEventListener('click', () => {
        state[name] = button.dataset[name];
        renderHome();
        saveSettings();
      });
    });
  }
  $('range-form').addEventListener('input', onRangeInput);
  $('range-form').addEventListener('submit', (event) => {
    event.preventDefault();
    document.activeElement?.blur();
  });
  $('start-button').addEventListener('click', startSession);
  $('order-rewind').addEventListener('click', () => {
    state.cursor[state.mode] = 0;
    renderHome();
    saveSettings();
  });

  $('open-records').addEventListener('click', renderRecords);
  $('open-settings').addEventListener('click', settings.open);
  $('empty-import').addEventListener('click', settings.open);
  $('backup-reminder').addEventListener('click', settings.open);
  $('records-back').addEventListener('click', goHome);
  $('settings-back').addEventListener('click', goHome);

  $('study-quit').addEventListener('click', goHome);

  $('result-again').addEventListener('click', () => {
    if (wordsInRange().length > 0) startSession();
    else goHome();
  });
  $('result-home').addEventListener('click', goHome);

  // 日付が変わってから開き直したときに、件数を更新する
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !$('screen-home').hidden) renderHome();
  });
}

function setupOffline() {
  const status = $('offline-status');
  if (!('serviceWorker' in navigator)) {
    status.textContent = 'このブラウザではオフラインで使えません。';
    return;
  }
  navigator.serviceWorker.register('./sw.js').catch((error) => {
    console.error(error);
    status.textContent = 'オフラインの準備に失敗しました。';
  });
  navigator.serviceWorker.ready.then(() => {
    status.textContent = 'オフラインで使う準備ができています。';
  });
}

async function main() {
  setupOffline();
  $('speech-panel').hidden = !canSpeak;
  // 端末の空きが減っても、保存したデータが消されにくくする
  navigator.storage?.persist?.().catch(() => {});
  try {
    await loadData();
    bindEvents();
    renderHome();
    showScreen('home');
  } catch (error) {
    showError(error);
  }
}

main();
