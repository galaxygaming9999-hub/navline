import re, json
src=open('app/src/lib/brand-marks.ts',encoding='utf-8').read()
marks={}
for m in re.finditer(r'"(\w+)": \{ title: "([^"]+)", hex: "(#[0-9A-Fa-f]{6})", path: "([^"]+)" \}', src):
    marks[m.group(1)]=(m.group(2),m.group(3),m.group(4))
def tile(t, size, x, y, radius=None):
    r = radius or round(size*0.24)
    if t=='WTI':
        bg='#2E2A24'
        inner='<div style="position:absolute;left:22%;top:22%;width:56%;height:56%"><svg viewBox="0 0 24 24" style="width:100%;height:100%;display:block"><path fill="#E8B04B" d="M12 2.5c-.3 0-.6.2-.8.5C8.6 7 5.5 11.4 5.5 15a6.5 6.5 0 0 0 13 0c0-3.6-3.1-8-5.7-12-.2-.3-.5-.5-.8-.5Z"/></svg></div>'
        return f'<div style="position:absolute;left:{x}px;top:{y}px;width:{size}px;height:{size}px;border-radius:{r}px;background:{bg};overflow:hidden">{inner}</div>'
    if t in marks:
        title,hexc,path=marks[t]
        fg = '#16213E' if t=='HOOD' else '#FFFFFF'
        inner=f'<div style="position:absolute;left:22%;top:22%;width:56%;height:56%"><svg viewBox="0 0 24 24" style="width:100%;height:100%;display:block"><path fill="{fg}" d="{path}"/></svg></div>'
        bg=hexc
    else:
        bg,label,fg={'XAU':('#B8892B','Au','#fff'),'XAG':('#8A94A3','Ag','#fff'),'NVTB':('#0B8F6A','T-bill','#fff'),'SPY':('#1F3A93','S&P','#fff'),'MSFT':('#0078D4','M','#fff')}[t]
        fs = round(size*(0.30 if len(label)>2 else 0.42))
        inner=f'<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:800 {fs}px \'Mona Wide\';color:{fg}">{label}</div>'
    if t=='WTI':
        bg='#2E2A24'
        inner='<div style="position:absolute;left:22%;top:22%;width:56%;height:56%"><svg viewBox="0 0 24 24" style="width:100%;height:100%;display:block"><path fill="#E8B04B" d="M12 2.5c-.3 0-.6.2-.8.5C8.6 7 5.5 11.4 5.5 15a6.5 6.5 0 0 0 13 0c0-3.6-3.1-8-5.7-12-.2-.3-.5-.5-.8-.5Z"/></svg></div>'
    return f'<div style="position:absolute;left:{x}px;top:{y}px;width:{size}px;height:{size}px;border-radius:{r}px;background:{bg};overflow:hidden">{inner}</div>'

HATCH="url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14'%3E%3Crect width='14' height='14' fill='%23FF7A6E' fill-opacity='0.14'/%3E%3Cpath d='M-2 16 L16 -2 M-2 2 L2 -2 M12 16 L16 12' stroke='%23FF7A6E' stroke-width='2.4'/%3E%3C/svg%3E\")"
LOGO='''<div class="logo" style="left:60px;top:56px"><div style="width:44px;height:44px;position:relative"><svg viewBox="0 0 32 32" style="width:100%;height:100%;display:block"><rect width="32" height="32" rx="8" fill="FILL"/><path d="M6 20h7l3-8 3 12 3-6h4" stroke="STROKE" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></div><span style="color:TEXT">Navline</span></div>'''
def logo(dark): return LOGO.replace('FILL','#FFFFFF' if dark else '#111A33').replace('STROKE','#0F1730' if dark else '#FFFFFF').replace('TEXT','#E7ECF7' if dark else '#111A33')

# ---------- slide 1: the price that stops ----------
days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
X0,X1=60,1020; dw=(X1-X0)/7
s1_days=''.join(f'<div class="day" style="left:{X0+i*dw:.0f}px;width:{dw:.0f}px;top:300px">{d}</div>' for i,d in enumerate(days))
# weekday price line, Mon..Fri 4pm (index 4 + 16/24)
import random
random.seed(7)
pts=[];x=X0;y=700
end=X0+dw*(4+16/24)
while x<end:
    pts.append((x,y)); x+=14; y+=random.uniform(-34,34); y=max(470,min(800,y))
