// Strings for the river's extras (spirit lights, close passes, double catches, koi, bells,
// swift water, intentions) and the redesigned title. English is the key.
// `{n:one|few|many}` (ru) or `{n:one|other}` picks a plural form; `#` is the number.
// An `en` entry overrides the English key where the sim's text reads badly for n = 1.
export const riverTranslations = {
  /* ---------- sim toasts ---------- */
  'the lights follow you \u00b7 +12': { ru: 'огни следуют за тобой \u00b7 +12', bg: 'светлините те следват \u00b7 +12', es: 'las luces te siguen \u00b7 +12' },
  'a breath from the stone \u00b7 +6': { ru: 'на вдох от камня \u00b7 +6', bg: 'на дъх от камъка \u00b7 +6', es: 'a un suspiro de la piedra \u00b7 +6' },
  'two in one sweep \u00b7 +8': { ru: 'двое одним взмахом \u00b7 +8', bg: 'две с един замах \u00b7 +8', es: 'dos de un barrido \u00b7 +8' },
  '{n} in one sweep \u00b7 +{m}': { ru: '{n} одним взмахом \u00b7 +{m}', bg: '{n} с един замах \u00b7 +{m}', es: '{n} de un barrido \u00b7 +{m}' },
  'the golden koi blesses you \u00b7 +30': { ru: 'золотой карп благословляет тебя \u00b7 +30', bg: 'златният шаран те благославя \u00b7 +30', es: 'la carpa dorada te bendice \u00b7 +30' },
  'the bridge bell sings \u00b7 +15': { ru: 'колокол под мостом поёт \u00b7 +15', bg: 'камбаната под моста пее \u00b7 +15', es: 'la campana del puente canta \u00b7 +15' },
  'swift water': { ru: 'быстрая вода', bg: 'бърза вода', es: 'aguas rápidas' },
  'the river settles \u00b7 +10': { ru: 'река успокаивается \u00b7 +10', bg: 'реката се успокоява \u00b7 +10', es: 'el río se calma \u00b7 +10' },
  'an intention fulfilled \u00b7 +25': { ru: 'намерение исполнено \u00b7 +25', bg: 'намерението е изпълнено \u00b7 +25', es: 'una intención cumplida \u00b7 +25' },

  /* ---------- intentions (src/sim/extras.js INTENTIONS) ---------- */
  'gather {n} spirit lights': {
    ru: 'собрать {n} {n:огонёк|огонька|огоньков} духа',
    bg: 'събери {n} {n:духовна светлина|духовни светлини}',
    es: 'reunir {n} {n:luz del espíritu|luces del espíritu}',
  },
  'follow {n} trails of light to the end': {
    ru: 'пройти до конца {n} {n:световую тропу|световые тропы|световых троп}',
    bg: 'следвай {n} {n:светла пътека|светли пътеки} до края',
    es: 'seguir {n} {n:sendero|senderos} de luz hasta el final',
  },
  'slip past {n} stones within a breath': {
    ru: 'проскользнуть мимо {n} {n:камня|камней|камней} на расстоянии вдоха',
    bg: 'мини на дъх от {n} {n:камък|камъка}',
    es: 'pasar a un suspiro de {n} {n:piedra|piedras}',
  },
  'net {n} butterflies': {
    ru: 'поймать {n} {n:бабочку|бабочки|бабочек}',
    bg: 'улови {n} {n:пеперуда|пеперуди}',
    es: 'atrapar {n} {n:mariposa|mariposas}',
  },
  'net {n} golden butterflies': {
    ru: 'поймать {n} {n:золотую бабочку|золотые бабочки|золотых бабочек}',
    bg: 'улови {n} {n:златна пеперуда|златни пеперуди}',
    es: 'atrapar {n} {n:mariposa dorada|mariposas doradas}',
  },
  'reach a chain of \u00d7{n}': { ru: 'достичь серии \u00d7{n}', bg: 'достигни серия \u00d7{n}', es: 'alcanzar una racha de \u00d7{n}' },
  'gather {n} lotuses': {
    ru: 'собрать {n} {n:лотос|лотоса|лотосов}',
    bg: 'събери {n} {n:лотос|лотоса}',
    es: 'reunir {n} {n:loto|lotos}',
  },
  'catch two in one sweep, {n} times': {
    en: 'catch two in one sweep {n:once|# times}',
    ru: 'поймать двоих одним взмахом {n:один раз|# раза|# раз}',
    bg: 'улови две с един замах {n:веднъж|# пъти}',
    es: 'atrapar dos de un barrido {n:una vez|# veces}',
  },
  'ring {n} bridge bells': {
    en: 'ring {n:a bridge bell|# bridge bells}',
    ru: 'ударить в {n:колокол под мостом|# колокола под мостами|# колоколов под мостами}',
    bg: 'удари {n:камбана под мост|# камбани под мостове}',
    es: 'tocar {n:una campana de puente|# campanas de puente}',
  },
  'net {n} leaping koi': {
    en: 'net {n:a leaping koi|# leaping koi}',
    ru: 'поймать {n:прыгающего карпа|# прыгающих карпа|# прыгающих карпов}',
    bg: 'улови {n:скачащ шаран|# скачащи шарана}',
    es: 'atrapar {n:una carpa al saltar|# carpas al saltar}',
  },
  'ride {n} stretches of swift water': {
    en: 'ride {n:a stretch|# stretches} of swift water',
    ru: 'пройти {n:один участок|# участка|# участков} быстрой воды',
    bg: 'премини {n:един участък|# участъка} бърза вода',
    es: 'recorrer {n:un tramo|# tramos} de aguas rápidas',
  },

  /* ---------- HUD ---------- */
  'intentions': { ru: 'намерения', bg: 'намерения', es: 'intenciones' },
  'new intentions': { ru: 'новые намерения', bg: 'нови намерения', es: 'nuevas intenciones' },
  'intentions \u00b7 set {n}': { ru: 'намерения \u00b7 круг {n}', bg: 'намерения \u00b7 кръг {n}', es: 'intenciones \u00b7 ronda {n}' },
  'all three intentions fulfilled': { ru: 'все три намерения исполнены', bg: 'и трите намерения са изпълнени', es: 'las tres intenciones cumplidas' },
  'the lotus is full': { ru: 'лотос полон', bg: 'лотосът е пълен', es: 'el loto está lleno' },
  'net the koi': { ru: 'лови карпа', bg: 'улови шарана', es: 'atrapa la carpa' },
  'ring the bell': { ru: 'ударь в колокол', bg: 'удари камбаната', es: 'toca la campana' },

  /* ---------- the river's gifts (how to play) ---------- */
  "the river's gifts": { ru: 'дары реки', bg: 'даровете на реката', es: 'los dones del río' },
  'spirit lights': { ru: 'огни духа', bg: 'духовни светлини', es: 'luces del espíritu' },
  'close passes': { ru: 'близкие проходы', bg: 'близки разминавания', es: 'pasos rozando' },
  'double catches': { ru: 'двойной улов', bg: 'двоен улов', es: 'capturas dobles' },
  'golden koi': { ru: 'золотой карп', bg: 'златен шаран', es: 'carpa dorada' },
  'bridge bells': { ru: 'колокола мостов', bg: 'камбаните на мостовете', es: 'campanas de los puentes' },
  'sail through the lights on the water. a whole trail gives +12.': {
    ru: 'проплывай сквозь огни на воде. целая тропа даёт +12.',
    bg: 'плавай през светлините по водата. цяла пътека дава +12.',
    es: 'navega entre las luces del agua. un sendero completo da +12.',
  },
  'pass a stone within a breath of the hull for +6.': {
    ru: 'пройди мимо камня на расстоянии вдоха от борта и получи +6.',
    bg: 'мини на дъх от камък с борда и получи +6.',
    es: 'pasa junto a una piedra a un suspiro del casco y gana +6.',
  },
  'net two or more in one sweep. each extra one gives +8.': {
    ru: 'поймай двоих или больше одним взмахом. каждый следующий даёт +8.',
    bg: 'улови две или повече с един замах. всяка следваща дава +8.',
    es: 'atrapa dos o más de un barrido. cada una de más da +8.',
  },
  'a swirl ahead means a koi is about to leap. swing as it flies for +30.': {
    ru: 'если впереди закружилась вода, сейчас выпрыгнет карп. взмахни сачком, пока он летит, и получи +30.',
    bg: 'ако водата пред теб се завърти, ще изскочи шаран. замахни, докато е във въздуха, и получи +30.',
    es: 'si el agua gira delante, una carpa va a saltar. balancea la red mientras vuela y gana +30.',
  },
  'swing the net under a bridge to ring its bell for +15.': {
    ru: 'взмахни сачком под мостом, чтобы ударить в колокол, и получи +15.',
    bg: 'замахни с мрежата под моста, за да удариш камбаната, и получи +15.',
    es: 'balancea la red bajo un puente para tocar su campana y gana +15.',
  },
  'the current runs fast here. ride it to the end for +10.': {
    ru: 'здесь течение быстрее. пройди участок до конца и получи +10.',
    bg: 'тук течението е по-бързо. стигни до края му и получи +10.',
    es: 'aquí la corriente corre más. recórrela hasta el final y gana +10.',
  },
  'the endless river gives you three intentions. fulfil all three to fill the lotus.': {
    ru: 'бесконечная река даёт тебе три намерения. исполни все три, и лотос наполнится.',
    bg: 'безкрайната река ти дава три намерения. изпълни и трите и лотосът ще се напълни.',
    es: 'el río sin fin te da tres intenciones. cumple las tres para llenar el loto.',
  },

  /* ---------- run statistics ---------- */
  'lights gathered': { ru: 'собрано огней', bg: 'събрани светлини', es: 'luces reunidas' },
  'trails completed': { ru: 'пройдено троп', bg: 'завършени пътеки', es: 'senderos completos' },
  'koi in the net': { ru: 'карпы в сачке', bg: 'шарани в мрежата', es: 'carpas en la red' },
  'bells rung': { ru: 'удары в колокол', bg: 'ударени камбани', es: 'campanas tocadas' },
  'swift water ridden': { ru: 'пройдено быстрой воды', bg: 'преминати бързеи', es: 'tramos rápidos' },
  'intentions fulfilled': { ru: 'исполнено намерений', bg: 'изпълнени намерения', es: 'intenciones cumplidas' },
  'best': { ru: 'рекорд', bg: 'рекорд', es: 'récord' },
  'best in one run \u00b7 {n}': { ru: 'рекорд за заплыв \u00b7 {n}', bg: 'рекорд за едно спускане \u00b7 {n}', es: 'récord en una bajada \u00b7 {n}' },

  /* ---------- title ---------- */
  'drift as far as the river goes': { ru: 'плыви, пока течёт река', bg: 'носи се докъдето стига реката', es: 'déjate llevar hasta donde llegue el río' },
  '{journey} is next': { ru: 'впереди {journey}', bg: 'предстои {journey}', es: '{journey} te espera' },
  'short rivers that end at a landing': { ru: 'короткие реки с пристанью в конце', bg: 'кратки реки с пристан накрая', es: 'ríos cortos que terminan en un embarcadero' },

  /* ---------- controls ---------- */
  'vibration on phones and gamepads': { ru: 'вибрация на телефонах и геймпадах', bg: 'вибрация на телефони и геймпади', es: 'vibración en móviles y mandos' },
  'd-pad': { ru: 'крестовина', bg: 'кръстачка', es: 'cruceta' },
  'menus \u00b7 move, choose, back': { ru: 'меню \u00b7 перейти, выбрать, назад', bg: 'менюта \u00b7 премести, избери, назад', es: 'menús \u00b7 mover, elegir, volver' },
};
