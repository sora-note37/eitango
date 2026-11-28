// 設定画面(1回の語数・発音・CSV読み込み・バックアップ)

import * as db from './db.js';
import { $, element, showScreen } from './dom.js';
import { decodeCsv, parseWordCsv } from './csv.js';
import { buildBackup, backupFileName, parseBackup, mergeBackup } from './backup.js';
import { toDay } from './srs.js';

export const SIZES = [10, 20, 30, 50];

/**
 * state:        アプリの状態
 * pickSettings: 保存する設定を取り出す
 * saveSettings: 設定を保存する
 * reload:       端末のデータを読み直す
 * fail:         保存に失敗したとき
 */
export function createSettings({ state, pickSettings, saveSettings, reload, fail }) {
  function showMessage(id, lines, isError = false) {
    const box = $(id);
    box.replaceChildren(...lines.map((line) => element('p', '', line)));
    box.classList.toggle('error', isError);
    box.hidden = false;
  }

  function render() {
    document.querySelectorAll('[data-size]').forEach((button) => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.size) === state.size));
    });
    $('auto-speak').checked = state.autoSpeak;
    $('last-backup').textContent = `前回の書き出し: ${state.lastBackup ?? 'まだありません'}`;
    $('export-button').disabled = state.words.length === 0;
  }

  function open() {
    $('import-message').hidden = true;
    $('backup-message').hidden = true;
    render();
    showScreen('settings');
  }

  // ---------- CSV読み込み ----------

  async function importCsv(file) {
    try {
      const { words, errors } = parseWordCsv(decodeCsv(await file.arrayBuffer()));
      if (words.length === 0) {
        showMessage('import-message', ['読み込める単語がありませんでした。', ...errors.slice(0, 5)], true);
        return;
      }
      const { added, updated } = await db.importWords(words);
      await reload();

      const lines = [`読み込みました。追加 ${added}語、上書き ${updated}語`];
      if (errors.length > 0) {
        lines.push(`確認が必要な行が ${errors.length}件あります。`, ...errors.slice(0, 5));
      }
      showMessage('import-message', lines, errors.length > 0);
      render();
    } catch (error) {
      console.error(error);
      showMessage('import-message', ['読み込めませんでした。', error?.message ?? String(error)], true);
    }
  }

  // ---------- バックアップ ----------

  function download(file) {
    const link = element('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  /**
   * ファイルを保存する。スマホは共有シート、PCはダウンロード。
   * 戻り値は 'shared' / 'downloaded' / 'cancelled'
   */
  async function saveFile(file) {
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return 'shared';
      } catch (error) {
        if (error.name === 'AbortError') return 'cancelled';
        console.error(error);
      }
    }
    download(file);
    return 'downloaded';
  }

  async function exportBackup() {
    const today = toDay();
    // iPhone の共有シートはボタンを押した直後しか開けないので、画面上のデータから作る
    const json = buildBackup({
      words: state.words,
      progress: [...state.progress.values()],
      activity: state.activity,
      settings: pickSettings(),
    });
    const file = new File([json], backupFileName(today), { type: 'application/json' });
    try {
      const result = await saveFile(file);
      if (result === 'cancelled') {
        showMessage('backup-message', ['書き出しを中止しました。'], true);
        return;
      }
      await db.setMeta('lastBackup', today);
      state.lastBackup = today;
      render();
      showMessage('backup-message', [result === 'shared'
        ? `書き出しました: ${file.name}`
        : `ダウンロードしました: ${file.name}`]);
    } catch (error) {
      fail(error);
    }
  }

  async function importBackup(file) {
    try {
      const backup = parseBackup(await file.text());
      const empty = state.words.length === 0 && state.progress.size === 0;
      const changes = mergeBackup({
        words: state.words,
        progress: [...state.progress.values()],
        activity: state.activity,
        lastBackup: state.lastBackup,
      }, backup);

      const meta = { activity: changes.activity, lastBackup: changes.lastBackup };
      // まっさらな端末に戻すときは、設定も元に戻す
      if (empty && backup.settings) meta.settings = backup.settings;
      await db.restore({ words: changes.words, progress: changes.progress, meta });
      await reload();
      render();
      showMessage('backup-message', [
        '読み込みました。',
        `単語の追加 ${changes.words.length}語、学習記録の反映 ${changes.progress.length}語`,
      ]);
    } catch (error) {
      console.error(error);
      showMessage('backup-message', ['読み込めませんでした。', error?.message ?? String(error)], true);
    }
  }

  // ---------- 操作の登録 ----------

  function bindFile(buttonId, inputId, load) {
    $(buttonId).addEventListener('click', () => $(inputId).click());
    $(inputId).addEventListener('change', async (event) => {
      const input = event.target;
      const [file] = input.files;
      if (file) await load(file);
      input.value = ''; // 同じファイルをもう一度選べるようにする
    });
  }

  bindFile('import-button', 'csv-input', importCsv);
  bindFile('restore-button', 'backup-input', importBackup);
  $('export-button').addEventListener('click', exportBackup);
  document.querySelectorAll('[data-size]').forEach((button) => {
    button.addEventListener('click', () => {
      state.size = Number(button.dataset.size);
      render();
      saveSettings();
    });
  });
  $('auto-speak').addEventListener('change', (event) => {
    state.autoSpeak = event.target.checked;
    saveSettings();
  });

  return { open };
}