pts.append((end,pts[-1][1]))
ey=pts[-1][1]
path='M'+' L'.join(f'{a:.1f} {b:.1f}' for a,b in pts)
s1=f'''
<div class="slide dark" data-name="01-hook">
  {logo(True)}
  {s1_days}
  <div style="position:absolute;left:{X0+5*dw:.0f}px;top:350px;width:{2*dw:.0f}px;height:520px;border-radius:12px" class="hatch"></div>
  <div class="frozen" style="left:{X0+5*dw:.0f}px;top:560px;width:{2*dw:.0f}px">No price<br>until Monday</div>
  <div style="position:absolute;left:{X0:.0f}px;top:350px;width:{X1-X0}px;height:520px">
    <svg viewBox="{X0} 350 {X1-X0} 520" style="width:100%;height:100%;display:block">
      {''.join(f'<line x1="{X0+i*dw:.0f}" x2="{X0+i*dw:.0f}" y1="350" y2="870" stroke="#26304F" stroke-width="2"/>' for i in range(1,7))}
      <path d="{path}" fill="none" stroke="#3FD39B" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="{end:.1f}" cy="{ey:.1f}" r="13" fill="#0F1730" stroke="#FF7A6E" stroke-width="6"/>
    </svg>
  </div>
  {tile('TSLA',124,round(end)-128,round(ey)+130)}
  <div class="tag" style="left:{round(end)-72}px;top:{round(ey)+34}px">Fri 4:00 PM<br><b>last price</b></div>
  <h1 class="hl light" style="left:60px;top:900px;width:960px">At 4 PM on Friday, your Tesla shares stop having a price.</h1>
  <p class="sub light" style="left:60px;top:1188px;width:640px">Lending pools freeze until Monday.</p>
  <div class="swipe" style="right:60px;top:1206px">
    <span>Swipe</span>
    <div style="width:120px;height:40px;position:relative"><svg viewBox="0 0 120 40" style="width:100%;height:100%;display:block"><path d="M4 12 H64 L108 30" fill="none" stroke="#8EA8FF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="108" cy="30" r="7" fill="#8EA8FF"/></svg></div>
  </div>
</div>'''

# ---------- slide 2: the rejected price tag ----------
s2=f'''
<div class="slide paper" data-name="02-rule">
  {logo(False)}
  <div class="pricetag" style="left:170px;top:210px">
    <div style="position:absolute;left:-36px;top:50%;margin-top:-36px;width:72px;height:72px;border-radius:50%;background:#EEF1F6"></div>
    {tile('TSLA',120,96,92)}
    <div class="pt-name" style="left:252px;top:96px">Tesla</div>
    <div class="pt-code" style="left:252px;top:160px">mTSLA price feed</div>
    <div class="pt-price" style="left:96px;top:300px">$377.33</div>
    <div class="pt-row" style="left:96px;top:226px">Signed <b>Fri 4:00 PM</b></div>
    <div class="pt-row" style="left:380px;top:226px">Read <b>Sat 4:01 PM</b></div>
    <div class="stamp" style="left:250px;top:450px">REJECTED</div>
  </div>
  <h1 class="hl" style="left:60px;top:880px;width:960px">Stellar’s lending pools refuse any price older than 24 hours.</h1>
  <p class="sub" style="left:60px;top:1120px;width:900px">So every weekend, new loans, withdrawals and liquidations against stocks stop.</p>
</div>'''

