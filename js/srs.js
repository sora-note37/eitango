// 間隔反復と出題の組み立て(画面や保存には依存しない)

export const SESSION_SIZE = 20;
// 「覚えた」が続くと 7日 → 14日 → 30日 → 60日 と延びる
export const GOOD_INTERVALS = [7, 14, 30, 60];
export const UNSURE_INTERVAL = 3;
export const BAD_INTERVAL = 1;
// 「ダメ」の単語は、この数のカードをはさんで出し直す
export const RETRY_GAP = 3;

/** 端末の現地時間で YYYY-MM-DD を返す */
export function toDay(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(day, count) {
  const [y, m, d] = day.split('-').map(Number);
  return toDay(new Date(y, m - 1, d + count));
}

/**
 * 自己評価を学習記録に反映して、新しい記録を返す。
 * rating: 'good'(覚えた) / 'unsure'(あやしい) / 'bad'(ダメ)
 *
 * 復習日より前の出題(練習や、同じ回の出し直し)では、
 * 「覚えた」で間隔を延ばさず、「あやしい」で復習日を後ろにずらさない。
 */
export function applyRating(previous, key, rating, today) {
  const record = previous
    ? { ...previous }
    : { key, stage: 0, lastStudied: null, nextDue: null, correct: 0, wrong: 0 };
  const early = Boolean(previous) && previous.nextDue > today;

  if (rating === 'bad') {
    record.stage = 0;
    record.nextDue = addDays(today, BAD_INTERVAL);
    record.wrong += 1;
  } else if (rating === 'unsure') {
    const due = addDays(today, UNSURE_INTERVAL);
    record.nextDue = early && previous.nextDue < due ? previous.nextDue : due;
    record.correct += 1;
  } else if (rating === 'good') {
    if (!early) {
      const index = Math.min(record.stage, GOOD_INTERVALS.length - 1);
      record.nextDue = addDays(today, GOOD_INTERVALS[index]);
      record.stage = Math.min(record.stage + 1, GOOD_INTERVALS.length);
    }
    record.correct += 1;
  } else {
    throw new Error(`unknown rating: ${rating}`);
  }

  record.lastStudied = today;
  return record;
}

export function shuffle(list, random = Math.random) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** 単語を「復習日が来た」「未学習」「復習日前」に分ける */
export function groupWords(words, progress, today) {
  const groups = { due: [], fresh: [], later: [] };
  for (const word of words) {
    const record = progress.get(word.key);
    if (!record) groups.fresh.push(word);
    else if (record.nextDue <= today) groups.due.push(word);
    else groups.later.push(word);
  }
  return groups;
}

/** 1回分の単語を選ぶ。復習日 → 未学習 → 復習日前 の順に枠を埋める */
export function selectWords(words, progress, today, size = SESSION_SIZE, random = Math.random) {
  const { due, fresh, later } = groupWords(words, progress, today);
  // 復習がたまったときは、期日が古いものから(同じ日の中ではランダム)
  const dueOrdered = shuffle(due, random).sort((a, b) =>
    progress.get(a.key).nextDue.localeCompare(progress.get(b.key).nextDue));
  const picked = [...dueOrdered, ...shuffle(fresh, random), ...shuffle(later, random)].slice(0, size);
  return shuffle(picked, random);
}

/**
 * 番号順の出題: after 番より後から size 語を選ぶ(復習日は見ない)。
 * 範囲の終わりまで進んでいたら、範囲の最初に戻る。
 */
export function selectInOrder(words, after, size = SESSION_SIZE) {
  const sorted = [...words].sort((a, b) => a.no - b.no);
  const start = Math.max(sorted.findIndex((word) => word.no > after), 0);
  return sorted.slice(start, start + size);
}

export function createSession(words, { inOrder = false } = {}) {
  return {
    // 番号順の回は、どこまで進んだかを覚えて次の回に続ける
    inOrder,
    queue: [...words],
    total: words.length,
    // 単語ごとの最初の評価(結果画面の集計用)
    firstRatings: new Map(),
    // 一度でも「ダメ」になった単語
    missed: new Map(),
  };
}

/** 先頭のカードを評価して次へ進む。「ダメ」は数問後に出し直す */
export function advanceSession(session, rating) {
  const word = session.queue.shift();
  if (!session.firstRatings.has(word.key)) session.firstRatings.set(word.key, rating);
  if (rating === 'bad') {
    session.missed.set(word.key, word);
    session.queue.splice(Math.min(RETRY_GAP, session.queue.length), 0, word);
  }
}
