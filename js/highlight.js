// 用例の中の見出し語(活用形を含む)を見つける

// 規則どおりに作れない活用形
const IRREGULAR = {
  arise: 'arose arisen', be: 'am is are was were been being', bear: 'bore borne born',
  beat: 'beaten', become: 'became', begin: 'began begun', bend: 'bent', bind: 'bound',
  bite: 'bit bitten', blow: 'blew blown', break: 'broke broken', bring: 'brought',
  build: 'built', burn: 'burnt', buy: 'bought', catch: 'caught', choose: 'chose chosen',
  come: 'came', deal: 'dealt', dig: 'dug', do: 'does did done', draw: 'drew drawn',
  dream: 'dreamt', drink: 'drank drunk', drive: 'drove driven', eat: 'ate eaten',
  fall: 'fell fallen', feed: 'fed', feel: 'felt', fight: 'fought', find: 'found',
  fly: 'flew flown', forbid: 'forbade forbidden', forget: 'forgot forgotten',
  forgive: 'forgave forgiven', freeze: 'froze frozen', get: 'got gotten',
  give: 'gave given', go: 'goes went gone', grow: 'grew grown', hang: 'hung',
  have: 'has had', hear: 'heard', hide: 'hid hidden', hold: 'held', keep: 'kept',
  know: 'knew known', lay: 'laid', lead: 'led', learn: 'learnt', leave: 'left',
  lend: 'lent', lie: 'lay lain lying', light: 'lit', lose: 'lost', make: 'made',
  mean: 'meant', meet: 'met', overcome: 'overcame', pay: 'paid', prove: 'proven',
  ride: 'rode ridden',
  ring: 'rang rung', rise: 'rose risen', run: 'ran', say: 'said', see: 'saw seen',
  seek: 'sought', sell: 'sold', send: 'sent', shake: 'shook shaken', shine: 'shone',
  shoot: 'shot', show: 'shown', sing: 'sang sung', sink: 'sank sunk', sit: 'sat',
  sleep: 'slept', slide: 'slid', speak: 'spoke spoken', spend: 'spent',
  spring: 'sprang sprung', stand: 'stood', steal: 'stole stolen', stick: 'stuck',
  strike: 'struck stricken', swear: 'swore sworn', sweep: 'swept', swim: 'swam swum',
  swing: 'swung', take: 'took taken', teach: 'taught', tear: 'tore torn', tell: 'told',
  think: 'thought', throw: 'threw thrown', understand: 'understood',
  undertake: 'undertook undertaken', wake: 'woke woken', wear: 'wore worn',
  win: 'won', wind: 'wound', withdraw: 'withdrew withdrawn', write: 'wrote written',
  man: 'men', woman: 'women', child: 'children', person: 'people', foot: 'feet',
  tooth: 'teeth', mouse: 'mice', life: 'lives', leaf: 'leaves', half: 'halves',
  knife: 'knives', wife: 'wives', self: 'selves', shelf: 'shelves',
  analysis: 'analyses', basis: 'bases', crisis: 'crises', phenomenon: 'phenomena',
  criterion: 'criteria', medium: 'media', datum: 'data',
  good: 'better best', well: 'better best', bad: 'worse worst', far: 'farther further farthest furthest',
};

export function wordForms(word) {
  const base = word.toLowerCase();
  const forms = new Set([base]);
  const add = (stem, endings) => endings.forEach((ending) => forms.add(stem + ending));

  add(base, ['s', 'es', 'ed', 'ing', 'er', 'est', 'd', 'r', 'st', 'ly']);
  if (base.endsWith('e')) add(base.slice(0, -1), ['ing', 'y']);
  if (base.endsWith('ie')) add(base.slice(0, -2), ['ying']);
  if (base.endsWith('y')) add(base.slice(0, -1), ['ies', 'ied', 'ier', 'iest', 'ily']);
  if (base.endsWith('c')) add(base, ['ked', 'king']);
  // stop → stopped のような子音の重ね
  if (/[aeiou][bdglmnprt]$/.test(base)) add(base + base.at(-1), ['ed', 'ing', 'er', 'est']);
  (IRREGULAR[base]?.split(' ') ?? []).forEach((form) => forms.add(form));

  return forms;
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * 用例を { text, hit } の区切りにする。hit が true の部分を強調して表示する。
 * 熟語は最初の語だけ活用させる。見つからなければ全体をそのまま返す。
 */
export function splitExample(example, headword) {
  if (!example) return [];
  const [first, ...rest] = headword.trim().split(/\s+/);
  if (!first) return [{ text: example, hit: false }];

  // 長い形から順に試して、途中までの一致を避ける
  const forms = [...wordForms(first)].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const tail = rest.map((part) => `\\s+${escapeRegExp(part)}`).join('');
  const pattern = new RegExp(`(?<![A-Za-z])((?:${forms.join('|')})${tail})(?![A-Za-z])`, 'gi');

  return example
    .split(pattern)
    .map((text, index) => ({ text, hit: index % 2 === 1 }))
    .filter((part) => part.text !== '');
}