# ---------- slide 3: the carry curve ----------
cx0,cx1,cy0=110,1000,330
def cxp(h): return cx0+(cx1-cx0)*h/96   # hours 0..96 (Fri 4pm -> Tue 4pm)
def cyp(v): return 400+ (100-v)*48      # value pct, 48px per percent
carry=f'M{cxp(0):.0f} {cyp(100):.0f} L{cxp(20):.0f} {cyp(100):.0f} L{cxp(65.5):.0f} {cyp(95.6):.0f}'
s3=f'''
<div class="slide dark" data-name="03-carry">
  {logo(True)}
  <div style="position:absolute;left:{cxp(24):.0f}px;top:380px;width:{cxp(65.5)-cxp(24):.0f}px;height:350px;border-radius:12px" class="hatch"></div>
  <div style="position:absolute;left:0;top:0;width:1080px;height:900px">
    <svg viewBox="0 0 1080 900" style="width:100%;height:100%;display:block">
      <line x1="{cxp(65.5):.0f}" x2="{cxp(65.5):.0f}" y1="250" y2="730" stroke="#3FD39B" stroke-width="3"/>
      <path d="{carry}" fill="none" stroke="#8EA8FF" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="{cxp(0):.0f}" x2="{cxp(24):.0f}" y1="{cyp(100)+240:.0f}" y2="{cyp(100)+240:.0f}" stroke="#FF7A6E" stroke-width="7" stroke-linecap="round"/>
      <circle cx="{cxp(24):.0f}" cy="{cyp(100)+240:.0f}" r="11" fill="#0F1730" stroke="#FF7A6E" stroke-width="5"/>
      <circle cx="{cxp(65.5):.0f}" cy="{cyp(95.6):.0f}" r="12" fill="#8EA8FF"/>
    </svg>
  </div>
  <div class="lbl" style="left:{cxp(0):.0f}px;top:{cyp(100)-80:.0f}px;color:#8EA8FF">Navline: full value</div>
  <div class="lbl" style="left:{cxp(65.5)+22:.0f}px;top:{cyp(95.6)-34:.0f}px;color:#8EA8FF">valued a little<br>less each day</div>
  <div class="lbl" style="left:{cxp(0):.0f}px;top:748px;color:#FF7A6E">A plain feed: dead after 24 h</div>
  <div class="lbl" style="left:{cxp(65.5)+18:.0f}px;top:250px;color:#3FD39B">Monday<br>open</div>
  <div class="axis" style="left:{cxp(0):.0f}px;top:250px">Fri 4 PM</div>
  <h1 class="hl light" style="left:60px;top:850px;width:960px">Navline carries Friday’s price through the weekend, and trusts it a little less each day.</h1>
  <p class="sub light" style="left:60px;top:1166px;width:900px">If a market stays shut for 4 days, the feed stops and borrowing pauses.</p>
</div>'''

# ---------- slide 4: wall of markets ----------
wall=['TSLA','NVDA','AAPL','GOOGL','META','XAU','NFLX','AMD','COIN','WTI','V','KO','XAG','HOOD','SPY','NVTB']
cells=''
size,gap=172,24; ox=60+ (960-(4*size+3*gap))//2; oy=130
for i,t in enumerate(wall):
    r,c=divmod(i,4)
    cells+=tile(t,size,ox+c*(size+gap),oy+r*(size+gap),44)
s4=f'''
<div class="slide paper" data-name="04-markets">
  {cells}
  <h1 class="hl" style="left:60px;top:950px;width:960px">31 markets, each in its own Blend pool.</h1>
  <p class="sub" style="left:60px;top:1128px;width:960px">Stocks, ETFs, gold, silver, oil and a T-bill fund. A crash in one can’t reach lenders in another.</p>
  <p class="fine" style="left:60px;top:1272px;width:960px">Mock tokens on Stellar testnet. Logos belong to their owners; no affiliation.</p>
</div>'''

# ---------- slide 5: phone ----------
s5=f'''
<div class="slide cobalt" data-name="05-borrow">
  {logo(True)}
  <div class="phone" style="left:230px;top:150px">
    <div class="screen">
      {tile('TSLA',96,40,64,24)}
      <div class="ph-name" style="left:156px;top:70px">Tesla</div>
      <div class="ph-sub" style="left:156px;top:124px">mTSLA · market open</div>
      <div class="ph-row" style="top:220px"><span>Posted as collateral</span><b>27 mTSLA</b></div>
      <div class="ph-row" style="top:290px"><span>Worth</span><b>$10,188</b></div>
      <div class="ph-row" style="top:360px"><span>USDC borrowed</span><b>2,000.00</b></div>
      <div class="ph-seg" style="top:460px"><i class="on">Borrow</i><i>Repay</i><i>Withdraw</i></div>
      <div class="ph-btn" style="top:560px">Borrowed 2,000.00 USDC</div>
      <div class="ph-note" style="top:660px">The shares stay yours. Repay any time to take them back.</div>
    </div>
  </div>
  <h1 class="hl light" style="left:60px;top:1010px;width:960px">Post your Tesla, borrow USDC, keep the shares.</h1>
  <p class="sub light" style="left:60px;top:1226px;width:960px">A real loan on testnet, from posting to repaying, in under a minute.</p>
</div>'''

