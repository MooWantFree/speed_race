"""Build one self-contained HTML file. Requires Pillow and FFmpeg."""
from base64 import b64encode
import hashlib
import json
from io import BytesIO
from pathlib import Path
import re
import subprocess

from PIL import Image


ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'dist'
ART = ROOT / 'assets'


def picture(name):
    source = ART / (name + '.png')
    png = source.read_bytes()
    with Image.open(source) as image:
        rgba = image.convert('RGBA')
    output = BytesIO()
    rgba.save(output, 'WEBP', lossless=True, exact=True, method=4)
    if output.tell() < len(png):
        with Image.open(output) as webp:
            if webp.size == rgba.size and webp.convert('RGBA').tobytes() == rgba.tobytes():
                return '.webp', output.getvalue()
    return '.png', png




def music():
    return subprocess.check_output([
        'ffmpeg', '-v', 'error', '-nostdin', '-i', str(ART / 'audio/lamister_bg.wav'),
        '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-q:a', '4', '-f', 'mp3', 'pipe:1'
    ])


def fingerprint(data):
    return hashlib.sha256(data).hexdigest()[:16]


def data_url(mime, data):
    return f'data:{mime};base64,' + b64encode(data).decode('ascii')


def csp_hash(text):
    digest = hashlib.sha256(text.encode()).digest()
    return "'sha256-" + b64encode(digest).decode('ascii') + "'"


def build():
    html = (ROOT / 'index.html').read_text('utf-8')
    css = (ROOT / 'game.css').read_text('utf-8')
    # CSS and JS share each embedded image instead of storing two copies.
    pattern = r'url\(assets/(\w+)\.png\)'
    pictures = set(re.findall(pattern, css))
    css = re.sub(pattern, r'var(--img-\1)', css)
    pictures.update(['background', 'lost_0', 'lost_1', 'win_0', 'win_1'])
    pictures.update(f'{i}_{j}_{k}' for i in range(2) for j in range(4) for k in range(4))
    media = {}
    for name in sorted(pictures):
        ext, data = picture(name)
        media[name] = data_url('image/' + ext[1:], data)
    for name in ['btn_click', 'pt_police_catch', 'pt_police_entry', 'pt_thief_away',
                 'pt_thief_brake', 'pt_thief_turn', 'type']:
        media[name] = data_url('audio/wav', (ART / 'audio' / (name + '.wav')).read_bytes())
    media['lamister_bg'] = data_url('audio/mpeg', music())

    # Inline scripts execute after the UI. Each piece updates the same progress
    # bar as HTML arrives, without another HTTP request.
    payload = json.dumps(media, separators=(',', ':'))
    size = 512 * 1024
    scripts = ['const gameParts = [];']
    for pos in range(0, len(payload), size):
        part = payload[pos:pos+size]
        fraction = 0.95 * (pos + len(part)) / len(payload)
        scripts.append(f'gameParts.push({json.dumps(part)});\n'
                       f'document.getElementById("loadProgress").value = {fraction:.5f};')
    sources = re.findall(r'<script defer src="([^"]+)"></script>', html)
    if sources != ['assets/articles.js', 'pursuit.js', 'game.js']:
        raise ValueError('Unexpected game script list')
    scripts.extend((ROOT / src).read_text('utf-8') for src in sources)
    if any('</script' in script.lower() for script in scripts) or '</style' in css.lower():
        raise ValueError('Unexpected inline closing tag')

    # Allow only the generated scripts and stylesheet. The game needs no network.
    hashes = ' '.join(csp_hash(s) for s in scripts)
    policy = (f"default-src 'none'; script-src {hashes}; style-src {csp_hash(css)}; "
              "img-src data:; media-src data:; base-uri 'none'; form-action 'none'")
    html = re.sub(r'(?<=http-equiv="Content-Security-Policy" content=")[^"]+', policy, html)
    html = re.sub(r'  <script defer src="[^"]+"></script>\n', '', html)
    html = html.replace('<link id="gameStyle" rel="stylesheet" href="game.css">',
                        f'<style id="gameStyle">{css}</style>')
    blocks = '\n'.join(f'<script>{s}</script>' for s in scripts)
    html = html.replace('</body>', blocks + '\n</body>')
    if policy not in html or css not in html or blocks not in html or 'url(assets/' in html:
        raise ValueError('Incomplete single-file build')
    return {'index.html': html.encode()}


def publish(files):
    # Only replace our build output. Refuse unrelated files or links.
    if DIST.resolve() != DIST or (DIST / 'assets').resolve() != DIST / 'assets':
        raise ValueError('Unexpected dist path')
    stale = []
    for path in DIST.rglob('*'):
        key = path.relative_to(DIST).as_posix()
        if path.is_symlink() or path.resolve() != path:
            raise ValueError(f'Unexpected link in dist: {key}')
        if key in ('assets', 'index.html'):
            continue
        match = re.fullmatch(r'assets/\w+\.([0-9a-f]{16})\.(js|css|png|webp|mp3|wav)', key)
        if not match or not path.is_file() or fingerprint(path.read_bytes()) != match[1]:
            raise ValueError(f'Unexpected file in dist: {key}')
        if key not in files:
            stale.append(path)
    DIST.mkdir(exist_ok=True)
    for key, data in files.items():
        (DIST / key).write_bytes(data)
    for path in stale:
        path.unlink()
    if (DIST / 'assets').is_dir():
        (DIST / 'assets').rmdir()
    print(f"{DIST / 'index.html'} ({len(files['index.html']):,} bytes)")


if __name__ == '__main__':
    publish(build())
