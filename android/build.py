"""Builds Memoriz.apk from the web app one folder up. Needs: aapt dalvik-exchange zipalign apksigner libandroid-23-java, a JDK, Pillow.
Signing: put your own key in android/signature.jks (alias "app") and its password in android/signature-password.txt.
Both stay out of the repository. An update signed with another key cannot replace the installed app."""
import os, re, shutil, subprocess
from pathlib import Path
from PIL import Image, ImageDraw
here = Path(__file__).resolve().parent
web, tmp = here.parent, Path('/tmp/apkbuild')
shutil.rmtree(tmp, ignore_errors=True)
www = tmp / 'assets/www'; (www / 'lib').mkdir(parents=True); (tmp / 'obj').mkdir()
def sub(s, a, b):
    assert s.count(a) == 1, a
    return s.replace(a, b)
h = (web / 'index.html').read_text()
h = re.sub(r'<link rel="stylesheet" href="https://fonts[^>]*>\n', '', h)
h = re.sub(r':root\[data-theme=light\].*\n', '', h)
h = re.sub(r'light-dark\(([^,()]+),[^()]+\)', r'\1', h)          # light theme only: older WebViews lack light-dark()
h = sub(h, 'color-scheme:light dark', 'color-scheme:light')
assert 'https://' not in h and 'light-dark' not in h
(www / 'index.html').write_text(h)
j = (web / 'app.js').read_text()
j = sub(j, 'return local(LOCAL);\n  const slow', "return local('');\n  const slow")
# Android may hand over a file without its extension, so look at the first bytes.
j = sub(j, "const word = /\\.docx$/i.test(f.name);", "const word = new TextDecoder().decode(await f.slice(0, 2).arrayBuffer()) === 'PK';")
j = sub(j, '/* a new version of the page', """/* Android back button: true when the app handled it */
window.goBack = () => {
  if ($('dlg').open) { $('dlg').close(); return true; }
  const b = $('back') || $('stop') || $('end');
  if (!b) return false;
  if (S.v === 'edit' && S.rows.length) ask('Quitter sans enregistrer ces fiches ?', 'Quitter', () => b.click()); else b.click();
  return true;
};

/* a new version of the page""")
(www / 'app.js').write_text(j)
shutil.copy(web / 'parse.js', www)
for f in ('pdf.min.js', 'pdf.worker.min.js', 'LICENSE'): shutil.copy(web / 'lib' / f, www / 'lib')
for d, n in (('xhdpi', 96), ('xxxhdpi', 192)):
    k = 768; im = Image.new('RGBA', (k, k)); g = ImageDraw.Draw(im)
    g.rounded_rectangle((90, 40, 678, 728), 70, fill='#ff6b57'); g.rounded_rectangle((90, 40, 250, 728), 70, fill='#c75040'); g.rectangle((180, 40, 230, 728), fill='#c75040'); g.rectangle((230, 40, 260, 728), fill='#ff6b57')
    for y in (230, 540): g.ellipse((125, y - 35, 195, y + 35), fill='#e9eaee')
    g.rounded_rectangle((310, 130, 610, 330), 20, fill='white'); g.line((375, 520, 445, 600, 570, 430), fill='white', width=44, joint='curve')
    im.resize((n, n), Image.LANCZOS).save(here / f'res/mipmap-{d}/icon.png')
sdk = '/usr/lib/android-sdk/platforms/android-23/android.jar'
run = lambda *a: subprocess.run([str(x) for x in a], check=True, cwd=tmp)
run('javac', '-nowarn', '-source', '8', '-target', '8', '-bootclasspath', sdk, '-d', 'obj', *here.glob('src/**/*.java'))
run('dalvik-exchange', '--dex', '--min-sdk-version=24', '--output=classes.dex', 'obj')
run('aapt', 'package', '-f', '-M', here / 'AndroidManifest.xml', '-S', here / 'res', '-A', 'assets', '-I', sdk, '-F', 'raw.apk')
run('aapt', 'add', 'raw.apk', 'classes.dex')
run('zipalign', '-f', '4', 'raw.apk', 'aligned.apk')
key, password = here / 'signature.jks', here / 'signature-password.txt'
run('apksigner', 'sign', '--ks', key, '--ks-pass', f'file:{password}', '--out', 'Memoriz.apk', 'aligned.apk')
shutil.copy(tmp / 'Memoriz.apk', here / 'Memoriz.apk')
