// バックアップファイル(JSON)の作成・読み取り・合流

import { KINDS } from './csv.js';
import { GOOD_INTERVALS, toDay } from './srs.js';
import { emptyActivity, mergeActivity } from './stats.js';

const APP = 'eitango';
const FORMAT = 1;

export const backupFileName = (today) => `eitango-backup-${today.replaceAll('-', '')}.json`;

export function buildBackup({ words, progress, activity, settings }, now = new Date()) {
  return JSON.stringify({
    app: APP,
    format: FORMAT,
    exportedOn: toDay(now),
    words,
    progress,
    activity,
    settings,
  });
}

const isText = (value) => typeof value === 'string';
const isOptionalText = (value) => value === undefined || isText(value);
const isDay = (value) => isText(value) && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isCount = (value) => Number.isInteger(value) && value >= 0;
const isList = (value, check) => Array.isArray(value) && value.every(check);

const isWord = (word) => Boolean(word)
  && KINDS.includes(word.kind)
  && Number.isInteger(word.no) && word.no >= 1
  && word.key === `${word.kind}:${word.no}`
  && isText(word.word) && word.word !== ''
  && isText(word.meaning) && isText(word.pos) && isText(word.example)
  // 後から追加した項目は、追加する前に書き出したファイルには入っていない
  && isOptionalText(word.idioms) && isOptionalText(word.exampleJa);

const isRecord = (record) => Boolean(record)
  && isText(record.key)
  && isCount(record.stage) && record.stage <= GOOD_INTERVALS.length
  && isDay(record.lastStudied) && isDay(record.nextDue)
  && isCount(record.correct) && isCount(record.wrong);

const isActivity = (activity) => Boolean(activity)
  && isList(activity.days, isDay)
  && (activity.date === null || isDay(activity.date))
  && isList(activity.keys, isText);

/** ファイルの中身を確かめて返す。少しでもおかしければ全体を読み込まない */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('バックアップファイルではないか、ファイルが壊れています。');
  }
  if (data?.app !== APP) throw new Error('このアプリのバックアップファイルではありません。');
  if (data.format !== FORMAT) {
    throw new Error('新しい形式のファイルです。アプリを最新にしてから読み込んでください。');
  }
  if (!isList(data.words, isWord) || !isList(data.progress, isRecord)
    || !isActivity(data.activity) || !isDay(data.exportedOn)) {
    throw new Error('ファイルの内容が壊れているため、読み込めません。');
  }
  return data;
}

const answers = (record) => record.correct + record.wrong;

function isNewer(incoming, current) {
  if (!current) return true;
  if (incoming.lastStudied !== current.lastStudied) return incoming.lastStudied > current.lastStudied;
  // 同じ日なら、回答した回数が多い方を新しいとみなす
  return answers(incoming) > answers(current);
}

/**
 * 端末のデータにバックアップを合流させる。書き換える分だけを返す。
 * - 単語データ: 端末にない単語を追加する(端末にある単語は変えない)
 * - 学習記録: 単語ごとに、新しい方を残す
 */
export function mergeBackup(local, backup) {
  const wordKeys = new Set(local.words.map((word) => word.key));
  const records = new Map(local.progress.map((record) => [record.key, record]));
  const lastBackups = [local.lastBackup, backup.exportedOn].filter(Boolean).sort();

  return {
    words: backup.words.filter((word) => !wordKeys.has(word.key)),
    progress: backup.progress.filter((record) => isNewer(record, records.get(record.key))),
    activity: mergeActivity(local.activity ?? emptyActivity(), backup.activity),
    lastBackup: lastBackups.at(-1),
  };
}
