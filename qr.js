/* QR encoder (byte mode, versions 1-10, EC L/M/Q/H) — no dependencies.
   window.KQR.matrix(text, 'M') -> {size, modules[y][x] 0/1}
   window.KQR.svg(text, opts)   -> '<svg ...>...</svg>' string */
(function (global) {
  'use strict';

  var ECL = { L: 0, M: 1, Q: 2, H: 3 };
  var FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 };

  // total codewords per version 1..10
  var TOTAL_CW = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];

  // [ecPerBlock, g1blocks, g1data, g2blocks, g2data] per version 1..10
  var BLOCKS = {
    L: [null, [7,1,19,0,0], [10,1,34,0,0], [15,1,55,0,0], [20,1,80,0,0], [26,1,108,0,0],
        [18,2,68,0,0], [20,2,78,0,0], [24,2,97,0,0], [30,2,116,0,0], [18,2,68,2,69]],
    M: [null, [10,1,16,0,0], [16,1,28,0,0], [26,1,44,0,0], [18,2,32,0,0], [24,2,43,0,0],
        [16,4,27,0,0], [18,4,31,0,0], [22,2,38,2,39], [22,3,36,2,37], [26,4,43,1,44]],
    Q: [null, [13,1,13,0,0], [22,1,22,0,0], [18,2,17,0,0], [26,2,24,0,0], [18,2,15,2,16],
        [24,4,19,0,0], [18,2,14,4,15], [22,4,18,2,19], [20,4,16,4,17], [24,6,19,2,20]],
    H: [null, [17,1,9,0,0], [28,1,16,0,0], [22,2,13,0,0], [16,4,9,0,0], [22,2,11,2,12],
        [28,4,15,0,0], [26,4,13,1,14], [26,4,14,2,15], [24,4,12,4,13], [28,6,15,2,16]]
  };

  var ALIGN = [null, [], [6,18], [6,22], [6,26], [6,30], [6,34], [6,22,38], [6,24,42], [6,26,46], [6,28,50]];

  function utf8Bytes(str) {
    var out = [], i, c;
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) { out.push(0xC0 | (c >> 6), 0x80 | (c & 63)); }
      else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
        var c2 = str.charCodeAt(i + 1);
        var cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
        i++;
        out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else { out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    }
    return out;
  }

  // ---- GF(256) ----
  var EXP = new Array(512), LOG = new Array(256);
  (function () {
    var x = 1, i;
    for (i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; }
    for (i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();
  function gmul(a, b) { return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]]; }

  function rsGenerator(degree) {
    var poly = [1], i, j, next;
    for (i = 0; i < degree; i++) {
      next = new Array(poly.length + 1).fill(0);
      for (j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gmul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    var gen = rsGenerator(ecLen), res = new Array(ecLen).fill(0), i, j, factor;
    for (i = 0; i < data.length; i++) {
      factor = data[i] ^ res[0];
      res.shift();
      res.push(0);
      if (factor !== 0) for (j = 0; j < ecLen; j++) res[j] ^= gmul(gen[j + 1], factor);
    }
    return res;
  }

  function capacityDataCw(version, ecl) {
    var b = BLOCKS[ecl][version];
    return b[1] * b[2] + b[3] * b[4];
  }

  function pickVersion(byteLen, ecl) {
    for (var v = 1; v <= 10; v++) {
      var lenBits = (v <= 9) ? 8 : 16;
      var needBits = 4 + lenBits + byteLen * 8;
      if (needBits <= capacityDataCw(v, ecl) * 8) return v;
    }
    return 0;
  }

  function buildCodewords(bytes, version, ecl) {
    var bits = [];
    function push(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); }
    push(4, 4); // byte mode
    push(bytes.length, version <= 9 ? 8 : 16);
    for (var i = 0; i < bytes.length; i++) push(bytes[i], 8);

    var cap = capacityDataCw(version, ecl) * 8;
    var term = Math.min(4, cap - bits.length);
    push(0, term);
    while (bits.length % 8 !== 0) bits.push(0);

    var data = [];
    for (i = 0; i < bits.length; i += 8) {
      var b = 0;
      for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }
    var pad = [0xEC, 0x11], k = 0;
    while (data.length < capacityDataCw(version, ecl)) { data.push(pad[k++ % 2]); }

    // split into blocks
    var spec = BLOCKS[ecl][version];
    var ecLen = spec[0], g1n = spec[1], g1d = spec[2], g2n = spec[3], g2d = spec[4];
    var blocks = [], pos = 0, n, d;
    for (n = 0; n < g1n; n++) { d = data.slice(pos, pos + g1d); pos += g1d; blocks.push({ d: d, e: rsEncode(d, ecLen) }); }
    for (n = 0; n < g2n; n++) { d = data.slice(pos, pos + g2d); pos += g2d; blocks.push({ d: d, e: rsEncode(d, ecLen) }); }

    // interleave
    var out = [], maxD = Math.max(g1d, g2d || 0), bi;
    for (i = 0; i < maxD; i++) {
      for (bi = 0; bi < blocks.length; bi++) if (i < blocks[bi].d.length) out.push(blocks[bi].d[i]);
    }
    for (i = 0; i < ecLen; i++) {
      for (bi = 0; bi < blocks.length; bi++) out.push(blocks[bi].e[i]);
    }
    return out;
  }

  function newMatrix(size) {
    var m = [];
    for (var y = 0; y < size; y++) { m.push(new Array(size).fill(0)); }
    return m;
  }

  function placeFunctionPatterns(m, version) {
    var size = m.length, i, j;

    function setFmt(x, y, v) { m[y][x] = v; }

    // timing
    for (i = 0; i < size; i++) {
      if (m[6][i] === 0 || m[6][i] === 1) { /* keep */ }
      if (i >= 8 && i <= size - 9) { m[6][i] = (i % 2 === 0) ? 1 : 0; m[i][6] = (i % 2 === 0) ? 1 : 0; }
    }

    // finder patterns + separators
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) {
        for (var dx = -4; dx <= 4; dx++) {
          var x = cx + dx, y = cy + dy;
          if (x < 0 || y < 0 || x >= size || y >= size) continue;
          var ax = Math.abs(dx), ay = Math.abs(dy);
          var on = (Math.max(ax, ay) !== 2 && Math.max(ax, ay) !== 4);
          m[y][x] = on ? 1 : 0;
        }
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);

    // alignment patterns
    var pos = ALIGN[version];
    for (i = 0; i < pos.length; i++) {
      for (j = 0; j < pos.length; j++) {
        var ax2 = pos[i], ay2 = pos[j];
        if ((ax2 === 6 && ay2 === 6) || (ax2 === 6 && ay2 === size - 7) || (ax2 === size - 7 && ay2 === 6)) continue;
        for (var dy2 = -2; dy2 <= 2; dy2++) {
          for (var dx2 = -2; dx2 <= 2; dx2++) {
            var on2 = (Math.max(Math.abs(dx2), Math.abs(dy2)) !== 1);
            m[ay2 + dy2][ax2 + dx2] = on2 ? 1 : 0;
          }
        }
      }
    }

    // reserve format areas (dark module + placeholders) and version info
    m[size - 8][8] = 1; // dark module
    for (i = 0; i < 9; i++) {
      if (m[8][i] !== 0 && m[8][i] !== 1) m[8][i] = 0;
      if (m[i][8] !== 0 && m[i][8] !== 1) m[i][8] = 0;
    }
    for (i = 0; i < 8; i++) {
      m[8][size - 1 - i] = 0;
      m[size - 1 - i][8] = 0;
    }
  }

  function maskFn(k, x, y) {
    switch (k) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
      case 5: return ((x * y) % 2 + (x * y) % 3) === 0;
      case 6: return (((x * y) % 2 + (x * y) % 3) % 2) === 0;
      case 7: return (((x + y) % 2 + (x * y) % 3) % 2) === 0;
    }
    return false;
  }

  function bchDigit(data) { var d = 0; while (data !== 0) { d++; data >>>= 1; } return d; }
  function formatBits(ecl, mask) {
    var data = (FORMAT_BITS[ecl] << 3) | mask;
    var d = data << 10;
    while (bchDigit(d) - bchDigit(0x537) >= 0) d ^= (0x537 << (bchDigit(d) - bchDigit(0x537)));
    return ((data << 10) | d) ^ 0x5412;
  }
  function versionBits(version) {
    var d = version << 12;
    while (bchDigit(d) - bchDigit(0x1F25) >= 0) d ^= (0x1F25 << (bchDigit(d) - bchDigit(0x1F25)));
    return (version << 12) | d;
  }

  function drawFormat(m, ecl, mask) {
    var size = m.length, bits = formatBits(ecl, mask), i;
    function bit(i2) { return (bits >> i2) & 1; }
    // around top-left finder (setFunctionModule(x, y) => m[y][x])
    for (i = 0; i <= 5; i++) m[i][8] = bit(i);
    m[7][8] = bit(6);
    m[8][8] = bit(7);
    m[8][7] = bit(8);
    for (i = 9; i <= 14; i++) m[8][14 - i] = bit(i);
    // second copy
    for (i = 0; i <= 7; i++) m[8][size - 1 - i] = bit(i);
    for (i = 8; i <= 14; i++) m[size - 15 + i][8] = bit(i);
    m[size - 8][8] = 1;
  }

  function drawVersion(m, version) {
    if (version < 7) return;
    var size = m.length, bits = versionBits(version), i;
    for (i = 0; i < 18; i++) {
      var b = (bits >> i) & 1;
      var a = Math.floor(i / 3), bb = i % 3;
      m[size - 11 + bb][a] = b;
      m[a][size - 11 + bb] = b;
    }
  }

  function reserved(size, version) {
    // true where function patterns live (data must not be written)
    var r = [];
    for (var y = 0; y < size; y++) r.push(new Array(size).fill(false));
    function mark(x, y) { if (x >= 0 && y >= 0 && x < size && y < size) r[y][x] = true; }
    var i, j;
    for (i = 0; i < size; i++) { mark(6, i); mark(i, 6); }
    for (var dy = -1; dy <= 7; dy++) for (var dx = -1; dx <= 7; dx++) { mark(dx, dy); mark(size - 7 + dx, dy); mark(dx, size - 7 + dy); }
    for (i = 0; i < 9; i++) { mark(8, i); mark(i, 8); }
    for (i = 0; i < 8; i++) { mark(size - 1 - i, 8); mark(8, size - 1 - i); }
    var pos = ALIGN[version];
    for (i = 0; i < pos.length; i++) for (j = 0; j < pos.length; j++) {
      var ax = pos[i], ay = pos[j];
      if ((ax === 6 && ay === 6) || (ax === 6 && ay === size - 7) || (ax === size - 7 && ay === 6)) continue;
      for (var dy2 = -2; dy2 <= 2; dy2++) for (var dx2 = -2; dx2 <= 2; dx2++) mark(ax + dx2, ay + dy2);
    }
    if (version >= 7) {
      for (i = 0; i < 6; i++) for (j = 0; j < 3; j++) { mark(size - 11 + j, i); mark(i, size - 11 + j); }
    }
    return r;
  }

  function placeData(m, reservedMap, codewords) {
    var size = m.length, bitIndex = 0, total = codewords.length * 8;
    var up = true;
    for (var x = size - 1; x > 0; x -= 2) {
      if (x === 6) x = 5;
      for (var k = 0; k < size; k++) {
        var y = up ? (size - 1 - k) : k;
        for (var c = 0; c < 2; c++) {
          var xx = x - c;
          if (reservedMap[y][xx]) continue;
          var bit = 0;
          if (bitIndex < total) {
            bit = (codewords[bitIndex >> 3] >> (7 - (bitIndex & 7))) & 1;
            bitIndex++;
          }
          m[y][xx] = bit;
        }
      }
      up = !up;
    }
  }

  function penalty(m) {
    var size = m.length, score = 0, i, j, run, dark = 0;

    // rule 1: runs of 5+
    for (i = 0; i < size; i++) {
      run = 1;
      for (j = 1; j < size; j++) {
        if (m[i][j] === m[i][j - 1]) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; }
        else run = 1;
      }
      run = 1;
      for (j = 1; j < size; j++) {
        if (m[j][i] === m[j - 1][i]) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; }
        else run = 1;
      }
    }

    // rule 2: 2x2 blocks
    for (i = 0; i < size - 1; i++) {
      for (j = 0; j < size - 1; j++) {
        var v = m[i][j];
        if (v === m[i][j + 1] && v === m[i + 1][j] && v === m[i + 1][j + 1]) score += 3;
      }
    }

    // rule 3: finder-like patterns
    var pat = [1,0,1,1,1,0,1];
    function check(get) {
      var s = 0;
      for (var a = 0; a + 7 <= size; a++) {
        var ok = true;
        for (var b = 0; b < 7; b++) if (get(a + b) !== pat[b]) { ok = false; break; }
        if (ok) {
          var before = true, after = true;
          for (var b2 = 1; b2 <= 4; b2++) { if (a - b2 >= 0 && get(a - b2) !== 0) { before = false; break; } }
          for (var b3 = 1; b3 <= 4; b3++) { if (a + 7 + b3 - 1 < size && get(a + 7 + b3 - 1) !== 0) { after = false; break; } }
          if (before || after) s += 40;
        }
      }
      return s;
    }
    for (i = 0; i < size; i++) {
      score += check((function (row) { return function (x) { return m[row][x]; }; })(i));
      score += check((function (col) { return function (y) { return m[y][col]; }; })(i));
    }

    // rule 4: dark ratio
    for (i = 0; i < size; i++) for (j = 0; j < size; j++) if (m[i][j]) dark++;
    var ratio = Math.abs(dark * 100 / (size * size) - 50);
    score += Math.floor(ratio / 5) * 10;

    return score;
  }

  function matrix(text, eclName, opts) {
    opts = opts || {};
    var ecl = (eclName && ECL[eclName] !== undefined) ? eclName : 'M';
    var bytes = utf8Bytes(String(text));
    var version = opts.version || pickVersion(bytes.length, ecl);
    if (!version) throw new Error('QR payload too long: ' + bytes.length + ' bytes');

    var size = version * 4 + 17;
    var codewords = buildCodewords(bytes, version, ecl);
    var res = reserved(size, version);
    var base = newMatrix(size);
    placeFunctionPatterns(base, version);
    placeData(base, res, codewords);
    drawVersion(base, version);

    var best = null, bestScore = Infinity;
    var kStart = (opts.mask == null) ? 0 : opts.mask;
    var kEnd = (opts.mask == null) ? 8 : opts.mask + 1;
    for (var k = kStart; k < kEnd; k++) {
      var m = base.map(function (row) { return row.slice(); });
      for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
        if (!res[y][x] && maskFn(k, x, y)) m[y][x] ^= 1;
      }
      drawFormat(m, ecl, k);
      var sc = penalty(m);
      if (sc < bestScore) { bestScore = sc; best = m; }
    }
    return { size: size, modules: best, version: version, ecl: ecl, mask: (bestScore === Infinity ? -1 : undefined) };
  }

  function svg(text, opts) {
    opts = opts || {};
    var q = matrix(text, opts.ecl || 'M');
    var quiet = opts.quiet == null ? 3 : opts.quiet;
    var total = q.size + quiet * 2;
    var dark = opts.dark || '#14120e';
    var light = opts.light || '#ffffff';
    var d = '';
    for (var y = 0; y < q.size; y++) {
      for (var x = 0; x < q.size; x++) {
        if (q.modules[y][x]) d += 'M' + (x + quiet) + ' ' + (y + quiet) + 'h1v1h-1z';
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" ' +
      'shape-rendering="crispEdges" role="img" aria-label="QR">' +
      '<rect width="' + total + '" height="' + total + '" fill="' + light + '"/>' +
      '<path d="' + d + '" fill="' + dark + '"/></svg>';
  }

  var api = { matrix: matrix, svg: svg };
  global.KQR = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
