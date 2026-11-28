/* QRIS TLV operations, isolated from browser UI for deterministic testing. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Qris = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const EXAMPLE = '00020101021126690021ID.CO.BANKMANDIRI.WWW01189360000801730506600211717305066050303UMI51440014ID.CO.QRIS.WWW0215ID10253735031070303UMI5204729853033605802ID5909A M David6015Banyuwangi (Kab61056847162070703A016304B4E4';
  function crc16(text) {
    let crc = 0xffff;
    for (const byte of new TextEncoder().encode(text)) {
      crc ^= byte << 8;
      for (let i = 0; i < 8; i++) crc = ((crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }
  function parse(text) {
    if (typeof text !== 'string' || !text || text.length > 4096 || /[^\x20-\x7e]/.test(text))
      throw new Error('Kode QRIS harus berupa teks ASCII yang utuh (maksimal 4.096 karakter).');
    const fields = [], seen = new Set();
    for (let pos = 0; pos < text.length;) {
      const head = text.slice(pos, pos + 4);
      if (!/^\d{4}$/.test(head)) throw new Error('Struktur kode QRIS rusak pada posisi ' + pos + '.');
      const id = head.slice(0, 2), len = Number(head.slice(2));
      if (!len || pos + 4 + len > text.length) throw new Error('Panjang tag ' + id + ' tidak sesuai.');
      if (seen.has(id)) throw new Error('Tag ' + id + ' muncul lebih dari sekali.');
      seen.add(id);
      fields.push({ id, value: text.slice(pos + 4, pos + 4 + len) });
      pos += 4 + len;
    }
    return fields;
  }
  function encode(fields) {
    return fields.map(({id,value}) => {
      if (!/^\d{2}$/.test(id) || !value || value.length > 99) throw new Error('Tag tidak dapat ditulis.');
      return id + String(value.length).padStart(2,'0') + value;
    }).join('');
  }
  function checksum(fields) { const body = encode(fields.filter(f => f.id !== '63')) + '6304'; return body + crc16(body); }
  function validate(payload, requireStatic = false) {
    const text = payload.trim(), fields = parse(text);
    const get = id => fields.find(f => f.id === id)?.value;
    if (fields[0].id !== '00' || get('00') !== '01') throw new Error('Format QR pembayaran tidak didukung.');
    if (fields.at(-1).id !== '63' || !/^[A-F0-9]{4}$/.test(get('63') || ''))
      throw new Error('Checksum QRIS tidak ditemukan di akhir kode.');
    if (crc16(text.slice(0,-4)) !== get('63')) throw new Error('Checksum QRIS tidak cocok. Unggah atau pindai ulang QR asli.');
    if (!['11','12'].includes(get('01'))) throw new Error('Metode QRIS tidak didukung.');
    if (requireStatic && (get('01') !== '11' || get('54') !== undefined))
      throw new Error('Gunakan QRIS statis asli tanpa nominal sebagai sumber.');
    if (get('53') !== '360' || get('58') !== 'ID') throw new Error('Hanya QRIS Indonesia dengan mata uang Rupiah yang didukung.');
    if (!/^\d{4}$/.test(get('52') || '') || !get('59') || !get('60')) throw new Error('Identitas merchant tidak lengkap.');
    const accounts = fields.filter(f => Number(f.id) >= 26 && Number(f.id) <= 51);
    const templates = accounts.map(f => ({id:f.id, fields:parse(f.value)}));
    const national = templates.find(t => t.fields.some(f => f.id === '00' && f.value === 'ID.CO.QRIS.WWW'));
    const nmid = national?.fields.find(f => f.id === '02')?.value;
    if (!national || !/^ID\d{13}$/.test(nmid || '')) throw new Error('Identitas QRIS / NMID tidak ditemukan atau tidak didukung.');
    if (get('62')) parse(get('62'));
    // Additional fee/tip schemes need provider-specific handling; do not silently alter the total.
    if (['55','56','57'].some(id => get(id) !== undefined)) throw new Error('QRIS dengan pengaturan tip/biaya tambahan belum didukung.');
    return {payload:text, fields, name:get('59'), city:get('60'), nmid, amount:get('54'), method:get('01')};
  }
  function amount(value) {
    const raw = String(value).trim();
    if (!/^\d+$/.test(raw)) throw new Error('Masukkan nominal rupiah bulat tanpa tanda baca.');
    const n = Number(raw);
    if (!Number.isSafeInteger(n) || n < 1000 || n > 10000000) throw new Error('Nominal harus antara Rp1.000 dan Rp10.000.000.');
    return String(n);
  }
  function generate(source, value) {
    const original = validate(source, true), nominal = amount(value);
    const fields = original.fields.filter(f => !['54','63'].includes(f.id)).map(f => ({...f, value:f.id === '01' ? '12' : f.value}));
    const currency = fields.findIndex(f => f.id === '53');
    fields.splice(currency + 1, 0, {id:'54',value:nominal});
    const payload = checksum(fields);
    const result = validate(payload);
    const unchanged = fs => encode(fs.filter(f => !['01','54','63'].includes(f.id)));
    if (unchanged(original.fields) !== unchanged(result.fields)) throw new Error('Identitas sumber berubah. Pembuatan dibatalkan.');
    return {...result, amount:nominal};
  }
  return {EXAMPLE, crc16, parse, encode, checksum, validate, amount, generate};
});
