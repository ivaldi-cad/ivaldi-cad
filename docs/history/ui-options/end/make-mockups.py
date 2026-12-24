import os
OUT='/home/user/gerarden-cad/docs/ui-options/end'
S=64  # px per inch
def sketch(cx, cy, hint=True, ghost=False):
    """The plate sketch: 4 x 4, corner radius 1/4, four 3/8 holes 1/2 from edges, a 1-1/2 x 3/8 slot in the middle."""
    w=4*S; x0=cx-w/2; y0=cy-w/2; r=S/4
    o=[f'<rect x="{x0}" y="{y0}" width="{w}" height="{w}" rx="{r}" class="sk"/>']
    for hx,hy in [(.5,.5),(3.5,.5),(.5,3.5),(3.5,3.5)]:
        cls='sk live' if ghost or (hx,hy)==(3.5,3.5) else 'sk'
        o.append(f'<circle cx="{x0+hx*S}" cy="{y0+hy*S}" r="{3/16*S}" class="{cls}"/>')
        o.append(f'<path d="M{x0+hx*S-6} {y0+hy*S}h12M{x0+hx*S} {y0+hy*S-6}v12" class="cl"/>')
    sl=1.5*S; sh=3/8*S
    o.append(f'<rect x="{cx-sl/2}" y="{cy-sh/2}" width="{sl}" height="{sh}" rx="{sh/2}" class="{'sk live' if ghost else 'sk'}"/>')
    # dimensions
    def dimh(xa,xb,y,t):
        return (f'<path d="M{xa} {y}H{xb}" class="dm" marker-start="url(#ar)" marker-end="url(#ar)"/>'
                f'<rect x="{(xa+xb)/2-30}" y="{y-11}" width="60" height="22" rx="4" class="dl"/><text x="{(xa+xb)/2}" y="{y+5}" class="dt">{t}</text>')
    def dimv(x,ya,yb,t):
        return (f'<path d="M{x} {ya}V{yb}" class="dm" marker-start="url(#ar)" marker-end="url(#ar)"/>'
                f'<rect x="{x-30}" y="{(ya+yb)/2-11}" width="60" height="22" rx="4" class="dl"/><text x="{x}" y="{(ya+yb)/2+5}" class="dt">{t}</text>')
    o.append(f'<path d="M{x0} {y0-8}V{y0-46}M{x0+w} {y0-8}V{y0-46}M{x0-8} {y0}H{x0-46}M{x0-8} {y0+w}H{x0-46}" class="ext"/>')
    o.append(dimh(x0,x0+w,y0-36,'4'))
    o.append(dimv(x0-36,y0,y0+w,'4'))
    o.append(f'<path d="M{x0} {y0+w+8}V{y0+w+40}M{x0+.5*S} {y0+w+8}V{y0+w+40}" class="ext"/><path d="M{x0} {y0+w+30}H{x0+.5*S}" class="dm" marker-start="url(#ar)" marker-end="url(#ar)"/>'
             f'<rect x="{x0+.5*S+10}" y="{y0+w+19}" width="46" height="22" rx="4" class="dl"/><text x="{x0+.5*S+33}" y="{y0+w+35}" class="dt">1/2</text>')
    o.append(dimh(cx-sl/2,cx+sl/2,cy+42,'1-1/2'))
    o.append(f'<text x="{x0+.5*S+20}" y="{y0+.5*S-14}" class="nt">4x &#8960; 3/8</text>')
    o.append(f'<text x="{x0+w-14}" y="{y0+12}" class="nt">R 1/4</text>')
    # locks
    for lx,ly,g in [(x0+w/2,y0-6,'='),(x0-6,y0+w/2,'&#8869;'),(cx,cy-20,'&#8853;')]:
        o.append(f'<g class="lk"><rect x="{lx-9}" y="{ly-9}" width="18" height="18" rx="3"/><text x="{lx}" y="{ly+4}">{g}</text></g>')
    if hint:
        hx=x0+3.5*S; hy=y0+3.5*S
        o.append(f'<g class="typ"><rect x="{hx+20}" y="{hy+14}" width="104" height="30" rx="5"/><text x="{hx+30}" y="{hy+34}">&#8960; 3/8|</text></g>')
    return ''.join(o)

