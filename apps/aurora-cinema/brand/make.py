# Auri's mark: an A of two folded ribbons of light, with a play button for its bar.

def defs(k): return f'''<linearGradient id="{k}l" gradientUnits="userSpaceOnUse" x1="256" y1="104" x2="116" y2="408"><stop offset="0" stop-color="#8f0b4a"/><stop offset=".3" stop-color="#e3164f"/><stop offset=".62" stop-color="#ff2d55"/><stop offset="1" stop-color="#ff6a5a"/></linearGradient>
<linearGradient id="{k}r" gradientUnits="userSpaceOnUse" x1="240" y1="96" x2="396" y2="408"><stop offset="0" stop-color="#ff3d57"/><stop offset=".42" stop-color="#ff8a3d"/><stop offset="1" stop-color="#ffd566"/></linearGradient>
<linearGradient id="{k}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#ffe9c9"/></linearGradient>'''
def mark(k, play=None):
    return f'''<path d="M120 392L256 128" stroke="url(#{k}l)" stroke-width="72" stroke-linecap="round" fill="none"/>
<path d="M256 128L392 392" stroke="url(#{k}r)" stroke-width="72" stroke-linecap="round" fill="none"/>
<path d="M231 304V392L307 348Z" fill="{play or f'url(#{k}p)'}" stroke="{play or f'url(#{k}p)'}" stroke-width="22" stroke-linejoin="round"/>'''
BG='''<radialGradient id="b" gradientUnits="userSpaceOnUse" cx="256" cy="470" r="470"><stop offset="0" stop-color="#4a1030"/><stop offset=".5" stop-color="#1c0a1c"/><stop offset="1" stop-color="#07070d"/></radialGradient>
<radialGradient id="g1" gradientUnits="userSpaceOnUse" cx="130" cy="400" r="230"><stop offset="0" stop-color="#ff2d55" stop-opacity=".5"/><stop offset="1" stop-color="#ff2d55" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" gradientUnits="userSpaceOnUse" cx="395" cy="400" r="230"><stop offset="0" stop-color="#f5a623" stop-opacity=".42"/><stop offset="1" stop-color="#f5a623" stop-opacity="0"/></radialGradient>'''
back='<rect width="512" height="512" fill="url(#b)"/><rect width="512" height="512" fill="url(#g1)"/><rect width="512" height="512" fill="url(#g2)"/>'
S='<svg xmlns="http://www.w3.org/2000/svg" viewBox="{}">'
M='<g transform="translate(256 256) scale({0}) translate(-256 -260)">{1}</g>'
W=lambda n,s: open(n,'w').write(s+'\n')
W('icon.svg',S.format('0 0 512 512')+f'<defs>{defs("a")}{BG}<clipPath id="c"><rect width="512" height="512" rx="116"/></clipPath></defs><g clip-path="url(#c)">{back}{M.format(1.08,mark("a"))}</g><rect x="1.5" y="1.5" width="509" height="509" rx="114.5" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="3"/></svg>')
W('icon-square.svg',S.format('0 0 512 512')+f'<defs>{defs("a")}{BG}</defs>{back}{M.format(.98,mark("a"))}</svg>')
W('adaptive-back.svg',S.format('0 0 512 512')+f'<defs>{BG}</defs>{back}</svg>')
W('adaptive-front.svg',S.format('0 0 512 512')+f'<defs>{defs("a")}</defs>{M.format(.64,mark("a"))}</svg>')
W('mark.svg',S.format('72 80 368 360')+f'<defs>{defs("a")}</defs>{mark("a")}</svg>')
def logo(ink):
    s=f'stroke="{ink}" stroke-width="60" stroke-linecap="round" stroke-linejoin="round" fill="none"'
    t=f'''<path d="M494 226V327A71 71 0 0 0 636 327V226" {s}/><path d="M738 398V312A86 86 0 0 1 824 226" {s}/><path d="M914 230V398" {s}/><circle cx="914" cy="138" r="37" fill="url(#ar)"/>'''
    play='#ff2d55' if ink!='#ffffff' else None
    return S.format('72 80 890 360')+f'<defs>{defs("a")}</defs>{mark("a",play)}{t}</svg>'
W('logo-white.svg',logo('#ffffff')); W('logo-dark.svg',logo('#14101a'))