# ---------- slide 6: departures board CTA ----------
s6=f'''
<div class="slide dark" data-name="06-try">
  {logo(True)}
  <div class="board" style="left:60px;top:200px">
    <div class="b-head"><span>Departures</span><span>Stellar testnet</span></div>
    <div class="b-row"><span>Navline</span><span class="b-ok">Boarding now</span></div>
    <div class="b-url">galaxygaming9999-hub<br>.github.io/navline</div>
    <div class="b-foot">No wallet needed: a demo wallet and test tokens are built in.</div>
  </div>
  <h1 class="hl light" style="left:60px;top:900px;width:960px">Try it on Stellar testnet.</h1>
  <p class="sub light" style="left:60px;top:1030px;width:900px">Open any of the 31 markets, get test tokens, borrow USDC.</p>
  <p class="fine light" style="left:60px;top:1200px;width:960px">Built for Stellar Hacks: Full Orbit. Code: github.com/galaxygaming9999-hub/navline</p>
</div>'''

slides=[(s1,'1. Hook: the price that stops'),(s2,'2. The 24-hour rule'),(s3,'3. How Navline carries it'),(s4,'4. 31 markets'),(s5,'5. A real loan'),(s6,'6. Try it')]
figs='\n'.join(f'<figure style="margin:0">\n  <div class="cell">{s}</div>\n  <figcaption class="cap">{c}</figcaption>\n</figure>' for s,c in slides)

