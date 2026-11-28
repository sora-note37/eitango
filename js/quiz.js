// 4択テストとタイピングの出題・判定(画面や保存には依存しない)

import { shuffle } from './srs.js';

export const CHOICE_COUNT = 4;
// 誤答の選択肢は、まず番号がこの差までの単語から選ぶ
export const NEAR_DISTANCE = 10;

/** 画面に出す主な意味(「；」の先頭) */
export function mainMeaning(word) {
  return word.meaning.split(/[；;]/)[0].trim() || word.meaning;
}

/** 意味を比べるために、かっこ書きや助詞を除いた形に分ける */
export function meaningSet(meaning) {
  return new Set(meaning
    .replace(/（[^（）]*）|\([^()]*\)/g, '')
    .replace(/[～〜…]/g, '')
    .split(/[；;，,、]/)
    .map((part) => part.trim().replace(/^[をにと]/, ''))
    .filter(Boolean));
}

export function sharesMeaning(a, b) {
  const meanings = meaningSet(a.meaning);
  return [...meaningSet(b.meaning)].some((meaning) => meanings.has(meaning));
}

/**
 * 正解を含む選択肢を作る。誤答は次の順に選ぶ。
 * 1. 同じ品詞で番号が近い単語  2. 同じ品詞の単語  3. それでも足りなければ番号が近い単語
 * 意味が重なる単語は、正解が2つにならないように選ばない。
 */
export function buildChoices(answer, pool, random = Math.random) {
  const distance = (word) => Math.abs(word.no - answer.no);
  const others = pool.filter((word) => word.kind === answer.kind && word.key !== answer.key);
  const samePos = others.filter((word) => word.pos === answer.pos);
  const candidates = [
    ...shuffle(samePos.filter((word) => distance(word) <= NEAR_DISTANCE), random),
    ...shuffle(samePos.filter((word) => distance(word) > NEAR_DISTANCE), random),
    ...others.filter((word) => word.pos !== answer.pos).sort((a, b) => distance(a) - distance(b)),
  ];

  const choices = [answer];
  for (const word of candidates) {
    if (choices.length === CHOICE_COUNT) break;
    const clashes = choices.some((chosen) =>
      normalizeAnswer(chosen.word) === normalizeAnswer(word.word) || sharesMeaning(chosen, word));
    if (!clashes) choices.push(word);
  }
  return shuffle(choices, random);
}

/** 大文字小文字、前後の空白、全角英字などの違いをそろえる */
export function normalizeAnswer(text) {
  return text.normalize('NFKC').replace(/[‘’]/g, "'").trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * タイピングの判定。
 * 'empty'(未入力) / 'correct' / 'synonym'(同じ意味の別の登録単語) / 'wrong'
 */
export function judgeTyping(input, target, pool) {
  const typed = normalizeAnswer(input);
  if (!typed) return 'empty';
  if (typed === normalizeAnswer(target.word)) return 'correct';
  const synonym = pool.some((word) =>
    word.kind === target.kind
    && word.pos === target.pos
    && normalizeAnswer(word.word) === typed
    && sharesMeaning(word, target));
  return synonym ? 'synonym' : 'wrong';
}

/** 頭文字と文字数のヒント。例: "c _ _ _ _ _（6文字）" */
export function hintText(headword) {
  const letters = [...headword.trim()];
  const masked = letters
    .map((letter, index) => {
      if (index === 0) return letter;
      if (/\s/.test(letter)) return ' ';
      return /[A-Za-z]/.test(letter) ? '_' : letter;
    })
    .join(' ');
  const count = letters.filter((letter) => /[A-Za-z]/.test(letter)).length;
  return `${masked}（${count}文字）`;
}
