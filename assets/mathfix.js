// ============================================================================
//  mdmath 渲染期公式修正
//
//  给 Anki 的 mdmath 笔记类型用: 在把每段 $...$ / $$...$$ 的 tex 交给 KaTeX
//  之前改一改, 于是一张卡里不必手写 \left \right \widehat \widetilde \overline。
//
//  规则与 C:\Users\wenje\.crossnote\parser.js 同一套算法搬过来的.
//    · ( ) [ ] \{ \} \langle \rangle 按栈配对, 成对补 \left \right
//    · | | 按左右邻居定开闭再配对补 \left| \right| (\| 不参与, 认不出的留细竖线)
//    · 已有 \left \right \big \Big \middle 的不重复补
//    · \phi→\varphi, \epsilon→\varepsilon (希腊字母一律落宽版)
//    · \hat→\widehat, \tilde→\widetilde, \bar→\overline
//    · 箭头命令改名: \implies→\Rightarrow, \impliedby→\Leftarrow, \iff→\Leftrightarrow,
//      \rightarrow→\to, \leftarrow→\gets (\text{...} 参数内部不动)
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
  var GREEK_VAR = true;    // \phi→\varphi, \epsilon→\varepsilon
  var ARROW_RENAME = true; // \implies→\Rightarrow 等箭头命令改名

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

  // ---- 希腊字母换宽版 ----
  var GREEK_MAP = { phi: "varphi", epsilon: "varepsilon" };
  var GREEK_RE = /^\\(phi|epsilon)(?![A-Za-z])/;

  function greekVariant(s) {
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
      var m = GREEK_RE.exec(s.slice(i, i + 10));
      if (m) { out += "\\" + GREEK_MAP[m[1]]; i += m[0].length; continue; }
      out += s.slice(i, i + 2);
      i += 2;
    }
    return out;
  }

  // ---- 箭头命令改名: 源码写语义名, 渲染层换回字形命令 ----
  //   语义名(源码)                    字形命令(渲染)   角色
  //   \implies  \Longrightarrow     \Rightarrow       蕴含 ⟹
  //   \impliedby \Longleftarrow      \Leftarrow       反蕴含 ⟸
  //   \iff      \Longleftrightarrow  \Leftrightarrow  等价 ⟺
  //   \rightarrow \longrightarrow   \to              单右 → (兜底)
  //   \leftarrow  \longleftarrow     \gets            单左 ← (兜底)
  // 不动: \mapsto, \longmapsto, \overrightarrow, \xrightarrow,
  //   \leftrightarrow (全库未用), \uparrow/\downarrow 等.
  var ARROW_MAP = {
    implies: "Rightarrow", impliedby: "Leftarrow", iff: "Leftrightarrow",
    Longrightarrow: "Rightarrow", Longleftarrow: "Leftarrow", Longleftrightarrow: "Leftrightarrow",
    rightarrow: "to", leftarrow: "gets", longrightarrow: "to", longleftarrow: "gets"
  };
  var ARROW_RE = /^\\(implies|impliedby|iff|Longrightarrow|Longleftarrow|Longleftrightarrow|rightarrow|leftarrow|longrightarrow|longleftarrow)(?![A-Za-z])/;

  function renameArrows(s) {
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
      var m = ARROW_RE.exec(s.slice(i, i + 24));
      if (m) { out += "\\" + ARROW_MAP[m[1]]; i += m[0].length; continue; }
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
    var r = GREEK_VAR ? greekVariant(s) : s;
    r = ARROW_RENAME ? renameArrows(r) : r;
    r = ACCENT_WIDE ? widenAccents(r) : r;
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
    var delimPairs = [];
    if (AUTO_DELIM) {
      var stack = [];
      for (var q = 0; q < events.length; q++) {
        var pos = events[q][0], isOpen = events[q][1];
        if (isOpen) stack.push(pos);
        else if (stack.length) {
          var o = stack.pop();
          delimPairs.push([o, pos]);
          edits.push([o, "\\left"], [pos, "\\right"]);
        }
      }
    }

    if (AUTO_BAR) {
      // 竖线按左右邻居定开闭, 单双各一栈, 可嵌套, 认不出的留成细竖线.
      var BAR_ONE = ["\\lvert", "\\rvert"], BAR_TWO = ["\\lVert", "\\rVert"];
      var REL = new Set(("le leq ge geq ne neq lt gt to rightarrow leftarrow gets Rightarrow " +
        "Leftarrow Leftrightarrow iff implies impliedby approx equiv sim simeq cong propto in notin " +
        "subset subseteq supset supseteq cup cap setminus times cdot pm mp oplus otimes mid " +
        "land lor wedge vee parallel perp circ ast star dots cdots ldots mapsto longmapsto " +
        "longrightarrow Longrightarrow uparrow downarrow ll gg asymp doteq prec succ").split(" "));
      var OP_CH = "=+-*/,(<[{:;>", CL_CH = "=+-*/)]}>:;,<_^";
      var near = function (txt, at, dir) {
        var m = dir < 0
          ? /(\\(?:[A-Za-z]+)|\\[^A-Za-z]|[^\s])\s*$/.exec(txt.slice(0, at))
          : /^\s*(\\(?:[A-Za-z]+)|\\[^A-Za-z]|[^\s])/.exec(txt.slice(at));
        return m ? m[1] : "";
      };
      var kind = function (tok, side) {
        if (!tok || tok === "$") return "edge";
        if (tok === "|") return side < 0 ? "op" : "close";
        if (tok[0] === "\\") {
          var nm = tok === "\\\\" ? "\\\\" : tok.slice(1);
          if (REL.has(nm)) return side < 0 ? "op" : "close";
          if (nm === "left" || nm === "langle" || nm === "lang" || nm === "lbrace" || nm === "lbrack") return side < 0 ? "edge" : "val";
          if (nm === "right" || nm === "rangle" || nm === "rang" || nm === "rbrace" || nm === "rbrack" || nm === "quad" || nm === "qquad") return "close";
          return side < 0 ? "op" : "val";
        }
        if (side < 0) return OP_CH.indexOf(tok) >= 0 || tok === "}" ? "op" : "val";
        return CL_CH.indexOf(tok) >= 0 ? "close" : "val";
      };
      var stacks = { 1: [], 2: [] }, barPairs = [];
      var lastBar = s.lastIndexOf("|");
      for (var k2 = 0; k2 < len; k2++) {
        if (s[k2] !== "|") continue;
        var bs = 0, p2 = k2 - 1;
        while (p2 >= 0 && s[p2] === "\\") { bs++; p2--; }
        if (bs % 2 === 1) continue;      // \| 不参与
        var start = k2;
        if (lm[start] || wrappedBefore(s, start)) continue;
        var one = bs % 2 === 0, end = k2 + 1;
        var lo = kind(near(s, start, -1), -1), ro = kind(near(s, end, 1), 1);
        var canOpen = lo === "edge" || lo === "op", canClose = ro === "close" || ro === "edge";
        var st = stacks[one ? 1 : 2];
        var role = "";
        if (canClose && (!canOpen || st.length)) role = "close";
        else if (canOpen) role = "open";
        else if (st.length && (start >= lastBar || ro !== "close")) role = "open";
        if (role === "close" && st.length) barPairs.push([st.pop(), start, end]);
        else if (role === "open") st.push(start);
      }
      var cross = function (a1, b1, a2, b2) { return (a1 < a2 && a2 < b1 && b1 < b2) || (a2 < a1 && a1 < b2 && b2 < b1); };
      var kept = [];
      for (var q2 = 0; q2 < barPairs.length; q2++) {
        var o1 = barPairs[q2][0], c1 = barPairs[q2][1], ce = barPairs[q2][2];
        if (delimPairs.some(function (dp) { return cross(o1, c1, dp[0], dp[1]); })) continue;
        if (kept.some(function (kp) { return cross(o1, c1, kp[0], kp[1]); })) continue;
        kept.push([o1, c1]);
        edits.push([o1, "\\left"], [c1, "\\right"]);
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