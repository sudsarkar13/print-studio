#!/usr/bin/env python3
"""Turn the plates' Wikimedia Commons descriptions into src/print/anatomy.data.json.

Usage: build-anatomy.py meta.json labels.json captions.json
The first two are saved replies from the Commons API; the third holds the figure captions read from
two scans of the 1918 book. A plate without any caption is named from its subject tags or the
articles that use it. One with neither gets only its plate number, never a guess."""
import collections, difflib, json, re, sys

meta, extra, scans = (json.load(open(p)) for p in sys.argv[1:4])
sizes = {p['n']: p for p in json.load(open('scripts/anatomy-plates.json'))}
SYSTEMS = [('integumentary', 'Skin, hair and nails'), ('genitourinary', 'Urinary and reproductive'), ('respiratory', 'Lungs and airways'), ('digestive', 'Digestive system'),
           ('endocrine', 'Glands'), ('sensory', 'Eye, ear and senses'), ('muscles', 'Muscles'), ('joints', 'Joints and ligaments'), ('bones', 'Bones'),
           ('cardiovascular', 'Heart and blood vessels'), ('nervous', 'Brain and nerves'), ('surface', 'Surface anatomy'), ('embryology', 'Embryology'), ('cell biology', 'Embryology')]
# Chapters of the book, for plates whose tags do not name a body system.
CHAPTERS = [(1, 71, 'Embryology'), (72, 296, 'Bones'), (297, 361, 'Joints and ligaments'), (362, 448, 'Muscles'), (449, 592, 'Heart and blood vessels'), (593, 620, 'Lymphatic system'),
            (621, 854, 'Brain and nerves'), (855, 934, 'Eye, ear and senses'), (935, 945, 'Skin, hair and nails'), (946, 975, 'Lungs and airways'), (976, 1110, 'Digestive system'),
            (1111, 1174, 'Urinary and reproductive'), (1175, 1190, 'Glands'), (1191, 1247, 'Surface anatomy')]
SKIP = re.compile(r"PD|CC-|Gray|Media|Files|Images|Anatomical plates|Superior vector|Flickr|Template|Uploaded|Pages|scan|Sobotta|Public domain|\bSVG\b|illustration|engraving|Self|Retouched|Wiki", re.I)

def tidy(text):
    text = re.sub(r'\s+([.,;:)])', r'\1', re.sub(r'\s+', ' ', text)).strip()
    # Some descriptions repeat the caption in other languages; keep the part in Latin letters.
    text = re.split(r'\s+(?:ru|de|fr|es|it|ar|pl|cs|nl|pt|ja|zh|uk)\s+(?=\S)|[\u0370-\u04ff\u0590-\u06ff\u3040-\u9fff]', text)[0].strip()
    text = re.sub(r'^(?:en|English)\s*:?\s+', '', text)
    text = re.sub(r"^(?:Description\s*)?(?:Gray'?s? ?(?:Anatomy)?|Fig(?:ure)?\.?)\s*\d*\s*[-–:.]\s*", '', text)
    return text.strip(' .;:-–')

# Letters the scans often misread.
SLIPS = [(r'\bcosta cart', 'costal cart'), (r'\bOccipita\b', 'Occipital'), (r'\banal cami\b', 'anal canal'), (r'(?<=[a-z][a-z])[!\]|](?=\s)', 'l'), (r'\b[ot][tl]ie\b|\btlie\b|\btiie\b', 'the'), (r'\bot\b', 'of'), (r'glanda\b', 'glands'), (r'\bfascis\b', 'fasciæ'), (r'\bwitb\b', 'with'), (r'\*', ''), (r'\bFIG\. \d+\s*[-–—]\s*', ''), (r'bloodvessel', 'blood vessel')]

def book(text):
    """A caption from the scanned text, without the picture lettering that sometimes runs into it."""
    text = re.sub(r'^[^A-Za-z]+', '', text)
    for wrong, right in SLIPS:
        text = re.sub(wrong, right, text)
    return tidy(re.sub(r"(?<=[a-z])['’^~*](?=[a-z])", '', text))

words = lambda t: re.findall(r'[a-zæœ]{3,}', t.lower())
known = collections.Counter(w for m in meta.values() for w in set(words(tidy(m['d']))))
for scan in scans:
    known.update(w for t in scan.values() for w in set(words(book(t))))
def quality(text):
    """Share of ordinary words: scanning mistakes make words that appear nowhere else."""
    w = words(short(text))
    return sum(known[x] > 2 for x in w) / len(w) if len(w) >= 2 else 0
FOREIGN = re.compile(r'\b(?:der|die|das|und|mit|durch|den|représentant|les|des|del|los|las|dibujo|célula|nervus|no caption|en:)\b|it enables the action', re.I)

def short(text):
    parts = re.split(r'(?<=[a-z)]{3})\.\s+(?=[A-Z(0-9])', text)
    first = parts[0]
    # "Frontal bone. Outer surface." needs both parts to tell it from its neighbours.
    for more in parts[1:]:
        if len(first) > 30 or len(more) > 50 or more.startswith('('):
            break
        first += ', ' + more[:1].lower() + more[1:].rstrip(' .')
    first = re.sub(r'\s*\((?:After|From|Modified|Redrawn|Copied|Drawn|Enlarged|Highly|Magnified|Quain|Spalteholz|Poirier|Testut|Toldt|Morris|Henle|Cunningham|His|Kollmann|Bryce|Sobotta)[^)]*\)', '', first).strip(' .,;')
    if len(first) > 84:
        first = first[:84].rsplit(' ', 1)[0].rstrip(' ,;') + '…'
    return first[:1].upper() + first[1:]

out, counts, unnamed = [], collections.Counter(), []
for key in sorted(meta, key=int):
    n, m = int(key), meta[key]
    tags = [t for t in m['c'].split('|') if t and not SKIP.search(t)]
    chapter = next(c for a, b, c in CHAPTERS if a <= n <= b)
    system = next((name for word, name in SYSTEMS if f"plates of {word}" in m['c']), chapter)
    # The book's own chapter is right for these two, which Commons files under blood vessels or nowhere.
    if chapter in ('Lymphatic system', 'Surface anatomy'):
        system = chapter
    typed = tidy(m['d'])
    if len(typed) < 9 or FOREIGN.search(typed):
        typed = ''
    scanned = max((book(scan[key]) for scan in scans if key in scan), key=quality, default='')
    if quality(scanned) < 0.7:
        scanned = ''
    # Someone's typed copy of the book's caption beats the scan of it; any other description does not.
    same = typed and scanned and difflib.SequenceMatcher(None, short(typed).lower(), short(scanned).lower()).ratio() > 0.55
    caption = typed if same or not scanned else scanned
    if caption:
        name = short(caption)
    else:
        subject = [re.sub(r'^Human ', '', t) for t in tags if len(t) < 40][:3] or extra.get(key, {}).get('use', [])[:3]
        if not subject: unnamed.append(n)
        name = short(', '.join(subject)) if subject else f'Plate {n}'
    counts[system] += 1
    out.append(dict(n=n, name=name, category=system, tags=' '.join([caption[:240], *tags, *extra.get(key, {}).get('use', [])])[:420], w=sizes[n]['w'], h=sizes[n]['h']))
repeated = collections.Counter(p['name'] for p in out)
for p in out:
    if repeated[p['name']] > 1:
        p['name'] += f" (plate {p['n']})"
json.dump(out, open('src/print/anatomy.data.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), dict(counts), 'number only:', unnamed)
