# mdmath

Anki 的 markdown + KaTeX 卡片：笔记类型 `mdmath`，字段 `Front` / `Back` 里写 markdown 与 `$…$`，模板用 marked + KaTeX 在卡片里现渲染，效果对齐 VSCode + Markdown Preview Enhanced。

## 装

把 `mdmath.ankiaddon`（或整个目录）丢进 `addons21`，或在插件目录里直接放本仓库。

插件在每次打开用户配置时做两件事，都是幂等的：

- `_inject_media()` 把 `assets/` 里的 katex / marked / style / mathfix 写进 `collection.media`，名字统一加 `_mdmath_` 前缀；按 MD5 比对媒体里现存版本，本地改过才覆盖，没动就跳过。
- `_ensure_notetype()` 建 `mdmath` 笔记类型，**并强制**把 qfmt/afmt 写回 `templates.py` 里的 `FRONT_TEMPLATE` / `BACK_TEMPLATE`。

因为会强制写回，**模板只能在 `templates.py` 里改**，在 Anki 界面里手改的模板下次启动就被覆盖。

## 渲染期公式修正（`assets/mathfix.js`）

卡片里不必手写 `\left` `\right` `\widehat` `\widetilde` `\overline`，模板在把每段 tex 交给 KaTeX 之前过一层 `mdmathFix(tex)`：

- `( ) [ ] \{ \} \langle \rangle` 按栈配对，成对补 `\left` / `\right`
- `| |` 按奇偶配对补 `\left|` / `\right|`（`\|` 与 `\\|` 不参与）
- 已有 `\left` `\right` `\big` `\Big` `\middle` 的不重复补
- `\hat`→`\widehat`、`\tilde`→`\widetilde`、`\bar`→`\overline`
- 箭头命令改名: `\implies`/`\Longrightarrow`→`\Rightarrow`、`\impliedby`/`\Longleftarrow`→`\Leftarrow`、`\iff`/`\Longleftrightarrow`→`\Leftrightarrow`、`\rightarrow`/`\longrightarrow`→`\to`、`\leftarrow`/`\longleftarrow`→`\gets`
- `<字母` → `<{}字母`（后接数字或反斜杠的 `<` 不动）
- `\text{…}` `\operatorname{…}` 等文字参数内部、`\sqrt[3]` 一类可选参数内部、`array/tabular` 列格式 `{c|c}` 内部、`\\[2pt]` 的 `[2pt]` 内部一律不动

范数双竖线要用 `\lVert` / `\rVert` 写（`\|` 不进配对表，删了 `\left` 就补不回来）：

```latex
$\lVert f_n-f_m\rVert_2^2\le\frac1{\min\{n,m\}}\to0$
```

开关在 `mathfix.js` 顶部：`AUTO_DELIM`、`AUTO_BAR`、`ACCENT_WIDE`、`GREEK_VAR`、`ARROW_RENAME`、`BRACE_LT`。改完重开 Anki 生效（媒体由插件在配置打开时重写）。

算法与 `~/.crossnote/parser.js`（VSCode 预览侧）、`wenje-codes\tools\auto_typesetting.py`（qmd/tex/tsv 离线侧）同源，改一处要同步另外两处。

## 粘贴纯文本（`paste_plain.py`）

字段粘贴挂了 `editor_will_process_mime`：剪贴板里只有文字和着色 HTML、没有图片或链接时，只取纯文本写进字段，剥掉从 VSCode 复制带过来的 `<span style="color:…">` 着色；图片、本地链接、文件粘贴原样放行。

## 测试

`tests/` 下是脚本；本机跑需要 Anki 自带的那份 Python（`D:\Anki\app_packages` 是 cp313 编译的，用 3.13 解释器）。