DEFS='<defs><marker id="ar" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1L9 5L0 9z" fill="#8fd9f0"/></marker></defs>'
BASE='''
:root{--bg:#14191e;--panel:#1b2229;--panel2:#212a32;--line:#2c3740;--ink:#e6edf2;--muted:#8c9aa6;--blue:#15B0DE;--deep:#0B7FA3;--good:#7ed38a;--sk:#e6edf2;
--disp:"IBM Plex Sans Condensed","Roboto Condensed","Arial Narrow",sans-serif;--mono:"IBM Plex Mono","DejaVu Sans Mono",monospace}
*{box-sizing:border-box}body{margin:0;width:1600px;height:950px;background:var(--bg);color:var(--ink);font:13px/1.35 "Inter","Segoe UI",system-ui,sans-serif;overflow:hidden}
.sk{fill:none;stroke:var(--sk);stroke-width:2}.sk.live{stroke:var(--blue);stroke-dasharray:5 4}.cl{stroke:#8c9aa6;stroke-width:1}
.dm{stroke:#8fd9f0;stroke-width:1.2}.ext{stroke:#8fd9f055;stroke-width:1}.dl{fill:#0f1418;stroke:#8fd9f0}
.dt{fill:#e6edf2;font:600 13px var(--mono);text-anchor:middle}.nt{fill:#8fd9f0;font:12px var(--mono)}
.lk rect{fill:#12303c;stroke:var(--blue)}.lk text{fill:var(--blue);font:700 12px var(--mono);text-anchor:middle}
.typ rect{fill:#0f1418;stroke:var(--blue);stroke-width:1.5}.typ text{fill:#fff;font:600 14px var(--mono)}
.stage{position:absolute;overflow:hidden;background:radial-gradient(circle at 50% 45%,#2a333b,#12181d 80%)}
.stage .grid{position:absolute;inset:0;background-image:linear-gradient(#ffffff0c 1px,transparent 1px),linear-gradient(90deg,#ffffff0c 1px,transparent 1px);background-size:16px 16px}
.stage .grid2{position:absolute;inset:0;background-image:linear-gradient(#ffffff14 1px,transparent 1px),linear-gradient(90deg,#ffffff14 1px,transparent 1px);background-size:64px 64px}
.stage svg.k{position:absolute;inset:0}
.tag{position:absolute;font:600 11px var(--disp);letter-spacing:.1em;color:var(--muted);text-transform:uppercase}
.brand{display:flex;align-items:center;gap:8px;font:600 16px/1 var(--disp);letter-spacing:.08em}
.brand b{font:500 12px var(--mono);color:var(--blue);border-left:1.5px solid var(--blue);padding-left:6px}
.pill{font:600 11.5px var(--disp);letter-spacing:.05em;text-transform:uppercase;padding:4px 9px;border-radius:20px;background:#18321d;color:var(--good)}
.save{background:var(--blue);color:#06222c;border-radius:5px;padding:6px 14px;font:600 12px var(--disp);letter-spacing:.05em;text-transform:uppercase}
.mode{background:#12303c;color:var(--blue);border:1px solid var(--blue);border-radius:5px;padding:4px 10px;font:600 11.5px var(--disp);letter-spacing:.06em;text-transform:uppercase}
h3{margin:0;padding:10px 14px;font:600 10.5px var(--disp);letter-spacing:.14em;color:var(--muted);text-transform:uppercase;border-bottom:1px solid var(--line);display:flex;justify-content:space-between}
.f{display:flex;align-items:center;justify-content:space-between;padding:6px 14px}.f span{color:#c7d1d8}
.in{min-width:150px;background:var(--panel2);border:1px solid var(--line);border-radius:4px;padding:5px 8px;font:12.5px var(--mono);color:var(--ink);white-space:nowrap}
.in.on{border-color:var(--blue)}
.seg{display:flex;gap:4px;padding:6px 14px}.seg span{flex:1;text-align:center;padding:8px 4px;border:1px solid var(--line);border-radius:5px;font-size:12px;color:#c7d1d8;background:var(--panel2)}
.seg .on{border-color:var(--blue);color:var(--ink);background:#12303c}
.okline{margin:8px 14px;padding:8px 10px;border-radius:5px;background:#18321d;color:var(--good);font-size:12px}
.ico{width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:1.6}
.preview{position:absolute;width:200px;height:150px;border:1px solid var(--line);border-radius:6px;background:#0f1418cc}
.preview span{position:absolute;left:8px;top:6px;font:600 10px var(--disp);letter-spacing:.12em;color:var(--muted);text-transform:uppercase}
'''
ICONS={
'line':'<path d="M4 20L20 4"/><circle cx="4" cy="20" r="1.6"/><circle cx="20" cy="4" r="1.6"/>',
'rect':'<rect x="4" y="6" width="16" height="12"/>','circle':'<circle cx="12" cy="12" r="8"/><path d="M12 12h8"/>',
'arc':'<path d="M4 18a10 10 0 0116 -10"/>','slot':'<rect x="3" y="9" width="18" height="6" rx="3"/>','spline':'<path d="M3 17c4-12 8 8 18-8"/>',
'trim':'<path d="M6 4l12 16M18 4L6 20"/>','offset':'<rect x="4" y="4" width="16" height="16"/><rect x="8" y="8" width="8" height="8"/>',
'project':'<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>','lock':'<rect x="5" y="11" width="14" height="9"/><path d="M8 11V8a4 4 0 018 0v3"/>',
'dim':'<path d="M4 8v8M20 8v8M4 12h16"/>','plate':'<path d="M3 9l9-5 9 5-9 5z"/><path d="M3 9v3l9 5 9-5V9"/>',
'member':'<rect x="3" y="9" width="18" height="6"/><rect x="5" y="11" width="14" height="2"/>','extrude':'<rect x="5" y="12" width="14" height="8"/><path d="M12 10V3M9 6l3-3 3 3"/>',
'revolve':'<path d="M12 3v18"/><path d="M12 6c6 0 6 12 0 12"/>','sweep':'<path d="M4 18c6 0 6-12 16-12"/><circle cx="4" cy="18" r="2"/>','loft':'<rect x="4" y="15" width="10" height="5"/><rect x="10" y="4" width="10" height="5"/><path d="M4 15l6-6M14 20l6-11"/>',
'fillet':'<path d="M4 20V10a6 6 0 016-6h10"/>','chamfer':'<path d="M4 20V10l6-6h10"/>','shell':'<rect x="4" y="4" width="16" height="16"/><rect x="7" y="7" width="10" height="10"/>',
'hole':'<circle cx="12" cy="12" r="4"/><rect x="4" y="4" width="16" height="16"/>','combine':'<rect x="4" y="4" width="11" height="11"/><rect x="9" y="9" width="11" height="11"/>',
'pattern':'<rect x="3" y="3" width="6" height="6"/><rect x="15" y="3" width="6" height="6"/><rect x="3" y="15" width="6" height="6"/><rect x="15" y="15" width="6" height="6"/>',
'mirror':'<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M4 7l5 5-5 5zM20 7l-5 5 5 5z"/>','flange':'<path d="M4 20V8h10l6-4"/>','bend':'<path d="M4 20V12a6 6 0 016-6h10"/>',
'unfold':'<path d="M3 14h18M3 14l5-6M21 14l-5-6"/>','surface':'<path d="M3 16c5-8 13 4 18-4M3 16l3 4h15l-3-4"/>','measure':'<path d="M4 20L20 4M4 20v-5M4 20h5M20 4v5M20 4h-5"/>',
'section':'<rect x="4" y="4" width="16" height="16"/><path d="M4 12h16" stroke-dasharray="2 2"/>','check':'<path d="M4 12l5 5L20 6"/>','cut':'<path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
'draw':'<path d="M4 4h16v16H4z"/><path d="M8 4v16M4 9h4"/>','laser':'<path d="M12 3v8M8 21l4-10 4 10"/>','render':'<rect x="3" y="6" width="18" height="13" rx="2"/><circle cx="12" cy="12.5" r="3.5"/>',
'ok':'<path d="M5 12l5 5L19 7"/>','x':'<path d="M6 6l12 12M18 6L6 18"/>','tmpl':'<rect x="4" y="4" width="16" height="16"/><path d="M4 10h16M10 10v10"/>',
'sketch':'<path d="M4 20l4-1 11-11-3-3L5 16z"/>','spark':'<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>','eye':'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
}
def ic(n,cls='ico'): return f'<svg class="{cls}" viewBox="0 0 24 24">{ICONS[n]}</svg>'
MARK='<svg width="22" height="22" viewBox="0 0 26 26" fill="none" stroke="#e6edf2" stroke-width="1.8"><path d="M3 8V3h5M23 8V3h-5M3 18v5h5M23 18v5h-5"/><path d="M9 7h8M13 7v12M9 19h8" stroke="#15B0DE"/></svg>'
def preview(left,top):
    # iso of a 4x4x0.12 plate with holes
    return (f'<div class="preview" style="left:{left}px;top:{top}px"><span>Preview, 11 ga</span><svg viewBox="0 0 200 150" style="position:absolute;inset:0">'
     '<path d="M100 40L170 75L100 110L30 75Z" fill="#5d646b" stroke="#9aa3ab"/><path d="M30 75v6l70 35v-6zM170 75v6l-70 35v-6z" fill="#3d4247" stroke="#9aa3ab"/>'
     '<ellipse cx="100" cy="50" rx="6" ry="3" fill="#0f1418"/><ellipse cx="45" cy="75" rx="6" ry="3" fill="#0f1418"/><ellipse cx="155" cy="75" rx="6" ry="3" fill="#0f1418"/><ellipse cx="100" cy="100" rx="6" ry="3" fill="#0f1418"/>'
     '<path d="M86 68l28 14" stroke="#0f1418" stroke-width="7" stroke-linecap="round"/></svg></div>')

