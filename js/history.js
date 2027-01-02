// Son taramalar: yalnız bu cihazın tarayıcısında (localStorage) saklanır, hiçbir yere gönderilmez.
const KEY = 'md-history';
export const HISTORY_MAX = 10;

function store() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export function loadHistory() {
  try {
    const list = JSON.parse(store()?.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((x) => x && x.id && Array.isArray(x.results)) : [];
  } catch {
    return [];
  }
}

function write(list) {
  const s = store();
  if (!s) return false;
  // Liste boşaldıysa kayıt tümüyle kaldırılır (son taramanın silinmesi)
  if (!list.length) {
    try {
      s.removeItem(KEY);
      return true;
    } catch {
      return false;
    }
  }
  // Yer kalmazsa en eskiler silinir
  for (let n = list.length; n > 0; n--) {
    try {
      s.setItem(KEY, JSON.stringify(list.slice(0, n)));
      return true;
    } catch {
      /* sığmadı, bir eskisini at */
    }
  }
  return false;
}

/** Taramayı listenin başına ekler. Aynı kaynakçanın önceki kaydı yenisiyle değiştirilir. */
export function saveScan(entry) {
  const list = loadHistory().filter((x) => x.bibKey !== entry.bibKey);
  list.unshift(entry);
  return write(list.slice(0, HISTORY_MAX));
}

export function removeScan(id) {
  return write(loadHistory().filter((x) => x.id !== id));
}

export function clearHistory() {
  try {
    store()?.removeItem(KEY);
  } catch {
    /* depolama kapalı olabilir */
  }
}

/** Kaynakça metninden kısa bir özet anahtar (aynı kaynakçayı tanımak için). */
export function bibKey(text) {
  let h = 0;
  const s = String(text).replace(/\s+/g, ' ').trim();
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return `${s.length}-${(h >>> 0).toString(36)}`;
}
