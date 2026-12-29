# remplace le moteur 3D, le corps, les textures et le module de rendu dans Muscu_maison.html
# usage : python3 patch_app.py <Muscu_maison.html> <dossier des fichiers construits> [sortie]
import sys, re, base64
f, d = sys.argv[1:3]; out = sys.argv[3] if len(sys.argv) > 3 else f
s = open(f, encoding='utf-8').read(); rd = lambda n: open(d + '/' + n, 'rb').read()
b64 = lambda b: base64.b64encode(b).decode(); wrap = lambda t: '\n'.join(t[i:i + 4096] for i in range(0, len(t), 4096))
a = s.index('<script type="application/json" id="bodymeta">'); i = s.rindex('<script>', 0, a)
j = s.index('<script>\nif(!Array.prototype.flatMap)')
TX = [('sk_d', 'skin_d.webp'), ('sk_n', 'skin_n.jpg'), ('sh_d', 'short_d.webp'), ('sh_n', 'short_n.jpg'), ('ey_d', 'eye.webp'), ('br_d', 'brow.webp'), ('la_d', 'lash.webp')]
new = '<script>' + rd('three.bundle.js').decode().replace('</script', '<\\/script') + '</script>\n<script type="application/json" id="bodymeta">' + rd('body.json').decode() + '</script>\n'
new += '<script type="text/plain" id="bodybin">\n' + wrap(b64(rd('body.bin'))) + '\n</script>\n'
for k, n in TX: new += '<script type="text/plain" id="%s">data:image/%s;base64,%s</script>\n' % (k, 'jpeg' if n.endswith('jpg') else 'webp', b64(rd(n)))
s = s[:i] + new + s[j:]
m = s.index('// ---------- Mannequin réaliste'); i = s.rindex('<script>', 0, m); j = s.index('</script>', m)
s = s[:i] + '<script>\n' + rd('real3.js').decode() + '\n' + s[j:]
open(out, 'w', encoding='utf-8').write(s); print(out, round(len(s) / 1e6, 2), 'Mo')
