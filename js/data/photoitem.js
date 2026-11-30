// Bilder: wie sie im Speicher liegen und wie sie über den Abgleich gehen.
//
// Im Speicher steht { mt, b }: Typ („image/jpeg“) und die Bytes. Ein Blob überlebt die
// Verschlüsselung nicht, weil er sich nicht als JSON schreiben lässt.
// Für den Abgleich werden die Bytes als Zeichenkette verpackt (Base64).
const b64 = (u) => {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Blob, Bytes oder ein fertiger Datensatz werden zu { mt, b }. */
export async function toPhotoRecord(x) {
  if (!x) return null;
  if (x.b instanceof Uint8Array && typeof x.mt === 'string') return x;
  if (x instanceof Uint8Array) return { mt: 'image/jpeg', b: x };
  if (typeof x.arrayBuffer === 'function') return { mt: x.type || 'image/jpeg', b: new Uint8Array(await x.arrayBuffer()) };
  return null;
}

/** Zurück zum Blob für die Anzeige. Alte, unlesbare Einträge geben null. */
export function photoBlob(v) {
  if (!v) return null;
  if (typeof Blob !== 'undefined' && v instanceof Blob) return v;
  if (v.b instanceof Uint8Array) return new Blob([v.b], { type: v.mt || 'image/jpeg' });
  return null;
}

export const photoToItem = (rec) => ({ mt: rec.mt || 'image/jpeg', b: b64(rec.b) });

export function photoFromItem(v) {
  if (!v || typeof v.b !== 'string') return null;
  try {
    return { mt: v.mt || 'image/jpeg', b: unb64(v.b) };
  } catch {
    return null;
  }
}
