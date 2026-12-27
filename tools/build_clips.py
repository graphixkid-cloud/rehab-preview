#!/usr/bin/env python3
"""Build the demo clip library (clips/manifest.json + clips/media/) from the
project's demo-library folder.

Usage: python3 tools/build_clips.py /mnt/project-files/demo-library

Every file name carries the first 10 hex digits of its SHA-256, so a fixed clip
gets a new name and any cache (service worker today, the Expo app's document
folder later) downloads it again. Every exercise starts as review "pending":
change it only when a licensed PT has signed the clip off.
"""
import hashlib, json, os, shutil, subprocess, sys, tempfile

SRC = sys.argv[1] if len(sys.argv) > 1 else '/mnt/project-files/demo-library'
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(REPO, 'clips')
MEDIA = os.path.join(OUT, 'media')

# Core set bundled with the app (precached by the service worker; shipped in
# the Expo binary). The most common moves after knee, hip and shoulder surgery.
CORE = ['p-quad', 'p-heel', 'p-slr', 'p-saq', 'p-ankle', 'p-bend', 'laq', 'kstretch',
        'sts', 'squat', 'bridge', 'abd', 'clam', 'glute', 'heelr',
        'pend', 'slide', 'cane', 'blade', 'grip']
# The six exercises of the test build's sample plan, by library id.
PROTO = {'p-quad': 'quad', 'p-heel': 'heel', 'p-slr': 'slr', 'p-saq': 'saq', 'p-ankle': 'ankle', 'p-bend': 'bend'}
TONES = ['sage', 'night']


def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        h.update(f.read())
    return h.hexdigest()


def find(cands):
    for c in cands:
        if os.path.exists(c):
            return c
    return None


def loop_src(ex_id, g, tone):
    base = ex_id.replace('-', '')
    return find([f'{SRC}/production/{base}-{g}-{tone}.mp4',
                 f'{SRC}/pilot/{base}-{g}-{tone}.mp4',
                 f'{REPO}/vid/{PROTO.get(ex_id, "-")}-{g}-{tone}.mp4'])


def poster_src(ex_id, g, tone, mp4):
    base = ex_id.replace('-', '')
    p = find([f'{SRC}/production/{base}-{g}-{tone}.jpg', f'{REPO}/img/{PROTO.get(ex_id, "-")}-{g}-{tone}.jpg'])
    if p and (os.path.dirname(p) == os.path.dirname(mp4) or mp4.startswith(REPO)):
        return p
    # pilot clips have no poster: take the first frame (the rest position)
    tmp = os.path.join(tempfile.mkdtemp(), 'poster.jpg')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mp4, '-frames:v', '1', '-q:v', '3', tmp], check=True)
    return tmp


def still_src(ex_id, g, tone):
    suffix = '-still.jpg' if tone == 'sage' else '-still-night.jpg'
    return find([f'{SRC}/production/{ex_id}-{g}{suffix}', f'{SRC}/pilot/{ex_id}-{g}{suffix}'])


def put(src, stem, ext):
    h = sha(src)
    name = f'{stem}.{h[:10]}.{ext}'
    shutil.copyfile(src, os.path.join(MEDIA, name))
    return {'file': 'media/' + name, 'bytes': os.path.getsize(src), 'sha256': h}


def main():
    exs = json.load(open(f'{SRC}/pt-review-exercises.json'))
    aliases = json.load(open(os.path.join(REPO, 'tools', 'aliases.json')))
    if os.path.isdir(MEDIA):
        shutil.rmtree(MEDIA)
    os.makedirs(MEDIA)
    out, missing = [], []
    for e in exs:
        media = {}
        for g in ['w', 'm']:
            for tone in TONES:
                stem = f'{e["id"]}-{g}-{tone}'
                if e['kind'] == 'loop':
                    v = loop_src(e['id'], g, tone)
                    if not v:
                        missing.append(stem); continue
                    media[f'{g}-{tone}'] = {'video': put(v, stem, 'mp4'), 'poster': put(poster_src(e['id'], g, tone, v), stem, 'jpg')}
                else:
                    s = still_src(e['id'], g, tone)
                    if not s:
                        missing.append(stem); continue
                    media[f'{g}-{tone}'] = {'poster': put(s, stem, 'jpg')}
        out.append({
            'id': e['id'], 'name': e['name'], 'area': e['cat'], 'kind': e['kind'],
            'position': e['pos'], 'setup': e['setup'], 'steps': e['steps'], 'dose': e['dose'],
            'script': e['script'], 'aliases': aliases.get(e['id'], []), 'aliasesReviewed': False,
            'core': e['id'] in CORE, 'prototypeId': PROTO.get(e['id']),
            'review': {'status': 'pending', 'by': None, 'date': None, 'note': e.get('flag') or ''},
            'media': media,
        })
    if missing:
        sys.exit('missing media: ' + ', '.join(missing))
    total = sum(os.path.getsize(os.path.join(MEDIA, f)) for f in os.listdir(MEDIA))
    manifest = {
        'version': 1, 'library': 'MendPace exercise demos',
        'note': 'Every clip is pending review by a licensed physical therapist. Do not present them as clinically approved until review.status is "approved".',
        'demonstrators': {'w': 'woman', 'm': 'man'}, 'tones': {'sage': 'day', 'night': 'evening'},
        'size': {'width': 960, 'height': 720}, 'bytes': total,
        'exercises': out,
    }
    json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
    # Core files for the Expo app binary. Metro bundles each require(); adjust the path if the app keeps clips elsewhere.
    lines = ['/* Generated by tools/build_clips.py: the core set shipped inside the Expo app. Do not edit. */',
             'export const CORE_ASSETS: Record<string, number> = {']
    for x in out:
        if x['core']:
            for m in x['media'].values():
                for f in [m.get('video'), m.get('poster')]:
                    if f:
                        lines.append(f"  '{f['file']}': require('../clips/{f['file']}'),")
    lines.append('};\n')
    os.makedirs(os.path.join(REPO, 'expo'), exist_ok=True)
    open(os.path.join(REPO, 'expo', 'coreAssets.ts'), 'w').write('\n'.join(lines))
    print(f'{len(out)} exercises, {len(os.listdir(MEDIA))} files, {total/1e6:.1f} MB, core {sum(x["core"] for x in out)}')


main()
