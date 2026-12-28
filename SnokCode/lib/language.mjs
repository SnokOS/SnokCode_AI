// Automatic language detection and response-language instructions for the agent.
// The dashboard has a matching browser-side detector in dashboard/app.js.

export const LANGUAGE_NAMES = {
  ar: 'Arabic', he: 'Hebrew', fa: 'Persian', ur: 'Urdu', syr: 'Syriac',
  en: 'English', fr: 'French', de: 'German', es: 'Spanish', pt: 'Portuguese',
  it: 'Italian', nl: 'Dutch', tr: 'Turkish', id: 'Indonesian', vi: 'Vietnamese',
  pl: 'Polish', sv: 'Swedish', ru: 'Russian', uk: 'Ukrainian', el: 'Greek',
  hy: 'Armenian', hi: 'Hindi', bn: 'Bengali', th: 'Thai', zh: 'Chinese',
  ja: 'Japanese', ko: 'Korean'
};

const LATIN_WORDS = {
  fr: new Set(['les','des','une','est','pour','avec','dans','sur','pas','que','qui','je','vous','nous','cette','sont','être','avoir','aux','bonjour','merci']),
  de: new Set(['der','die','das','und','ist','nicht','ein','eine','ich','du','wir','sie','mit','für','auf','von','zu','den','dem','des','sich','auch','aber','wie','oder','hallo','danke']),
  es: new Set(['el','los','las','una','es','por','para','con','que','no','del','se','al','lo','como','más','pero','sus','le','ya','este','esta','sí','son','está','hola','gracias']),
  pt: new Set(['os','as','um','uma','é','não','para','com','que','do','da','dos','das','em','no','na','por','mais','como','mas','seu','sua','são','está','olá','obrigado']),
  it: new Set(['il','lo','gli','le','una','è','non','per','con','che','del','della','dei','delle','sono','questo','questa','come','più','anche','ma','ciao','grazie']),
  nl: new Set(['het','een','van','dat','niet','op','zijn','voor','met','als','aan','er','ook','maar','ik','jij','hallo','bedankt']),
  tr: new Set(['ve','bir','bu','için','ile','değil','nasıl','ben','sen','biz','siz','onlar','var','yok','merhaba','teşekkür']),
  id: new Set(['dan','yang','dari','untuk','dengan','ini','itu','tidak','ada','saya','kamu','kita','mereka','akan','bisa','apa','halo','terima']),
  vi: new Set(['và','của','là','có','không','được','cho','một','những','các','người','trong','để','với','này','đó','xin','chào','cảm']),
  pl: new Set(['nie','się','jest','że','jak','ale','przez','dla','dziękuję']),
  sv: new Set(['och','att','det','som','på','är','av','för','med','till','den','inte','om','ett','han','hon','vi','tack']),
  en: new Set(['the','and','is','are','you','to','of','in','for','with','on','that','this','it','as','be','or','an','not','have','has','was','were','will','can','do','does','from','at','by','about','into','if','then','than','so','we','they','he','she','my','your','our','their','hello','thanks'])
};

const LATIN_GREETINGS = {
  fr: new Set(['bonjour','merci']),
  de: new Set(['hallo','danke']),
  es: new Set(['hola','gracias']),
  pt: new Set(['olá','obrigado','obrigada']),
  it: new Set(['ciao','grazie']),
  nl: new Set(['bedankt']),
  tr: new Set(['merhaba','teşekkür']),
  id: new Set(['halo','terima']),
  vi: new Set(['xin','chào','cảm']),
  pl: new Set(['dziękuję']),
  sv: new Set(['tack'])
};

const RTL_LETTER_RANGES = [[0x0590, 0x08FF], [0xFB1D, 0xFDFF], [0xFE70, 0xFEFF]];
const LATIN_LETTER_RANGES = [[0x0041, 0x005A], [0x0061, 0x007A], [0x00C0, 0x00D6], [0x00D8, 0x00F6], [0x00F8, 0x02AF], [0x1E00, 0x1EFF]];

const inRanges = (code, ranges) => ranges.some(([start, end]) => code >= start && code <= end);

export function stripCodeForLanguage(text) {
  return String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\]\([^)]*\)/g, '] ')
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/(?:[A-Za-z]:)?(?:[\w.-]+[\\/])+[\w.-]+/g, ' ')
    .replace(/\b[\w-]+\.[A-Za-z]{1,5}\b/g, ' ');
}