def page(name, css, body):
    open(os.path.join(OUT,name+'.html'),'w').write(f'<!DOCTYPE html><html><head><meta charset="utf-8"><style>{BASE}{css}</style></head><body>{body}</body></html>')

# ---------- A: Ribbon ----------
cssA='''
.top{position:absolute;left:0;right:0;top:0;height:38px;display:flex;align-items:center;gap:14px;padding:0 14px;background:#0f1418;border-bottom:1px solid var(--line)}
.crumb{font:12.5px var(--mono);color:var(--muted)}.crumb em{color:var(--ink);font-style:normal}.sp{flex:1}
.tabs{position:absolute;left:0;right:0;top:38px;height:30px;display:flex;align-items:flex-end;gap:2px;padding:0 10px;background:#0f1418}
.tabs span{padding:6px 14px;font:600 11px var(--disp);letter-spacing:.08em;text-transform:uppercase;color:var(--muted);border-radius:5px 5px 0 0}
.tabs .on{background:var(--panel);color:var(--ink)}.tabs .ctx{background:#12303c;color:var(--blue)}
.ribbon{position:absolute;left:0;right:0;top:68px;height:78px;display:flex;background:#12303c;border-bottom:1px solid var(--line);padding:6px 8px 0}
.grp{display:flex;flex-direction:column;padding:0 8px;border-right:1px solid #1e4a5a}
.tools{display:flex;gap:1px}.t{width:54px;height:46px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border-radius:5px;color:var(--ink);font-size:10.5px}
.t.on{background:var(--blue);color:#06222c}.t.fin{background:var(--good);color:#0b2410}
.grp label{font:600 9.5px var(--disp);letter-spacing:.14em;color:#8fd9f0;text-align:center;padding:3px 0 5px;text-transform:uppercase}
.left{position:absolute;left:0;top:146px;bottom:64px;width:260px;background:var(--panel);border-right:1px solid var(--line)}
.row{display:flex;align-items:center;gap:7px;padding:5px 12px;font-size:13px;color:#c7d1d8}.row .n{margin-left:auto;font:11.5px var(--mono);color:var(--muted)}
.row.sel{background:#12303c;box-shadow:inset 2px 0 var(--blue);color:var(--ink)}.row.k{padding-left:30px}
.row .ico{width:15px;height:15px}
.right{position:absolute;right:0;top:146px;bottom:64px;width:320px;background:var(--panel);border-left:1px solid var(--line)}
.tl{position:absolute;left:0;right:0;bottom:0;height:64px;background:var(--panel);border-top:1px solid var(--line);display:flex;align-items:center;gap:6px;padding:0 14px}
.tl .lab{font:600 10px var(--disp);letter-spacing:.14em;color:var(--muted);text-transform:uppercase;margin-right:8px}
.fe{width:36px;height:36px;border-radius:6px;border:1px solid var(--line);display:flex;align-items:center;justify-content:center;color:#c7d1d8;background:var(--panel2)}
.fe.on{border-color:var(--blue);color:var(--blue);background:#12303c}.fe .ico{width:18px;height:18px}
.marker{width:4px;height:42px;background:var(--blue);border-radius:2px;margin:0 6px}
.ghost{opacity:.35}
.vers{margin-left:auto;display:flex;gap:6px;align-items:center;font:12px var(--mono);color:var(--muted)}
.vers b{color:var(--ink);border:1px solid var(--blue);border-radius:4px;padding:4px 8px;font-weight:500}
.vers i{font-style:normal;border:1px solid var(--line);border-radius:4px;padding:4px 8px}
'''
rib=lambda items: ''.join(f'<div class="t{" on" if o else ""}">{ic(k)}{w}</div>' for k,w,o in items)
bodyA=f'''
<div class="top"><div class="brand">{MARK}IVALDI<b>CAD</b></div><div class="crumb">Shop parts &rsaquo; <em>Leg mounting plate</em></div><span class="mode">Sketch on Top</span><div class="sp"></div>
<span class="pill">&#10003; Every check passes</span><span class="save">Save version</span></div>
<div class="tabs"><span>Design</span><span>Sheet metal</span><span>Surface</span><span>Inspect</span><span>Shop</span><span>Present</span><span class="ctx">Sketch</span></div>
<div class="ribbon">
 <div class="grp"><div class="tools">{rib([("line","Line",0),("rect","Rectangle",0),("circle","Circle",1),("arc","Arc",0),("slot","Slot",0),("spline","Spline",0)])}</div><label>Draw</label></div>
 <div class="grp"><div class="tools">{rib([("trim","Trim",0),("offset","Offset",0),("project","Project",0),("mirror","Mirror",0),("pattern","Pattern",0)])}</div><label>Change</label></div>
 <div class="grp"><div class="tools">{rib([("dim","Size",0),("lock","Locks",0)])}</div><label>Size and lock</label></div>
 <div class="grp"><div class="tools">{rib([("plate","Plate",0),("member","Member",0),("extrude","Extrude",0)])}</div><label>Make a part</label></div>
 <div class="grp" style="border:0"><div class="tools"><div class="t fin">{ic("ok")}Finish</div><div class="t">{ic("x")}Cancel</div></div><label>Sketch</label></div>
</div>
<div class="left"><h3>Browser <span>1 part</span></h3>
 <div class="row" style="font-weight:600;color:var(--ink)">Leg mounting plate</div>
 <div class="row">{ic("eye")}Origin, Front, Top, Side</div>
 <div class="row">{ic("eye")}Sketches<span class="n">1</span></div>
 <div class="row k sel">{ic("sketch")}Plate outline<span class="n">editing</span></div>
 <div class="row">{ic("eye")}Parts<span class="n">0</span></div>
 <h3 style="margin-top:12px;border-top:1px solid var(--line)">Sketch <span style="color:var(--blue)">1 size to go</span></h3>
 <div class="row">Outline, 4 x 4<span class="n" style="color:var(--good)">sized</span></div>
 <div class="row">Corners R 1/4<span class="n" style="color:var(--good)">sized</span></div>
 <div class="row">3 holes, 3/8<span class="n" style="color:var(--good)">sized</span></div>
 <div class="row" style="color:var(--blue)">Hole 4, placing<span class="n" style="color:var(--blue)">typing</span></div>
 <div class="row">Slot 1-1/2 x 3/8, centred<span class="n" style="color:var(--good)">sized</span></div>
</div>
<div class="stage" style="left:260px;right:320px;top:146px;bottom:64px"><div class="grid"></div><div class="grid2"></div>
 <svg class="k" viewBox="0 0 1020 740">{DEFS}{sketch(500,360)}</svg>
 {preview(800,560)}<span class="tag" style="left:16px;bottom:14px">A &middot; Ribbon</span>
 <span class="tag" style="left:16px;top:14px;color:#8fd9f0">Circle: click a centre, type the size</span></div>
<div class="right"><h3>Make it a part</h3>
 <div class="seg"><span class="on">Plate</span><span>Member</span><span>Solid</span></div>
 <div class="f"><span>Stock</span><div class="in on">11 ga steel &#9662;</div></div>
 <div class="f"><span>Thickness</span><div class="in">0.1196 (11 ga)</div></div>
 <div class="f"><span>Goes to</span><div class="in">Laser DXF</div></div>
 <div class="f"><span>Name</span><div class="in">Leg mounting plate</div></div>
 <div class="f"><span>Qty</span><div class="in">4</div></div>
 <h3 style="margin-top:10px;border-top:1px solid var(--line)">Circle</h3>
 <div class="f"><span>Size</span><div class="in on">&#8960; 3/8</div></div>
 <div class="f"><span>From the right</span><div class="in">1/2</div></div>
 <div class="f"><span>From the back</span><div class="in">1/2</div></div>
 <div class="okline">Same size as the other holes: lock them equal?</div>
</div>
<div class="tl"><span class="lab">Timeline</span>
 <div class="fe">{ic("sketch")}</div><div class="marker"></div><div class="fe ghost">{ic("plate")}</div>
 <div class="vers">Versions <i>v1</i><b>unsaved</b> <i style="border-color:transparent">What changed</i></div></div>
'''
page('a-ribbon',cssA,bodyA)

