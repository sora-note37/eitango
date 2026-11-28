// 端末内蔵の英語音声で読み上げる(オフラインで動く)

export const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

// iPhone には効果音のような英語音声もあるので、聞き取りやすい声を名前で優先する
const PREFERRED = ['Samantha', 'Alex', 'Microsoft Zira', 'Microsoft David', 'Microsoft Mark'];

function englishVoice() {
  const voices = speechSynthesis.getVoices()
    .filter((voice) => voice.lang.replace('_', '-').startsWith('en'));
  for (const name of PREFERRED) {
    const found = voices.find((voice) => voice.name.startsWith(name));
    if (found) return found;
  }
  const american = voices.filter((voice) => voice.lang.replace('_', '-') === 'en-US');
  return american.find((voice) => voice.localService && voice.default)
    ?? american.find((voice) => voice.localService)
    ?? voices.find((voice) => voice.localService)
    // 端末内に英語の声がない場合(PCなど)は、ネット経由の英語の声を使う
    ?? voices[0]
    ?? null;
}

// 声の一覧は後から読み込まれるので、先に要求しておく
if (canSpeak) speechSynthesis.getVoices();

export function speak(text) {
  if (!canSpeak) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.replace(/[～〜…]/g, ' '));
  utterance.lang = 'en-US';
  const voice = englishVoice();
  if (voice) utterance.voice = voice;
  utterance.rate = 0.9;
  speechSynthesis.speak(utterance);
}

export function stopSpeaking() {
  if (canSpeak) speechSynthesis.cancel();
}
