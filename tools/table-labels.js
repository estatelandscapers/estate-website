// Phones show each table row as a card, so every cell needs to say which column it belongs to.
// The column names are copied from the table's own header row into data-label at build time;
// nothing visible changes on larger screens, and the page reads the same without CSS.
function text(h) { return h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().replace(/"/g, '&quot;'); }
// Product comparisons (one column per product) are also written out as one card per product,
// which phones show as a swipeable row instead of the table. Same words, other direction.
function cells(row) { return [...row.matchAll(/<(td|th)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(function (m) { return m[2].trim(); }); }
function cards(table) {
  var head = table.match(/<thead>([\s\S]*?)<\/thead>/), body = table.match(/<tbody>([\s\S]*?)<\/tbody>/);
  if (!head || !body) return '';
  var cols = cells(head[1]), rows = [...body[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map(function (m) { return cells(m[1]); });
  var out = '<div class="cmpcards">';
  for (var j = 1; j < cols.length; j++) {
    out += '<div class="cmpcard"><h3>' + cols[j] + '</h3><dl>';
    rows.forEach(function (r) { if (r[j] !== undefined && r[j] !== '') out += '<div' + (r[j].replace(/<[^>]+>/g, '').length > 14 ? ' class="long"' : '') + '><dt>' + r[0] + '</dt><dd>' + r[j] + '</dd></div>'; });
    out += '</dl></div>';
  }
  return out + '</div>';
}
exports.labelTables = function (html) {
  html = html.replace(/(<table class="tiers cmp"[\s\S]*?<\/table>)/g, function (t) { return t + cards(t); });
  return html.replace(/<table class="tiers[^"]*"[\s\S]*?<\/table>/g, function (table) {
    var head = table.match(/<thead>[\s\S]*?<\/thead>/);
    if (!head) return table;
    var names = [...head[0].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map(function (m) { return text(m[1]); });
    return table.replace(/<tbody>[\s\S]*?<\/tbody>/, function (body) {
      return body.replace(/<tr\b[^>]*>[\s\S]*?<\/tr>/g, function (tr) {
        var i = 0;
        return tr.replace(/<(td|th)\b([^>]*)>/g, function (m, tag, attrs) {
          var name = names[i++] || '';
          if (!name || /data-label=/.test(attrs)) return m;
          return '<' + tag + attrs + ' data-label="' + name + '">';
        });
      });
    });
  });
};