# ---------- B: Ask and type ----------
cssB='''
.top{position:absolute;left:0;right:0;top:0;height:46px;display:flex;align-items:center;gap:14px;padding:0 14px;background:#0f1418;border-bottom:1px solid var(--line)}
.crumb{font:12.5px var(--mono);color:var(--muted)}.crumb em{color:var(--ink);font-style:normal}.sp{flex:1}
.rail{position:absolute;left:0;top:46px;bottom:0;width:56px;background:var(--panel);border-right:1px solid var(--line);display:flex;flex-direction:column;align-items:center;padding-top:8px;gap:3px}
.rail div{width:42px;height:40px;border-radius:7px;display:flex;align-items:center;justify-content:center;color:#c7d1d8}.rail .on{background:#12303c;color:var(--blue)}
.rail hr{width:30px;border:0;border-top:1px solid var(--line);margin:4px 0}
.cmd{position:absolute;left:276px;right:420px;bottom:20px;background:#0f1418f2;border:1px solid var(--blue);border-radius:10px;box-shadow:0 10px 30px #0008,0 0 0 4px #15b0de1f}
.cmd .q{display:flex;align-items:center;gap:10px;padding:12px 14px;font:15px var(--mono)}.cmd .q .ico{color:var(--blue)}
.cmd .q em{font-style:normal;color:#fff}.cmd .q kbd{margin-left:auto;font:11px var(--mono);color:var(--muted);border:1px solid var(--line);border-radius:3px;padding:2px 6px}
.sug{border-top:1px solid var(--line);padding:6px}
.sug div{display:flex;align-items:center;gap:10px;padding:7px 10px;border-radius:6px;font-size:13px;color:#c7d1d8}.sug div .ico{width:17px;height:17px}
.sug .on{background:#12303c;color:var(--ink)}.sug small{margin-left:auto;font:11px var(--mono);color:var(--muted)}
.ai{position:absolute;right:0;top:46px;bottom:0;width:400px;background:var(--panel);border-left:1px solid var(--line);display:flex;flex-direction:column}
.msg{margin:10px 14px 0;padding:10px 12px;border-radius:8px;font-size:13px;line-height:1.45}
.me{background:#12303c;align-self:flex-end;max-width:300px;margin-left:auto}
.ivy{background:var(--panel2);border:1px solid var(--line)}
.ivy b{color:var(--blue);font:600 11px var(--disp);letter-spacing:.1em;text-transform:uppercase;display:block;margin-bottom:4px}
.step{display:flex;gap:8px;align-items:center;padding:3px 0;font:12px var(--mono);color:#c7d1d8}.step i{width:16px;height:16px;border-radius:50%;background:#18321d;color:var(--good);font:700 10px/16px var(--mono);text-align:center;font-style:normal}
.btns{display:flex;gap:6px;margin-top:8px}.btns span{padding:6px 10px;border-radius:5px;border:1px solid var(--line);font-size:12px}.btns .ok{background:var(--blue);color:#06222c;border-color:var(--blue);font-weight:600}
.tlb{position:absolute;left:56px;right:400px;top:46px;height:40px;display:flex;align-items:center;gap:8px;padding:0 14px;background:#1b2229cc;border-bottom:1px solid var(--line);font:12px var(--mono);color:var(--muted)}
.tlb span{border:1px solid var(--line);border-radius:4px;padding:3px 8px}.tlb .on{border-color:var(--blue);color:var(--ink)}
'''
bodyB=f'''
<div class="top"><div class="brand">{MARK}IVALDI<b>CAD</b></div><div class="crumb">Shop parts &rsaquo; <em>Leg mounting plate</em></div><span class="mode">Sketch on Top</span><div class="sp"></div>
<span class="pill">&#10003; Every check passes</span><span class="save">Save version</span></div>
<div class="rail">
 <div class="on">{ic("sketch")}</div><div>{ic("extrude")}</div><div>{ic("plate")}</div><div>{ic("member")}</div><div>{ic("fillet")}</div><hr>
 <div>{ic("bend")}</div><div>{ic("surface")}</div><hr><div>{ic("measure")}</div><div>{ic("check")}</div><hr><div>{ic("cut")}</div><div>{ic("render")}</div></div>
<div class="tlb">Timeline <span class="on">Sketch: plate outline</span><span style="opacity:.45">Plate, 11 ga</span><span style="margin-left:auto">v1</span><span class="on">unsaved</span><span>What changed</span></div>
<div class="stage" style="left:56px;right:400px;top:86px;bottom:0"><div class="grid"></div><div class="grid2"></div>
 <svg class="k" viewBox="0 0 1144 864">{DEFS}{sketch(572,330,hint=False,ghost=True)}</svg>
 {preview(920,20)}<span class="tag" style="left:16px;top:14px">B &middot; Ask and type</span><span class="tag" style="left:16px;top:34px;color:#8fd9f0">Dashed: what Ivaldi will add if you say yes</span></div>
<div class="cmd"><div class="q">{ic("spark")}<em>4 holes 3/8, 1/2 in from the edges, and a slot in the middle</em><kbd>Enter</kbd></div>
 <div class="sug"><div class="on">{ic("hole")}Hole pattern: 4 x 3/8, 1/2 from each edge<small>H</small></div>
 <div>{ic("slot")}Slot: 1-1/2 x 3/8, centred<small>S</small></div>
 <div>{ic("plate")}Make it a plate: 11 ga steel, to the laser<small>P</small></div></div></div>
<div class="ai"><h3>Ivaldi <span>plain words in, real sizes out</span></h3>
 <div class="msg me">A 4 x 4 leg mounting plate, 11 ga, corners rounded 1/4</div>
 <div class="msg ivy"><b>Done</b>
  <div class="step"><i>&#10003;</i>Sketch on Top: square 4 x 4, centred</div>
  <div class="step"><i>&#10003;</i>Corners R 1/4, all four locked equal</div>
  <div class="step"><i>&#10003;</i>Stock set: 11 ga steel (0.1196)</div></div>
 <div class="msg me">4 holes 3/8, 1/2 in from the edges, and a slot in the middle</div>
 <div class="msg ivy"><b>Ready to add</b>
  <div class="step"><i>+</i>4 holes &#8960; 3/8, 1/2 from each edge</div>
  <div class="step"><i>+</i>Slot 1-1/2 x 3/8, centred both ways</div>
  The sketch is then fully sized. The laser file will show 5 cut-outs.
  <div class="btns"><span class="ok">Add them</span><span>Show me first</span><span>Change</span></div></div>
 <div style="flex:1"></div>
 <h3 style="border-top:1px solid var(--line)">Make it a part</h3>
 <div class="seg"><span class="on">Plate</span><span>Member</span><span>Solid</span></div>
 <div class="f"><span>Stock</span><div class="in on">11 ga steel &#9662;</div></div>
 <div class="f" style="margin-bottom:10px"><span>Qty</span><div class="in">4</div></div>
</div>
'''
page('b-ask',cssB,bodyB)

