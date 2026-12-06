// ============================================================================
//  mdmath 渲染期公式修正
//
//  给 Anki 的 mdmath 笔记类型用: 在把每段 $...$ / $$...$$ 的 tex 交给 KaTeX
//  之前改一改, 于是一张卡里不必手写 \left \right \widehat \widetilde \overline。
//
//  规则与 C:\Users\wenje\.crossnote\parser.js 完全一致 (同一套算法搬过来的):
//    · ( ) [ ] \{ \} \langle \rangle 按栈配对, 成对补 \left \right
//    · | | 按奇偶配对补 \left| \right| (\| 与 \\| 不参与)
//    · 已有 \left \right \big \Big \middle 的不重复补
//    · \hat→\widehat, \tilde→\widetilde, \bar→\overline
//    · <字母 → <{}字母 (后接数字或反斜杠的 < 不动)
//    · \text{...} \operatorname{...} 等文字参数内部、\sqrt[3] 一类可选参数内部、
//      array/tabular 列格式 {c|c} 内部、\\[2pt] 的 [2pt] 内部, 一律不动
//
//  不做的事: 不改 \big/\Big (已写的原样留着), 不把 \(...\) \[...\] 换成 $...$
//  —— md 侧也不做这两件事, 保持两边等价。
//
//  开关: 想单独关掉就改下面的常量。
// ============================================================================

