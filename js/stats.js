// 学習の記録の集計(画面や保存には依存しない)
//
// activity = {
//   days: ['2026-11-27', ...]  学習した日(古い順)
//   date: '2026-11-28'         keys を数えている日
//   keys: ['単語:1', ...]      その日に学習した単語
// }

import { addDays } from './srs.js';

export const BACKUP_INTERVAL_DAYS = 30;
// 習得状況をまとめる番号の幅
export const BLOCK_SIZE = 100;

export const emptyActivity = () => ({ days: [], date: null, keys: [] });

const sortedUnique = (list) => [...new Set(list)].sort();

export function addActivity(activity, key, today) {
  const keys = activity.date === today ? activity.keys : [];
  return {
    days: sortedUnique([...activity.days, today]),
    date: today,
    keys: sortedUnique([...keys, key]),
  };
}

/** 日ごとの記録がまだないとき、単語の学習記録から作る */
export function activityFromProgress(records, today) {
  return {
    days: sortedUnique(records.map((record) => record.lastStudied).filter(Boolean)),
    date: today,
    keys: records.filter((record) => record.lastStudied === today).map((record) => record.key),
  };
}

export function mergeActivity(a, b) {
  const days = sortedUnique([...a.days, ...b.days]);
  if (a.date === b.date) return { days, date: a.date, keys: sortedUnique([...a.keys, ...b.keys]) };
  const newer = (a.date ?? '') > (b.date ?? '') ? a : b;
  return { days, date: newer.date, keys: [...newer.keys] };
}

/** 今日学習した単語の数(同じ単語は1回と数える) */
export const todayCount = (activity, today) => (activity.date === today ? activity.keys.length : 0);

/** 連続日数。今日まだ学習していなければ、昨日までの連続を数える */
export function streak(activity, today) {
  const days = new Set(activity.days);
  let day = days.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (days.has(day)) {
    count += 1;
    day = addDays(day, -1);
  }
  return count;
}

/** 「覚えた」と評価して、その後「ダメ」になっていない単語 */
export const isLearned = (record) => Boolean(record) && record.stage >= 1;

export const countLearned = (words, progress) =>
  words.filter((word) => isLearned(progress.get(word.key))).length;

/** 番号 1〜100、101〜200 … ごとの習得状況 */
export function summarizeBlocks(words, progress) {
  const blocks = new Map();
  for (const word of words) {
    const from = Math.floor((word.no - 1) / BLOCK_SIZE) * BLOCK_SIZE + 1;
    const block = blocks.get(from) ?? { from, to: from + BLOCK_SIZE - 1, learned: 0, total: 0 };
    block.total += 1;
    if (isLearned(progress.get(word.key))) block.learned += 1;
    blocks.set(from, block);
  }
  return [...blocks.values()].sort((a, b) => a.from - b.from);
}

/**
 * バックアップのお知らせを出すかどうか。
 * 最後の書き出し(まだなければ学習を始めた日)から30日たったら出す。
 */
export function backupDue(lastBackup, activity, today) {
  const since = lastBackup ?? activity.days[0];
  return Boolean(since) && addDays(since, BACKUP_INTERVAL_DAYS) <= today;
}
