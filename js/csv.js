// 単語CSVの読み取り

export const KINDS = ['単語', '熟語'];
// 必ず必要な列。「関連熟語」「用例和訳」の列は、ない古いCSVも読み込めるように含めない
const COLUMNS = ['番号', '英単語', '品詞', '意味', '用例', '種別'];

/** 関連熟語(「 ／ 」区切り)を1件ずつに分ける。空欄や項目がない単語は空の一覧 */
export function splitIdioms(text) {
  return (text ?? '').split(/\s+／\s+/).map((part) => part.trim()).filter(Boolean);
}

/** バイト列を UTF-8 の文字列にする(BOMは取り除かれる) */
export function decodeCsv(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new Error('文字コードが UTF-8 ではありません。UTF-8 で保存し直してください。');
  }
}

/** CSVを行と列に分ける(引用符で囲まれたカンマ・改行に対応) */
export function parseRows(text) {
  const source = text.replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[i + 1] === '"') { field += '"'; i += 1; }
      else quoted = false;
    } else if (char === '"' && field === '') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (quoted) throw new Error('引用符(")が閉じられていない行があります。');
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * 単語CSVを読み取る。
 * 戻り値 { words, errors }。errors は読み飛ばした行の説明。
 */
export function parseWordCsv(text) {
  const rows = parseRows(text);
  const header = (rows[0] ?? []).map((name) => name.trim());
  const missing = COLUMNS.filter((name) => !header.includes(name));
  if (missing.length > 0) {
    throw new Error(`1行目の見出しに「${missing.join('」「')}」がありません。`);
  }

  const words = new Map();
  const errors = [];

  rows.slice(1).forEach((cells, index) => {
    if (cells.every((cell) => cell.trim() === '')) return;
    const line = index + 2;
    const get = (name) => (cells[header.indexOf(name)] ?? '').trim();

    const numberText = get('番号').normalize('NFKC');
    const no = Number(numberText);
    const english = get('英単語');
    const meaning = get('意味');
    const kind = get('種別');

    if (cells.length !== header.length) {
      errors.push(`${line}行目: 列の数が違います`);
    } else if (!/^\d+$/.test(numberText) || no < 1) {
      errors.push(`${line}行目: 番号が正しくありません`);
    } else if (!english) {
      errors.push(`${line}行目: 英単語が空です`);
    } else if (!meaning) {
      errors.push(`${line}行目: 意味が空です`);
    } else if (!KINDS.includes(kind)) {
      errors.push(`${line}行目: 種別は「単語」か「熟語」にしてください`);
    } else {
      const key = `${kind}:${no}`;
      if (words.has(key)) errors.push(`${line}行目: ${kind}の${no}番が重複しています(後の行を使います)`);
      words.set(key, {
        key, kind, no,
        word: english,
        pos: get('品詞'),
        meaning,
        example: get('用例'),
        exampleJa: get('用例和訳'),
        // カードの補足として表示するだけで、出題には使わない
        idioms: get('関連熟語'),
      });
    }
  });

  return { words: [...words.values()], errors };
}
