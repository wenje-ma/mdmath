from __future__ import annotations

# 编辑器字段框字号: 卡片面走 assets/style.css. 字段录入框是 Anki 原生 SvelteKit
# 编辑器, 真正的可编辑区 <anki-editable> 住在组件的 shadow DOM 里, 主文档 head
# 注入的普通 CSS 穿不进 shadow; 且字段自带字体把字号顶到了默认值. 这里在编辑器
# webview 里同时往主文档和每个含 anki-editable 的 shadowRoot 注入幂等 <style>,
# 把字段可编辑区字号钉到 18px, 与卡片面一致. 只作用编辑器 webview, 不影响卡片面.

_EDITOR_FONT_JS = """
(function(){
  var css='anki-editable,anki-editable [contenteditable="true"],anki-editable p,anki-editable div,anki-editable span,anki-editable li{font-size:18px !important;}';
  var MAIN_ID='mdmath-editor-font-main';
  var SHADOW_ID='mdmath-editor-font-shadow';
  function injectInto(root){
    var ed=root.querySelector('anki-editable');
    if(ed && !root.getElementById(SHADOW_ID)){
      var s=document.createElement('style');
      s.id=SHADOW_ID;
      s.textContent=css;
      root.appendChild(s);
    }
    root.querySelectorAll('*').forEach(function(h){
      if(h.shadowRoot){ injectInto(h.shadowRoot); }
    });
  }
  var ms=document.getElementById(MAIN_ID);
  if(!ms){
    ms=document.createElement('style');
    ms.id=MAIN_ID;
    ms.textContent=css;
    (document.head||document.documentElement).appendChild(ms);
  }
  injectInto(document);
})();
"""

# 钩子回调时 Svelte 字段组件(含 shadow DOM)可能还没挂载完, 主文档遍历找不到
# anki-editable. 除立即注入外, 排几个延迟定时器重复注入, 覆盖组件挂载窗口;
# JS 本身幂等, 重复执行不会叠加.
_RETRY_DELAYS = (150, 500, 1200)


def _eval_repeatedly(web):
    try:
        from aqt import mw
        web.eval(_EDITOR_FONT_JS)
        for delay in _RETRY_DELAYS:
            mw.progress.timer(delay, lambda w=web: w.eval(_EDITOR_FONT_JS), repeat=False)
    except Exception:
        pass


def _inject(arg):
    try:
        web = getattr(arg, "web", None)
        if web is None:
            web = arg
        if hasattr(web, "eval"):
            _eval_repeatedly(web)
    except Exception:
        pass


def _init_webview(arg):
    try:
        if hasattr(arg, "eval"):
            _eval_repeatedly(arg)
    except Exception:
        pass


def init():
    from aqt import gui_hooks
    hook = getattr(gui_hooks, "editor_did_load_note", None)
    if hook is not None:
        hook.append(_inject)
    init_hook = getattr(gui_hooks, "editor_web_view_did_init", None)
    if init_hook is not None:
        init_hook.append(_init_webview)
