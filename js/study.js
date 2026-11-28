// 学習画面(フラッシュカード・4択テスト・タイピング)

import { $, element, showScreen } from './dom.js';
import { splitIdioms } from './csv.js';
import { splitExample } from './highlight.js';
import { advanceSession } from './srs.js';
import { buildChoices, judgeTyping, hintText, mainMeaning } from './quiz.js';
import { canSpeak, speak, stopSpeaking } from './speech.js';

// 出題直後の連打で、そのまま回答してしまうのを防ぐ時間(ミリ秒)
const TAP_GUARD_MS = 350;
// 正解したとき、次の問題へ自動で進むまでの時間(ミリ秒)
const AUTO_NEXT_MS = 1100;

/**
 * record(word, rating, session): 評価を保存する
 * finish(session):               最後まで終わったとき
 * fail(error):                   保存に失敗したとき
 */
export function createStudy({ record, finish, fail }) {
  // 学習中の状態。やめたら null にする
  let run = null;
  // 出題中の1問の状態
  let turn = null;
  let timer = null;

  const guarded = (since) => performance.now() - since < TAP_GUARD_MS;

  function start({ session, format, direction, pool, autoSpeak }) {
    run = { session, format, direction, pool, autoSpeak };
    $('screen-study').classList.toggle('typing', format === 'typing');
    $('card').hidden = format !== 'card';
    $('quiz').hidden = format === 'card';
    $('card-actions').hidden = format !== 'card';
    $('choice-actions').hidden = format !== 'choice';
    $('typing-form').hidden = format !== 'typing';
    showScreen('study');
    render();
  }

  function stop() {
    clearTimeout(timer);
    stopSpeaking();
    $('typing-input').blur();
    run = null;
    turn = null;
  }

  function render() {
    clearTimeout(timer);
    const { session, format } = run;
    const word = session.queue[0];
    turn = { word, shownAt: performance.now(), answeredAt: 0, rating: null, saved: false, hinted: false };

    $('study-count').textContent = `残り ${session.queue.length}語`;
    $('study-progress').max = session.total;
    $('study-progress').value = session.total - session.queue.length;
    $('speak-button').hidden = true;

    if (format === 'card') renderCard(word);
    else renderQuestion(word);
  }

  /** 英単語が画面に出たときに、発音ボタンを出す(設定により自動で再生) */
  function revealPronunciation(autoPlay = true) {
    if (!canSpeak) return;
    $('speak-button').hidden = false;
    if (autoPlay && run.autoSpeak) speak(turn.word.word);
  }

  /** 用例(英文)と、その下の和訳。空欄の方は何も出さない */
  function fillExample(node, translationNode, word) {
    node.replaceChildren(...splitExample(word.example, word.word).map((part) =>
      part.hit ? element('mark', '', part.text) : document.createTextNode(part.text)));
    translationNode.textContent = word.exampleJa ?? '';
    translationNode.hidden = !word.exampleJa;
  }

  /** 関連熟語を1件ずつ並べる。なければ何も出さない */
  function fillIdioms(node, word) {
    const idioms = splitIdioms(word.idioms);
    node.replaceChildren(...idioms.map((idiom) => element('span', '', idiom)));
    node.hidden = idioms.length === 0;
  }

  function setHeadword(node, text) {
    node.textContent = text;
    node.classList.toggle('long', text.length > 11);
  }

  /** 評価を保存し、終わったら次へ進めるようにする */
  async function commit(rating) {
    const current = turn;
    current.rating = rating;
    current.answeredAt = performance.now();
    try {
      await record(current.word, rating, run.session);
    } catch (error) {
      fail(error);
      return false;
    }
    current.saved = true;
    // 保存中に「やめる」を押した場合は何もしない
    return turn === current;
  }

  function next() {
    if (!turn?.saved) return;
    const { session } = run;
    advanceSession(session, turn.rating);
    if (session.queue.length > 0) {
      render();
    } else {
      stop();
      finish(session);
    }
  }

  // ---------- フラッシュカード ----------

  function renderCard(word) {
    setHeadword($('card-front'), word.word);
    $('back-word').textContent = word.word;
    $('back-pos').textContent = word.pos;
    $('back-pos').hidden = !word.pos;

    const [main, ...others] = word.meaning.split(/[；;]/).map((part) => part.trim()).filter(Boolean);
    $('back-main').textContent = main ?? word.meaning;
    $('back-others').textContent = others.join('；');
    fillIdioms($('back-idioms'), word);
    fillExample($('back-example'), $('back-example-ja'), word);

    $('card-front').hidden = false;
    $('card-back').hidden = true;
    $('card-hint').hidden = false;
    $('flip-actions').hidden = false;
    $('rate-actions').hidden = true;
    $('card').scrollTop = 0;
    revealPronunciation();
  }

  function flip() {
    if (run?.format !== 'card' || turn.flippedAt) return;
    turn.flippedAt = performance.now();
    $('card-front').hidden = true;
    $('card-back').hidden = false;
    $('card-hint').hidden = true;
    $('flip-actions').hidden = true;
    $('rate-actions').hidden = false;
  }

  async function rate(rating) {
    if (!turn?.flippedAt || turn.rating || guarded(turn.flippedAt)) return;
    if (await commit(rating)) next();
  }

  // ---------- 4択テストとタイピングの共通部分 ----------

  function renderQuestion(word) {
    const typing = run.format === 'typing';
    const askEnglish = !typing && run.direction === 'enja';

    $('question-word').hidden = !askEnglish;
    $('question-meaning').hidden = askEnglish;
    if (askEnglish) setHeadword($('question-word'), word.word);
    else $('question-meaning').textContent = word.meaning;
    $('question-pos').textContent = word.pos;
    $('question-pos').hidden = !word.pos;
    $('answer').hidden = true;
    $('quiz').scrollTop = 0;

    if (typing) renderTyping();
    else renderChoices(word, askEnglish);
    if (askEnglish) revealPronunciation();
  }

  function showAnswer(correct) {
    const { word } = turn;
    const askedEnglish = !$('question-word').hidden;
    const verdict = $('answer-verdict');
    verdict.textContent = correct ? '○ 正解' : '× 不正解';
    verdict.className = `verdict ${correct ? 'good' : 'bad'}`;
    $('answer-word').textContent = word.word;
    $('answer-word').hidden = askedEnglish;
    $('answer-meaning').textContent = word.meaning;
    $('answer-meaning').hidden = !askedEnglish;
    // 関連熟語は英単語を含むので、答えたあとにだけ出す
    fillIdioms($('answer-idioms'), word);
    fillExample($('answer-example'), $('answer-example-ja'), word);
    $('answer').hidden = false;
    // 英単語を見て答える問題では、出題時に再生済み
    if (!askedEnglish) revealPronunciation();
    $('answer').scrollIntoView({ block: 'nearest' });
  }

  /** 回答を反映する。正解なら自動で次へ、不正解なら「次へ」を待つ */
  async function answer(rating) {
    const correct = rating !== 'bad';
    showAnswer(correct);
    const saving = commit(rating);
    if (run.format === 'typing') showTypingResult(correct);
    else $('next-button').classList.toggle('invisible', correct);
    if (await saving && correct) timer = setTimeout(next, AUTO_NEXT_MS);
  }

  /** 不正解のあとの「次へ」 */
  function proceed() {
    if (turn?.rating !== 'bad' || guarded(turn.answeredAt)) return;
    next();
  }

  // ---------- 4択テスト ----------

  function renderChoices(word, askEnglish) {
    const buttons = buildChoices(word, run.pool).map((choice) => {
      const button = element('button', 'choice', askEnglish ? mainMeaning(choice) : choice.word);
      button.type = 'button';
      button.dataset.key = choice.key;
      button.addEventListener('click', () => choose(button));
      return button;
    });
    $('choices').replaceChildren(...buttons);
    $('next-button').classList.add('invisible');
  }

  function choose(button) {
    if (turn.rating || guarded(turn.shownAt)) return;
    const correct = button.dataset.key === turn.word.key;
    for (const other of $('choices').children) {
      other.setAttribute('aria-disabled', 'true');
      if (other.dataset.key === turn.word.key) other.classList.add('correct');
    }
    if (!correct) button.classList.add('wrong');
    answer(correct ? 'good' : 'bad');
  }

  // ---------- タイピング ----------

  function renderTyping() {
    const input = $('typing-input');
    input.value = '';
    $('typing-message').textContent = '';
    $('typing-submit').textContent = '答える';
    $('typing-submit').classList.remove('invisible');
    $('hint-button').classList.remove('invisible');
    $('giveup-button').classList.remove('invisible');
    // 入力欄にフォーカスを残して、iPhone のキーボードを出したままにする
    input.focus({ preventScroll: true });
  }

  function showTypingResult(correct) {
    $('typing-message').textContent = '';
    $('hint-button').classList.add('invisible');
    $('giveup-button').classList.add('invisible');
    $('typing-submit').textContent = '次へ';
    $('typing-submit').classList.toggle('invisible', correct);
  }

  function submitTyping(event) {
    event.preventDefault();
    if (!turn) return;
    if (turn.rating) {
      proceed();
      return;
    }
    if (guarded(turn.shownAt)) return;

    const input = $('typing-input');
    const result = judgeTyping(input.value, turn.word, run.pool);
    if (result === 'empty') return;
    if (result === 'synonym') {
      const hint = turn.hinted ? ` ヒント: ${hintText(turn.word.word)}` : '';
      $('typing-message').textContent =
        `「${input.value.trim()}」も意味は合っていますが、別の単語です。もう一度入力してください。${hint}`;
      input.value = '';
      return;
    }
    if (result === 'wrong') answer('bad');
    else answer(turn.hinted ? 'unsure' : 'good');
  }

  function showHint() {
    if (!turn || turn.rating) return;
    turn.hinted = true;
    $('typing-message').textContent = `ヒント: ${hintText(turn.word.word)}`;
    $('typing-input').focus({ preventScroll: true });
  }

  function giveUp() {
    if (!turn || turn.rating || guarded(turn.shownAt)) return;
    answer('bad');
  }

  // ---------- 操作の登録 ----------

  $('card').addEventListener('click', flip);
  $('card').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      flip();
    }
  });
  $('flip-button').addEventListener('click', flip);
  document.querySelectorAll('[data-rating]').forEach((button) => {
    button.addEventListener('click', () => rate(button.dataset.rating));
  });
  $('next-button').addEventListener('click', proceed);

  $('typing-form').addEventListener('submit', submitTyping);
  $('hint-button').addEventListener('click', showHint);
  $('giveup-button').addEventListener('click', giveUp);
  // ボタンを押しても入力欄のフォーカスが外れないようにする
  for (const button of [$('hint-button'), $('giveup-button'), $('typing-submit'), $('speak-button')]) {
    button.addEventListener('mousedown', (event) => {
      if (run?.format === 'typing') event.preventDefault();
    });
  }
  $('speak-button').addEventListener('click', () => {
    if (turn) speak(turn.word.word);
  });

  return { start, stop };
}