(function (root, factory) {
  var fix = factory();
  if (typeof module === "object" && module.exports) module.exports = fix;
  if (root) root.mdmathFix = fix;
})(typeof window !== "undefined" ? window : globalThis, function () {
  var AUTO_DELIM = true;   // ( ) [ ] \{ \} \langle \rangle
  var AUTO_BAR = true;     // | |
  var ACCENT_WIDE = true;  // \hat→\widehat, \tilde→\widetilde, \bar→\overline
  var BRACE_LT = true;     // <字母 → <{}字母

  // ---- 大括号 / 方括号 的闭合位置 ----
  function braceEnd(s, i) {
    var d = 0;
    while (i < s.length) {
      var c = s[i];
      if (c === "\\") { i += 2; continue; }
      if (c === "{") d++;
      else if (c === "}") { d--; if (d === 0) return i + 1; }
      i++;
    }
    return null;
  }

  function bracketEnd(s, i) {
    var d = 0;
    while (i < s.length) {
      var c = s[i];
      if (c === "\\") { i += 2; continue; }
      if (c === "[") d++;
      else if (c === "]") { d--; if (d === 0) return i + 1; }
      i++;
    }
    return null;
  }

  var TEXT_ARG_RE = /\\(?:text|mbox|textrm|textnormal|operatorname|intertext|textsf|texttt)\s*{/g;
  // 只有这几个命令的 [...] 才是可选参数; 别的命令后的 [ 一律当数学方括号
  var OPT_CMD = { sqrt: 1, smash: 1, rule: 1, raisebox: 1, makebox: 1, parbox: 1, framebox: 1, begin: 1, end: 1 };

  function wrappedBefore(s, i) {
    return /(?:\\left|\\right|\\[bB]ig(?:g|l|r)?|\\middle)\s*$/.test(s.slice(0, i));
  }

  // ---- 重音加宽 ----
  var ACCENT_MAP = { hat: "widehat", tilde: "widetilde", bar: "overline" };
  var ACCENT_RE = /^\\(hat|tilde|bar)(?![A-Za-z])/;
  var ACCENT_TEXT_RE = /\\(?:text|mbox|textrm|textnormal|operatorname|intertext|textsf|texttt)\s*{/;

  function widenAccents(s) {
    var out = "", i = 0, L = s.length;
    while (i < L) {
      if (s[i] !== "\\") { out += s[i]; i++; continue; }
      var sk = ACCENT_TEXT_RE.exec(s.slice(i, i + 40));
      if (sk && sk.index === 0) {
        var e = braceEnd(s, i + sk[0].length - 1);
        var stop = e === null ? L : e;
        out += s.slice(i, stop);
        i = stop;
        continue;
      }
      var m = ACCENT_RE.exec(s.slice(i, i + 8));
      if (m) { out += "\\" + ACCENT_MAP[m[1]]; i += m[0].length; continue; }
      out += s.slice(i, i + 2);
      i += 2;
    }
    return out;
  }

  // ---- <字母 补空组 ----
  function braceLt(s) {
    var out = "", i = 0, L = s.length;
    while (i < L) {
      var c = s[i];
      if (c === "\\") {
        var sk = ACCENT_TEXT_RE.exec(s.slice(i, i + 40));
        if (sk && sk.index === 0) {
          var e = braceEnd(s, i + sk[0].length - 1);
          var stop = e === null ? L : e;
          out += s.slice(i, stop);
          i = stop;
          continue;
        }
        out += s.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === "<" && i + 1 < L && /[A-Za-z]/.test(s[i + 1])) {
        out += "<{}";
        i++;
        continue;
      }
      out += c;
      i++;
    }
    return out;
  }

  function finish(s) {
    var r = ACCENT_WIDE ? widenAccents(s) : s;
    return BRACE_LT ? braceLt(r) : r;
  }

  // ---- 单段 tex 的转换 (s 是 $...$ 里面的内容, 不带定界符) ----
  function convertSpan(s) {
    var len = s.length;
    var lm = {};                       // 受保护区: 1 表示不动
    function localMark(x, y) {
      if (x < 0) x = 0;
      if (y > len) y = len;
      for (var k = x; k < y; k++) lm[k] = 1;
    }

    // 文字类参数内部不动
    TEXT_ARG_RE.lastIndex = 0;
    var m;
    while ((m = TEXT_ARG_RE.exec(s))) {
      var e = braceEnd(s, m.index + m[0].length - 1);
      if (e !== null) localMark(m.index + m[0].length - 1, e);
    }
    // 命令的可选参数 (\sqrt[3], \smash[b]) 不动
    var reOpt = /\\([A-Za-z]+)\*?\[/g;
    while ((m = reOpt.exec(s))) {
      if (!OPT_CMD[m[1]]) continue;
      var e2 = bracketEnd(s, m.index + m[0].length - 1);
      if (e2 !== null) localMark(m.index + m[0].length - 1, e2);
    }
    // array/tabular 列格式 {c|c} 不动
    var reCol = /\\(?:begin)\s*\{(?:array|array\*|tabular|tabular\*|tabularx|longtable)\}\s*\{/g;
    while ((m = reCol.exec(s))) {
      var e3 = braceEnd(s, m.index + m[0].length - 1);
      if (e3 !== null) localMark(m.index + m[0].length - 1, e3);
    }
    // \\[2pt] 的换行可选参数
    var reBr = /\\\\[ \t]*\[[^\]\n]*\]/g;
    while ((m = reBr.exec(s))) localMark(m.index, m.index + m[0].length);

    // 收集括号事件
    var events = [];
    var i = 0;
    while (i < len) {
      var c = s[i];
      if (c === "\\") {
        var nb = s[i + 1];
        if (nb === "{" || nb === "}") {
          if (!lm[i] && !wrappedBefore(s, i)) events.push([i, nb === "{"]);
          i += 2;
          continue;
        }
        var ml = /^\\(?:langle|lang|lvert|lVert)(?![A-Za-z])/.exec(s.slice(i));
        if (ml) {
          if (!lm[i] && !wrappedBefore(s, i)) events.push([i, true]);
          i += ml[0].length;
          continue;
        }
        var mr = /^\\(?:rangle|rang|rvert|rVert)(?![A-Za-z])/.exec(s.slice(i));
        if (mr) {
          if (!lm[i] && !wrappedBefore(s, i)) events.push([i, false]);
          i += mr[0].length;
          continue;
        }
        i += 2;
        continue;
      }
      if (c === "(" || c === "[") {
        if (!lm[i] && !wrappedBefore(s, i)) events.push([i, true]);
        i++;
        continue;
      }
      if (c === ")" || c === "]") {
        if (!lm[i] && !wrappedBefore(s, i)) events.push([i, false]);
        i++;
        continue;
      }
      i++;
    }

    var edits = [];
    if (AUTO_DELIM) {
      var stack = [];
      for (var q = 0; q < events.length; q++) {
        var pos = events[q][0], isOpen = events[q][1];
        if (isOpen) stack.push(pos);
        else if (stack.length) {
          var o = stack.pop();
          edits.push([o, "\\left"], [pos, "\\right"]);
        }
      }
    }

    if (AUTO_BAR) {
      var bars = [];
      for (var k = 0; k < len; k++) {
        if (s[k] !== "|") continue;
        var bs = 0, p = k - 1;
        while (p >= 0 && s[p] === "\\") { bs++; p--; }
        if (bs % 2 === 1) continue;      // \|
        if (lm[k] || wrappedBefore(s, k)) continue;
        bars.push(k);
      }
      if (bars.length % 2 === 0) {
        for (var j = 0; j < bars.length; j += 2) {
          edits.push([bars[j], "\\left"], [bars[j + 1], "\\right"]);
        }
      }
    }

    if (!edits.length) return finish(s);
    edits.sort(function (x, y) { return y[0] - x[0]; });
    var out = s;
    for (var t = 0; t < edits.length; t++) {
      out = out.slice(0, edits[t][0]) + edits[t][1] + out.slice(edits[t][0]);
    }
    return finish(out);
  }

  return convertSpan;
});