// Nombre que se puede enseñar: ni identificadores de WhatsApp (@7193…) ni números largos que se hagan pasar por el de otra persona
const nombreLimpio = x => { const v = String(x || '').replace(/[\x00-\x1f<>\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24).trim(); return !v || (v.match(/\p{Nd}/gu) || []).length > 6 || /@(lid|s\.whatsapp|g\.us)/i.test(v) || !/[\p{L}\p{N}\p{S}\p{P}]/u.test(v) ? '' : v; };

module.exports = { nombreLimpio };