# ---------- C: Tools at hand ----------
cssC='''
.stage{inset:0}
.hud{position:absolute;display:flex;align-items:center;gap:12px;background:#1b2229e6;border:1px solid var(--line);border-radius:10px;padding:8px 12px;box-shadow:0 8px 24px #0006}
.crumb{font:12.5px var(--mono);color:var(--muted)}.crumb em{color:var(--ink);font-style:normal}
.ctx{position:absolute;display:flex;gap:2px;background:#1b2229f2;border:1px solid var(--blue);border-radius:10px;padding:5px;box-shadow:0 8px 24px #0008}
.ctx div{width:40px;height:38px;border-radius:7px;display:flex;align-items:center;justify-content:center;color:#c7d1d8}.ctx .on{background:var(--blue);color:#06222c}
.ctx hr{width:1px;border:0;background:var(--line);margin:4px 3px}
.radial{position:absolute;width:300px;height:300px}
.radial .c{position:absolute;left:125px;top:125px;width:50px;height:50px;border-radius:50%;background:#0f1418;border:1px solid var(--blue)}
.radial .o{position:absolute;width:128px;white-space:nowrap;padding:7px 9px;background:#1b2229f2;border:1px solid var(--line);border-radius:7px;font-size:12px;display:flex;gap:7px;align-items:center;color:#c7d1d8}
.radial .o .ico{width:16px;height:16px;color:var(--blue)}.radial .o.on{border-color:var(--blue);color:var(--ink);background:#12303c}
.card{position:absolute;background:#1b2229ee;border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 24px #0006;overflow:hidden}
.scrub{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;background:#1b2229e6;border:1px solid var(--line);border-radius:22px;padding:6px 14px;font:12px var(--mono);color:var(--muted)}
.scrub .bar{width:300px;height:4px;background:var(--line);border-radius:2px;position:relative}
.scrub .bar i{position:absolute;left:0;top:0;height:4px;width:62%;background:var(--blue);border-radius:2px}
.scrub .bar b{position:absolute;left:62%;top:-6px;width:4px;height:16px;background:#fff;border-radius:2px}
.dots{display:flex;gap:4px}.dots i{width:8px;height:8px;border-radius:50%;background:var(--muted)}.dots .on{background:var(--blue)}
'''
bodyC=f'''
<div class="stage"><div class="grid"></div><div class="grid2"></div>
 <svg class="k" viewBox="0 0 1600 950">{DEFS}{sketch(760,470)}</svg></div>
<div class="hud" style="left:16px;top:14px"><div class="brand">{MARK}IVALDI<b>CAD</b></div><div class="crumb">Shop parts &rsaquo; <em>Leg mounting plate</em></div><span class="mode">Sketch on Top</span></div>
<div class="hud" style="right:16px;top:14px"><span class="pill">&#10003; Every check passes</span><span class="save">Save version</span></div>
<div class="ctx" style="left:540px;top:208px">
 <div>{ic("line")}</div><div>{ic("rect")}</div><div class="on">{ic("circle")}</div><div>{ic("arc")}</div><div>{ic("slot")}</div><hr>
 <div>{ic("trim")}</div><div>{ic("offset")}</div><div>{ic("dim")}</div><div>{ic("lock")}</div><hr><div style="color:var(--good)">{ic("ok")}</div></div>
<div class="radial" style="left:1000px;top:520px"><div class="c"></div><svg style="position:absolute;left:146px;top:146px" width="22" height="26" viewBox="0 0 22 26"><path d="M2 2l16 10-7 2 4 8-3 2-4-8-6 5z" fill="#fff" stroke="#0f1418" stroke-width="1.5"/></svg><span style="position:absolute;left:100px;top:290px;width:110px;text-align:center;font:11px var(--mono);color:var(--muted)">right-click</span>
 <div class="o on" style="left:91px;top:40px">{ic("plate")}Make plate</div>
 <div class="o" style="left:182px;top:100px">{ic("member")}Make member</div>
 <div class="o" style="left:182px;top:160px">{ic("extrude")}Extrude</div>
 <div class="o" style="left:91px;top:222px">{ic("mirror")}Mirror</div>
 <div class="o" style="left:0px;top:160px">{ic("pattern")}Pattern</div>
 <div class="o" style="left:0px;top:100px">{ic("dim")}Size it</div></div>
<div class="card" style="left:16px;top:84px;width:230px"><h3>Parts <span>1</span></h3>
 <div class="f"><span>Leg mounting plate</span></div><div class="f" style="color:var(--blue)"><span style="color:var(--blue)">Plate outline</span><span style="font:11px var(--mono)">editing</span></div></div>
<div class="card" style="right:16px;top:84px;width:290px"><h3>Plate <span style="color:var(--blue)">from this sketch</span></h3>
 <div class="f"><span>Stock</span><div class="in on">11 ga steel &#9662;</div></div>
 <div class="f"><span>Goes to</span><div class="in">Laser DXF</div></div>
 <div class="f" style="padding-bottom:12px"><span>Qty</span><div class="in">4</div></div></div>
{preview(1384,250)}
<div class="scrub"><span>Timeline</span><div class="bar"><i></i><b></b></div><span style="color:var(--ink)">Sketch</span><div class="dots"><i></i><i class="on"></i></div><span>v1 &middot; unsaved</span></div>
<span class="tag" style="left:18px;bottom:22px">C &middot; Tools at hand</span>
'''
page('c-at-hand',cssC,bodyC)
