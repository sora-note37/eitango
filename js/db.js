// 端末内(IndexedDB)の保存。単語データと学習記録は別の入れ物に分ける。
// そのため CSV を読み込み直しても学習記録は変わらない。

const DB_NAME = 'eitango';
const DB_VERSION = 1;

let opening = null;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('words', { keyPath: 'key' });
      db.createObjectStore('progress', { keyPath: 'key' });
      db.createObjectStore('meta');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = null; };
      // iPhone では長く裏に回ると接続が切れることがあるので、次回開き直す
      db.onclose = () => { opening = null; };
      resolve(db);
    };
    request.onerror = () => { opening = null; reject(request.error); };
  });
  return opening;
}

/** 1つのトランザクションを実行し、書き込みが完了してから結果を返す */
async function run(storeNames, mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeNames, mode);
    const stores = [storeNames].flat().map((name) => transaction.objectStore(name));
    const result = action(...stores);
    transaction.oncomplete = () => resolve(result?.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export const getAllWords = () => run('words', 'readonly', (store) => store.getAll());
export const getAllProgress = () => run('progress', 'readonly', (store) => store.getAll());
export const getMeta = (key) => run('meta', 'readonly', (store) => store.get(key));
export const setMeta = (key, value) => run('meta', 'readwrite', (store) => store.put(value, key));

/** 1問ぶんの学習記録と、日ごとの記録をまとめて保存する */
export const saveStudy = (record, activity) =>
  run(['progress', 'meta'], 'readwrite', (progress, meta) => {
    progress.put(record);
    meta.put(activity, 'activity');
  });

/** バックアップから合流した分を書き込む。途中で失敗したら何も変わらない */
export const restore = ({ words, progress, meta }) =>
  run(['words', 'progress', 'meta'], 'readwrite', (wordStore, progressStore, metaStore) => {
    words.forEach((word) => wordStore.put(word));
    progress.forEach((record) => progressStore.put(record));
    Object.entries(meta).forEach(([key, value]) => metaStore.put(value, key));
  });

/** 単語を追加または上書きする。今ある単語は消さない */
export async function importWords(words) {
  const count = { added: 0, updated: 0 };
  await run('words', 'readwrite', (store) => {
    const request = store.getAllKeys();
    request.onsuccess = () => {
      const existing = new Set(request.result);
      for (const word of words) {
        count[existing.has(word.key) ? 'updated' : 'added'] += 1;
        store.put(word);
      }
    };
  });
  return count;
}