css=r'''
  @font-face { font-family: 'Mona Wide'; font-weight: 800; font-display: swap; src: url(https://fonts.gstatic.com/s/monasans/v4/o-0bIpQmx24alC5A4PNB6Ryxs2E_6n1iPPja5a7duw.woff2) format('woff2'); }
  @font-face { font-family: 'Mona Wide'; font-weight: 700; font-display: swap; src: url(https://fonts.gstatic.com/s/monasans/v4/o-0bIpQmx24alC5A4PNB6Ryxs2E_6n1iPJ_a5a7duw.woff2) format('woff2'); }
  .slide { font-family: 'Mona Sans', system-ui, sans-serif; }
  .hatch { background: rgba(255,122,110,0.12) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14'%3E%3Cpath d='M-2 16 L16 -2 M-2 2 L2 -2 M12 16 L16 12' stroke='%23FF7A6E' stroke-width='2.4'/%3E%3C/svg%3E"); }
  .frozen { font: 800 34px/1.15 'Mona Wide'; color: #FF9A90; background: #0F1730; padding: 14px 0; box-sizing: border-box; text-align: center; letter-spacing: -0.5px; }
  .slide > * { position: absolute; }
  .dark { background: #0F1730; color: #E7ECF7; }
  .paper { background: #EEF1F6; color: #111A33; }
  .cobalt { background: #2448D8; color: #fff; }
  .logo { display: flex; align-items: center; gap: 14px; font: 800 34px 'Mona Wide'; letter-spacing: -0.5px; }
  .hl { margin: 0; font: 800 76px/1.02 'Mona Wide'; letter-spacing: -2.2px; color: #111A33; }
  .hl.light { color: #FFFFFF; }
  .sub { margin: 0; font: 400 36px/1.35 'Mona Sans'; color: #46506B; }
  .sub.light { color: #C9D2E8; }
  .cobalt .sub.light { color: #E3E9FF; }
  .fine { margin: 0; font: 400 24px/1.35 'Mona Sans'; color: #5D6680; }
  .fine.light { color: #A3AEC8; }
  .day { font: 600 28px 'Mona Sans'; color: #A3AEC8; text-align: center; }
  .tag { font: 400 26px/1.25 'Mona Sans'; color: #FF9A90; width: 200px; }
  .tag b { font-weight: 700; color: #FF7A6E; }
  .swipe { display: flex; align-items: center; gap: 12px; font: 600 26px 'Mona Sans'; color: #8EA8FF; }
  .pricetag { width: 740px; height: 600px; background: #FFFFFF; border-radius: 40px; box-shadow: 0 30px 60px -30px rgba(17,26,51,0.45); transform: rotate(-4deg); }
  .pricetag > div { position: absolute; }
  .pt-name { font: 800 56px 'Mona Wide'; color: #111A33; letter-spacing: -1.4px; }
  .pt-code { font: 400 28px 'Mona Sans'; color: #5D6680; }
  .pt-price { font: 800 120px 'Mona Wide'; color: #111A33; letter-spacing: -4px; }
  .pt-row { font: 400 30px 'Mona Sans'; color: #46506B; }
  .pt-row b { color: #111A33; font-weight: 700; }
  .stamp { font: 800 92px 'Mona Wide'; color: #B42318; border: 10px solid #B42318; border-radius: 20px; padding: 6px 28px; transform: rotate(-16deg); letter-spacing: 2px; background: rgba(255,255,255,0.75); }
  .lbl { line-height: 1.15; font: 700 32px 'Mona Wide'; white-space: nowrap; }
  .axis { font: 600 26px 'Mona Sans'; color: #A3AEC8; }
  .phone { width: 620px; height: 820px; background: #0F1730; border-radius: 72px; padding: 22px; box-sizing: border-box; box-shadow: 0 40px 80px -30px rgba(10,20,60,0.7); }
  .screen { position: relative; width: 100%; height: 100%; background: #FFFFFF; border-radius: 52px; overflow: hidden; }
  .screen > div { position: absolute; }
  .ph-name { font: 800 52px 'Mona Wide'; color: #111A33; letter-spacing: -1.4px; }
  .ph-sub { font: 400 26px 'Mona Sans'; color: #5D6680; }
  .ph-row { left: 40px; right: 40px; display: flex; justify-content: space-between; font: 400 28px 'Mona Sans'; color: #46506B; border-bottom: 2px solid #E8EBF1; padding-bottom: 16px; }
  .ph-row b { color: #111A33; font-weight: 700; }
  .ph-seg { left: 40px; right: 40px; height: 72px; background: #F5F7FA; border-radius: 18px; display: flex; padding: 6px; box-sizing: border-box; }
  .ph-seg i { flex: 1; font: 600 26px/60px 'Mona Sans'; color: #46506B; text-align: center; font-style: normal; border-radius: 13px; }
  .ph-seg i.on { background: #FFFFFF; color: #111A33; box-shadow: 0 2px 6px rgba(17,26,51,0.12); }
  .ph-btn { left: 40px; right: 40px; height: 80px; border-radius: 18px; background: #08795A; color: #fff; font: 700 28px/80px 'Mona Sans'; text-align: center; }
  .ph-note { left: 40px; right: 40px; font: 400 26px/1.35 'Mona Sans'; color: #46506B; }
  .board { width: 960px; height: 620px; background: #0A1024; border-radius: 32px; border: 3px solid #26304F; box-sizing: border-box; }
  .board > div { position: absolute; left: 56px; right: 56px; }
  .b-head { top: 44px; display: flex; justify-content: space-between; font: 600 26px 'Mona Sans'; color: #A3AEC8; }
  .b-row { top: 110px; display: flex; justify-content: space-between; align-items: baseline; font: 800 64px 'Mona Wide'; color: #FFFFFF; letter-spacing: -1.6px; border-bottom: 3px solid #26304F; padding-bottom: 26px; }
  .b-ok { font: 700 34px 'Mona Wide'; color: #3FD39B; letter-spacing: 0; }
  .b-url { top: 262px; font: 800 66px/1.12 'Mona Wide'; color: #FFC46B; letter-spacing: -1.6px; }
  .b-foot { top: 500px; font: 400 28px 'Mona Sans'; color: #C9D2E8; }
'''
tpl=open('../launch-carousel/_tpl.html').read() if False else None
html=f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Carousel: Navline launch</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Mona+Sans:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  :root {{ --w: 1080px; --h: 1350px; --scale: .3; }} /* slide size: change it here and in W, H below */
  body {{ margin: 0; padding: 32px; background: #f2f3f5; font-family: system-ui, sans-serif; color: #111; }}
  h1 {{ font-size: 20px; margin: 0 0 8px; }}
  .note {{ max-width: 70ch; margin: 0 0 24px; line-height: 1.5; }}
  .bar {{ display: flex; gap: 12px; margin: 0 0 24px; flex-wrap: wrap; }}
  .bar button {{ font: inherit; font-weight: 600; padding: 12px 18px; border: 0; background: #111; color: #fff; cursor: pointer; }}
  .board-wrap {{ display: flex; flex-wrap: wrap; gap: 20px; }}
  .cell {{ width: calc(var(--w) * var(--scale)); height: calc(var(--h) * var(--scale)); overflow: hidden; position: relative; }}
  .cell .slide {{ transform: scale(var(--scale)); transform-origin: 0 0; }}
  .cap {{ font-size: 13px; margin-top: 6px; }}
  /* Every slide: one fixed size, its own background, everything positioned inside it. */
  .slide {{ width: var(--w); height: var(--h); position: relative; overflow: hidden; box-sizing: border-box; }}
  #out {{ display: flex; flex-wrap: wrap; gap: 16px; margin-top: 32px; }}
  #out img {{ width: 216px; height: auto; display: block; }}
  #out a {{ font-size: 13px; }}
  /* YOUR SLIDE STYLES HERE */
{css}
</style>
</head>
<body>
<h1>Navline launch carousel</h1>
<p class="note">Six slides for X and the DoraHacks page. The story: real-world markets close, Stellar’s lending pools refuse prices older than 24 hours, so loans against stocks freeze every weekend. Navline carries the last price through the gap and trusts it a little less each day, across 31 isolated markets you can try on testnet. On X, post slides 1–4 in the first post and 5–6 in a reply.</p>
<div class="bar">
  <button id="all">Export all slides as PNG</button>
</div>
<div class="board-wrap">
{figs}
</div>
<div id="out"></div>
<script>
// #slide=N shows one slide at full size and nothing else (used for headless export).
const m = location.hash.match(/slide=(\\d+)/);
if (m) {{
  const slide = document.querySelectorAll('.slide')[+m[1] - 1];
  document.body.innerHTML = '';
  document.body.style.cssText = 'margin:0;padding:0;background:none';
  slide.style.transform = 'none';
  document.body.appendChild(slide);
}}
</script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"></script>
<script>
// Export: renders each slide at full size into a PNG, offers a download,
// and also shows the image so it can be right-clicked or long-pressed and saved.
const W = 1080, H = 1350, SCALE = 2; // SCALE 2 saves each PNG at double size, so it stays sharp
async function exportSlide(slide, i) {{
  const holder = document.createElement('div');
  holder.style.cssText = `position:fixed;left:-20000px;top:0;width:${{W}}px;height:${{H}}px;`;
  const copy = slide.cloneNode(true);
  copy.style.transform = 'none';
  holder.appendChild(copy);
  document.body.appendChild(holder);
  await document.fonts.ready;
  const canvas = await html2canvas(copy, {{ width: W, height: H, scale: SCALE, backgroundColor: null, useCORS: true }});
  holder.remove();
  const url = canvas.toDataURL('image/png');
  const name = `${{String(i + 1).padStart(2, '0')}}-${{slide.dataset.name || 'slide'}}.png`;
  const out = document.getElementById('out');
  const box = document.createElement('div');
  box.innerHTML = `<img alt="${{name}}" src="${{url}}"><a href="${{url}}" download="${{name}}">${{name}}</a>`;
  out.appendChild(box);
  try {{ const a = document.createElement('a'); a.href = url; a.download = name; a.click(); }} catch (e) {{}}
}}
document.getElementById('all').addEventListener('click', async (e) => {{
  const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Exporting…';
  document.getElementById('out').innerHTML = '';
  const slides = [...document.querySelectorAll('.slide:not(.preview)')];
  for (let i = 0; i < slides.length; i++) await exportSlide(slides[i], i);
  btn.disabled = false; btn.textContent = 'Export all slides as PNG';
}});
</script>
</body>
</html>
'''
open('launch/carousel.html','w',encoding='utf-8',newline='\n').write(html)
print(len(html), sorted(marks)[:3])