// Estate Landscapers: measurement arithmetic for Fern, the AI guide.
//
// Every number Fern offers for the estimator is worked out here, in plain code, never by
// the language model. The browser uses this file directly (a typed "8 metres by 5 metres"
// gets an answer with no network call), and the Fern service imports the same file to turn
// dimensions the model extracted into a value. One source, two callers, same result.
//
// Classic script on purpose: it sets globalThis.FernMeasure and has no dependencies.
(function (g) {
  'use strict';
  var NUM = '(\\d{1,4}(?:[.,]\\d{1,2})?)';
  var UNIT = '\\s*(?:m(?:etres?|eters?)?\\b|steps?\\b|paces?\\b)?';      // a big step is about a metre (the estimator says so)
  var BY = '\\s*(?:by|x|×|\\*)\\s*';
  var PAIR = new RegExp(NUM + UNIT + BY + NUM + UNIT, 'gi');
  function num(s) { return parseFloat(String(s).replace(',', '.')); }
  function sane(n) { return isFinite(n) && n > 0 && n <= 1000; }
  function round(n, dp) { var p = Math.pow(10, dp == null ? 1 : dp); return Math.round(n * p) / p; }
  function fmt(n) { return String(round(n, 1)).replace(/\.0$/, ''); }

  // Area of one simple shape, in square metres. Returns null for anything it does not know.
  function area(shape, a, b) {
    a = +a; b = +b;
    if (shape === 'rectangle') return sane(a) && sane(b) ? a * b : null;
    if (shape === 'triangle') return sane(a) && sane(b) ? 0.5 * a * b : null;
    if (shape === 'circle') return sane(a) ? Math.PI * (a / 2) * (a / 2) : null;      // a = diameter
    return null;
  }
  // parts: [{shape, a, b}] for an area, or [{shape:'length', a}] for a run in metres.
  // Returns { kind:'area'|'length', value, explain } or null. All parts must be the same kind.
  function total(parts) {
    if (!Array.isArray(parts) || !parts.length || parts.length > 6) return null;
    var lengths = parts.every(function (p) { return p && p.shape === 'length'; });
    var sum = 0, bits = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i] || {};
      if (lengths) { if (!sane(+p.a)) return null; sum += +p.a; bits.push(fmt(+p.a) + ' m'); continue; }
      var v = area(p.shape, p.a, p.b); if (v == null) return null;
      sum += v;
      bits.push(p.shape === 'circle' ? 'a circle about ' + fmt(+p.a) + ' m across'
        : p.shape === 'triangle' ? 'a triangle about ' + fmt(+p.a) + ' m by ' + fmt(+p.b) + ' m'
        : fmt(+p.a) + ' m by ' + fmt(+p.b) + ' m');
    }
    if (lengths) return { kind: 'length', value: sum, explain: bits.join(' + ') + (bits.length > 1 ? ' is about ' + fmt(sum) + ' m in total' : '') };
    var shape = parts.length > 1 ? 'Adding the sections (' + bits.join(', plus ') + ')'
      : parts[0].shape === 'rectangle' ? 'Treating it as a rough rectangle, ' + bits[0]
      : 'Treating it as ' + bits[0];
    return { kind: 'area', value: sum, explain: shape + ' comes to about ' + fmt(sum) + ' m²' };
  }

  // Read dimensions out of something a customer typed. want: 'area' | 'length' | 'mm'.
  // Returns { parts } (for total) or { mm } or null when it cannot be sure.
  function parse(text, want) {
    var t = String(text || '').toLowerCase().replace(/\s+/g, ' ').slice(0, 300);
    if (want === 'mm') {
      var m = /(\d{1,4}(?:[.,]\d{1,2})?)\s*(mm|millimetres?|millimeters?|cm|centimetres?|centimeters?|m|metres?|meters?)\b/.exec(t);
      if (!m) return null;
      var n = num(m[1]), u = m[2];
      var mm = /^mm|^milli/.test(u) ? n : /^cm|^centi/.test(u) ? n * 10 : n * 1000;
      return mm >= 100 && mm <= 10000 ? { mm: Math.round(mm) } : null;
    }
    if (want === 'area') {
      var parts = [], hit;
      PAIR.lastIndex = 0;
      while ((hit = PAIR.exec(t)) && parts.length < 6) parts.push({ shape: /triang/.test(t) && !parts.length ? 'triangle' : 'rectangle', a: num(hit[1]), b: num(hit[2]) });
      if (parts.length) return { parts: parts };
      var c = new RegExp('(?:circle|circular|round)[^\\d]{0,40}' + NUM).exec(t);
      if (c) { var d = num(c[1]); return { parts: [{ shape: 'circle', a: /radius/.test(t) ? d * 2 : d, b: 0 }] }; }
      return null;
    }
    if (want === 'length') {
      if (PAIR.test(t)) { PAIR.lastIndex = 0; return null; }               // "8 by 5" is an area, not a run
      PAIR.lastIndex = 0;
      var re = new RegExp(NUM + '\\s*(?:m(?:etres?|eters?)?\\b|steps?\\b|paces?\\b)', 'gi'), out = [], h2;
      while ((h2 = re.exec(t)) && out.length < 6) out.push({ shape: 'length', a: num(h2[1]), b: 0 });
      return out.length ? { parts: out } : null;
    }
    return null;
  }

  // Fit a worked-out number to what the estimator's control accepts: its step, minimum and
  // maximum. Returns { value, approx } or null when the number is outside what the form takes.
  function snap(value, spec) {
    if (!spec || !isFinite(value) || !(spec.step > 0)) return null;
    var v = Math.round(value / spec.step) * spec.step;
    v = +v.toFixed(4);
    if (v < spec.min || v > spec.max) return null;
    return { value: v, approx: Math.abs(v - value) > 1e-9 };
  }

  g.FernMeasure = { area: area, total: total, parse: parse, snap: snap, fmt: fmt };
})(typeof globalThis !== 'undefined' ? globalThis : this);