function detectLatinLanguage(text) {
  const s = String(text ?? '').toLowerCase();
  if (/[đơưăạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/.test(s)) return 'vi';
  if (/[ñ¿¡]/.test(s)) return 'es';
  if (/[ãõ]/.test(s)) return 'pt';
  if (/[ß]/.test(s)) return 'de';
  if (/[ğış]/.test(s)) return 'tr';
  if (/[œ]/.test(s)) return 'fr';
  if (/[łśźżńćęą]/.test(s)) return 'pl';
  const words = s.match(/[a-zà-ÿ\u0100-\u017f]+/g) || [];
  const scores = {};
  for (const [lang, set] of Object.entries(LATIN_WORDS)) {
    let score = 0;
    for (const word of words) if (set.has(word)) score++;
    scores[lang] = score;
  }
  let best = '', bestScore = 0;
  for (const [lang, score] of Object.entries(scores)) {
    if (lang === 'en') continue;
    if (score > bestScore) { best = lang; bestScore = score; }
  }
  if (bestScore >= 2 && bestScore > (scores.en || 0)) return best;
  if (!scores.en) {
    for (const [lang, set] of Object.entries(LATIN_GREETINGS)) {
      if (words.some(word => set.has(word))) return lang;
    }
  }
  return 'en';
}

function scriptCounts(text) {
  let hebrew = 0, arabic = 0, syriac = 0, greek = 0, cyrillic = 0, armenian = 0;
  let devanagari = 0, bengali = 0, thai = 0, kana = 0, hangul = 0, cjk = 0, latin = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (code >= 0x0590 && code <= 0x05FF) hebrew++;
    else if ((code >= 0x0600 && code <= 0x06FF) || (code >= 0x0750 && code <= 0x077F) || (code >= 0x08A0 && code <= 0x08FF) || (code >= 0xFB50 && code <= 0xFDFF) || (code >= 0xFE70 && code <= 0xFEFF)) arabic++;
    else if (code >= 0x0700 && code <= 0x074F) syriac++;
    else if (code >= 0x0370 && code <= 0x03FF) greek++;
    else if (code >= 0x0400 && code <= 0x052F) cyrillic++;
    else if (code >= 0x0530 && code <= 0x058F) armenian++;
    else if (code >= 0x0900 && code <= 0x097F) devanagari++;
    else if (code >= 0x0980 && code <= 0x09FF) bengali++;
    else if (code >= 0x0E00 && code <= 0x0E7F) thai++;
    else if (code >= 0x3040 && code <= 0x30FF) kana++;
    else if ((code >= 0xAC00 && code <= 0xD7AF) || (code >= 0x1100 && code <= 0x11FF)) hangul++;
    else if ((code >= 0x4E00 && code <= 0x9FFF) || (code >= 0x3400 && code <= 0x4DBF)) cjk++;
    else if (inRanges(code, LATIN_LETTER_RANGES)) latin++;
  }
  return { hebrew, arabic, syriac, greek, cyrillic, armenian, devanagari, bengali, thai, kana, hangul, cjk, latin };
}

export function detectLanguage(text) {
  const raw = stripCodeForLanguage(text);
  const counts = scriptCounts(raw);
  const rtlTotal = counts.hebrew + counts.arabic + counts.syriac;
  const ltrTotal = counts.latin + counts.greek + counts.cyrillic + counts.armenian + counts.devanagari + counts.bengali + counts.thai + counts.kana + counts.hangul + counts.cjk;
  if (!rtlTotal && !ltrTotal) return { code: 'en', name: LANGUAGE_NAMES.en, dir: 'ltr', detected: false };
  let dir;
  if (rtlTotal && !ltrTotal) dir = 'rtl';
  else if (ltrTotal && !rtlTotal) dir = 'ltr';
  else dir = rtlTotal >= ltrTotal * 0.5 ? 'rtl' : 'ltr';
  let code = 'en';
  if (dir === 'rtl') {
    if (counts.arabic) {
      if (/[\u0679\u0688\u0691\u06BA\u06C1\u06D2\u06D3\u06BE]/.test(raw)) code = 'ur';
      else if (/[\u067E\u0686\u0698\u06AF\u06A9\u06CC]/.test(raw)) code = 'fa';
      else code = 'ar';
    } else if (counts.hebrew) code = 'he';
    else if (counts.syriac) code = 'syr';
    else code = 'ar';
  } else {
    if (counts.kana) code = 'ja';
    else if (counts.hangul) code = 'ko';
    else if (counts.cjk) code = 'zh';
    else if (counts.cyrillic) code = /[іїєґ]/i.test(raw) ? 'uk' : 'ru';
    else if (counts.greek) code = 'el';
    else if (counts.armenian) code = 'hy';
    else if (counts.devanagari) code = 'hi';
    else if (counts.bengali) code = 'bn';
    else if (counts.thai) code = 'th';
    else if (counts.latin) code = detectLatinLanguage(raw);
  }
  return { code, name: LANGUAGE_NAMES[code] || code, dir, detected: true };
}

function cleanPromptForLanguage(text) {
  return String(text ?? '').replace(/^\s*\/[A-Za-z0-9][A-Za-z0-9._-]*\s*$/, '');
}

export function responseLanguageInstruction(prompt = '', session = null) {
  let info = detectLanguage(cleanPromptForLanguage(prompt));
  if (!info.detected && session && Array.isArray(session.messages)) {
    for (let i = session.messages.length - 1; i >= 0; i--) {
      const message = session.messages[i];
      if (message?.role !== 'user') continue;
      const candidate = detectLanguage(cleanPromptForLanguage(typeof message.content === 'string' ? message.content : ''));
      if (candidate.detected) { info = candidate; break; }
    }
  }
  const keep = 'Keep code, commands, file paths, identifiers, and technical terms unchanged.';
  const switchRule = 'If the user switches language, switch automatically to match their new language.';
  if (info.detected) {
    return `## Response language\nAlways reply in the same language as the user's latest message. The user's latest message is written in ${info.name} (${info.code}). Reply in ${info.name} for this entire turn, including explanations and summaries. Do not answer in a different language. ${keep} ${switchRule}`;
  }
  return `## Response language\nAlways reply in the same language as the user's latest message. Match the user's language automatically for every reply and do not answer in a different language. ${switchRule} ${keep}`;
}
