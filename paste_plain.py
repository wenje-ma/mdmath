from __future__ import annotations

# 粘贴钩子: 字段粘贴时剥掉从 VSCode 带过来的富文本着色.
# VSCode 复制时剪贴板同时放纯文本和一段带主题配色的 HTML(<span style="color:…">),
# 默认编辑器优先取 HTML 写进字段, 着色 span 一直留到卡面.
# 这里在 editor_will_process_mime 上把"只有文字+着色 HTML、没有图片/链接"的
# 剪贴板替换成只含纯文本的 QMimeData, 其余内容(图片、本地链接、文件)原样放行.


def _strip_rich_html(mime, editor, internal, extended, drop_event):
  try:
    if mime.hasImage() or mime.hasUrls():
      return mime
    if mime.hasHtml() and mime.hasText():
      from PyQt6.QtCore import QMimeData
      plain = QMimeData()
      plain.setText(mime.text())
      return plain
  except Exception:
    pass
  return mime


def init():
  from aqt import gui_hooks
  hook = getattr(gui_hooks, "editor_will_process_mime", None)
  if hook is not None:
    hook.append(_strip_rich_html)
