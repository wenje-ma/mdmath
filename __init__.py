from __future__ import annotations
import os
import re
from aqt import mw,gui_hooks
from aqt.utils import showWarning
from .templates import BACK_TEMPLATE,FRONT_TEMPLATE,MEDIA_PREFIX
from . import paste_plain, editor_css

NOTETYPE_NAME="mdmath"
ADDON_DIR=os.path.dirname(__file__)
ASSET_DIR=os.path.join(ADDON_DIR,"assets")
FONTS_DIR=os.path.join(ASSET_DIR,"fonts")

def _media_copies():
  items=[
("katex.min.js",os.path.join(ASSET_DIR,"katex.min.js")),
("katex.min.css",os.path.join(ASSET_DIR,"katex.min.css")),
("auto-render.min.js",os.path.join(ASSET_DIR,"auto-render.min.js")),
("marked.min.js",os.path.join(ASSET_DIR,"marked.min.js")),
("style.css",os.path.join(ASSET_DIR,"style.css")),
("mathfix.js",os.path.join(ASSET_DIR,"mathfix.js")),
]
  out=[(MEDIA_PREFIX+name,path) for name,path in items]
  if os.path.isdir(FONTS_DIR):
    for fn in sorted(os.listdir(FONTS_DIR)):
      out.append((MEDIA_PREFIX+"font_"+fn,os.path.join(FONTS_DIR,fn)))
  return out

def _write_media(mm,media_name,data):
  mm.write_data(media_name,data)
  path=os.path.join(mm.dir(),media_name)
  with open(path,"wb") as f:
    f.write(data)

def _media_hash(data):
  import hashlib
  return hashlib.md5(data).hexdigest()

def _inject_media():
  mm=mw.col.media
  for media_name,local in _media_copies():
    if not os.path.isfile(local):
      continue
    if media_name.startswith(MEDIA_PREFIX+"font_") and mm.have(media_name):
      continue
    with open(local,"rb") as f:
      data=f.read()
    if media_name==MEDIA_PREFIX+"katex.min.css":
      text=data.decode("utf-8")
      text=re.sub(r"url\(fonts/([^)]+)\)","url("+MEDIA_PREFIX+r"font_\1)",text)
      data=text.encode("utf-8")
    # 按哈希比对: 本地文件改过就覆盖媒体旧版, 没动就跳过
    old=mm.dir() and os.path.join(mm.dir(),media_name)
    if os.path.isfile(old):
      with open(old,"rb") as f:
        if _media_hash(f.read())==_media_hash(data):
          continue
    _write_media(mm,media_name,data)

def _ensure_notetype():
  mm=mw.col.models
  nt=mm.by_name(NOTETYPE_NAME)
  if nt is None:
    nt=mm.new(NOTETYPE_NAME)
    nt["flds"]=[mm.new_field("Front"),mm.new_field("Back")]
    t=mm.new_template("Card 1")
    t["qfmt"]=FRONT_TEMPLATE
    t["afmt"]=BACK_TEMPLATE
    nt["tmpls"]=[t]
    mm.add(nt)
    return
  changed=False
  existing=[f["name"] for f in nt["flds"]]
  for fname in("Front","Back"):
    if fname not in existing:
      nt["flds"].append(mm.new_field(fname))
      changed=True
  if not nt["tmpls"]:
    t=mm.new_template("Card 1")
    t["qfmt"]=FRONT_TEMPLATE
    t["afmt"]=BACK_TEMPLATE
    nt["tmpls"]=[t]
    changed=True
  else:
    t0=nt["tmpls"][0]
    if t0.get("qfmt")!=FRONT_TEMPLATE:
      t0["qfmt"]=FRONT_TEMPLATE
      changed=True
    if t0.get("afmt")!=BACK_TEMPLATE:
      t0["afmt"]=BACK_TEMPLATE
      changed=True
  if changed:
    mm.update(nt)

def _on_profile_loaded():
  try:
    _inject_media()
    _ensure_notetype()
  except Exception as e:
    showWarning("mdmath init failed: %s"%e)

def _maybe_init():
  if getattr(mw,"col",None) is not None:
    _on_profile_loaded()

gui_hooks.profile_did_open.append(_on_profile_loaded)
_maybe_init()
paste_plain.init()
editor_css.init()