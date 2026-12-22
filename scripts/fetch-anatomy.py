#!/usr/bin/env python3
"""Download the public-domain Gray's Anatomy (1918) plates from Wikimedia Commons into plates.

    python3 scripts/fetch-anatomy.py --contact you@example.org    (about 89 MB)

Wikimedia's robot policy asks programs to say how to reach their owner, and refuses those that do
not. The address is sent to Wikimedia with each request and nowhere else.
Run again to continue after an interruption: finished plates are skipped."""
import argparse, json, os, time, urllib.error, urllib.request

args = argparse.ArgumentParser()
args.add_argument('--contact', required=True, help='an email address or web page')
args = args.parse_args()
plates = json.load(open('scripts/anatomy-plates.json'))
out = 'plates'
agent = {'User-Agent': f"PrintStudioBot/0.1 ({args.contact})"}
pause = 1.0
got = fetched = 0


def list_plates():
    """Tells the page which plates are here, so it never offers one that is missing."""
    here = sorted(int(f[:-4]) for f in os.listdir(out) if f.endswith('.png'))
    with open(f'{out}/index.json', 'w') as f:
        json.dump(here, f)


os.makedirs(out, exist_ok=True)
list_plates()
failed = []
for p in plates:
    path = f"{out}/{p['n']}.png"
    url = p['url']
    assert url.startswith('https://upload.wikimedia.org/wikipedia/commons/')
    if os.path.exists(path) and os.path.getsize(path) == p['size']:
        continue
    for wait in (10, 60, 300):
        try:
            data = urllib.request.urlopen(urllib.request.Request(url, headers=agent), timeout=40).read()
            if data[:8] != b'\x89PNG\r\n\x1a\n' or data[-8:-4] != b'IEND' or len(data) != p['size']:
                raise ValueError(f'unexpected content, {len(data)} bytes')
            with open(path + '.part', 'wb') as f:
                f.write(data)
            os.replace(path + '.part', path)
            got += len(data)
            fetched += 1
            if fetched % 10 == 0:
                list_plates()
            break
        except (urllib.error.URLError, ValueError, TimeoutError, ConnectionError) as e:
            told = getattr(e, 'headers', None) and e.headers.get('Retry-After')
            print(p['n'], e, flush=True)
            time.sleep(max(wait, min(900, int(told))) if told and told.isdigit() else wait)
    else:
        failed.append(p['n'])
        if len(failed) > 5:
            print('stopping: too many failures', flush=True)
            break
    time.sleep(pause)
list_plates()
print(f'finished: {fetched} plates, {got / 1e6:.0f} MB, failed: {failed}', flush=True)
