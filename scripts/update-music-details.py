"""Refresh src/data/music-details.json from a Qortal node. Read only, no credentials.

Nodes list many older songs without their title and artist. Reading those one by
one takes minutes, so the app ships the details known at build time. An entry is
keyed by the publication's transaction signature: a changed song never uses it.

Usage: python3 scripts/update-music-details.py [node URL] [seconds]
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote, urlencode
from urllib.request import urlopen
import json
import sys
import time

NODE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:12391').rstrip('/')
DEADLINE = time.time() + float(sys.argv[2] if len(sys.argv) > 2 else 60)
TARGET = Path(__file__).resolve().parent.parent / 'src/data/music-details.json'
PREFIXES = {
    'AUDIO': ('enjoymusic_song_', 'earbump_song_', 'nodefm-audio-', 'nodefm-submission-audio-'),
    'PLAYLIST': ('enjoymusic_playlist_', 'earbump_playlist_'),
}


def read(path, timeout):
    with urlopen(NODE + path, timeout=timeout) as response:
        return json.loads(response.read())


def catalog(service, prefix):
    rows, offset = [], 0
    while True:
        page = read('/arbitrary/resources/search?' + urlencode({
            'mode': 'ALL', 'service': service, 'identifier': prefix, 'prefix': 'true',
            'limit': 1000, 'offset': offset, 'reverse': 'true',
            'includemetadata': 'true', 'excludeblocked': 'true'}), 30)
        rows += page
        offset += len(page)
        if len(page) < 1000:
            return rows


def details(row):
    if time.time() > DEADLINE:
        return None
    where = quote(row['name'], safe='') + '/' + quote(row['identifier'], safe='')
    try:
        found = read(f"/arbitrary/metadata/{row['service']}/{where}", 8)
        result = {'t': found.get('title', '').strip(), 'd': found.get('description', '').strip()}
        if found.get('tags'):
            result['g'] = found['tags']
        if row['identifier'].startswith('nodefm-'):
            result['f'] = (found.get('files') or [''])[0]
        if row['identifier'].startswith('nodefm-submission-audio-'):
            document = row['identifier'].replace('submission-audio-', 'track-submission-')
            try:
                track = read(f"/arbitrary/JSON/{quote(row['name'], safe='')}/{document}", 8)
                if (track.get('audio') or {}).get('identifier') == row['identifier']:
                    result['a'], result['l'] = track.get('artist', ''), track.get('album', '')
                    result['t'] = track.get('title') or result['t']
            except Exception:
                pass
        result = {key: value for key, value in result.items() if value}
        return (row['latestSignature'][:12], result) if result.get('t') or result.get('f') else None
    except Exception:
        return None


known = json.loads(TARGET.read_text()) if TARGET.exists() else {}
rows = [row for service, prefixes in PREFIXES.items() for prefix in prefixes
        for row in catalog(service, prefix)]
missing = [row for row in rows if not row.get('metadata')
           and (row['service'] == 'PLAYLIST' or row['size'] > 1024)]
wanted = {row['latestSignature'][:12] for row in missing}
known = {key: value for key, value in known.items() if key in wanted}
unread = [row for row in missing if row['latestSignature'][:12] not in known]
with ThreadPoolExecutor(8) as pool:
    known.update(filter(None, pool.map(details, unread)))
TARGET.write_text(json.dumps(dict(sorted(known.items())), ensure_ascii=False, separators=(',', ':')) + '\n')
print(f'{len(rows)} publications, {len(missing)} without details in the node index, '
      f'{len(known)} saved, {TARGET.stat().st_size} bytes')
