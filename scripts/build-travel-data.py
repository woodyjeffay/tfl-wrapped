#!/usr/bin/env python3
"""
Boil TfL's open data down to src/data/travel.json, the lookup behind the "who else makes this
journey" figures. Standard library only. Run with the folder holding the raw files:

    python3 -I scripts/build-travel-data.py path/to/raw

Raw files (not committed; see the README for where they come from):
    od.csv           NUMBAT origin-destination matrix by timeband, typical Tuesday to Thursday
    outputs.xlsx     NUMBAT outputs workbook (station key, line links)
    counts.xlsx      Annual station counts (entries and exits)
    sp-<mode>.json   Unified API StopPoint/Mode/<mode> for tube, dlr, overground, elizabeth-line
"""
import collections
import csv
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = Path(sys.argv[1])
M = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'


class Book:
    """A minimal .xlsx reader: sheet names, and rows as lists of strings."""

    def __init__(self, path):
        self.z = zipfile.ZipFile(path)
        self.strings = []
        if 'xl/sharedStrings.xml' in self.z.namelist():
            for si in ET.parse(self.z.open('xl/sharedStrings.xml')).getroot().findall(M + 'si'):
                self.strings.append(''.join(t.text or '' for t in si.iter(M + 't')))
        rels = {r.get('Id'): r.get('Target') for r in ET.parse(self.z.open('xl/_rels/workbook.xml.rels')).getroot()}
        sheets = ET.parse(self.z.open('xl/workbook.xml')).getroot().find(M + 'sheets')
        self.sheets = {s.get('name'): 'xl/' + rels[s.get(R + 'id')].lstrip('/').removeprefix('xl/') for s in sheets}

    def rows(self, name):
        for _, el in ET.iterparse(self.z.open(self.sheets[name])):
            if el.tag != M + 'row':
                continue
            out = []
            for c in el:
                col = 0
                for ch in re.match(r'[A-Z]+', c.get('r')).group():
                    col = col * 26 + ord(ch) - 64
                v = c.find(M + 'v')
                if c.get('t') == 'inlineStr':
                    val = ''.join(t.text or '' for t in c.iter(M + 't'))
                elif v is None:
                    val = None
                elif c.get('t') == 's':
                    val = self.strings[int(v.text)]
                else:
                    val = v.text
                out.extend([None] * (col - 1 - len(out)))
                out.append(val)
            yield out
            el.clear()


def key(name):
    """The same loose key as stationKey() in src/parse/stations.ts."""
    name = re.sub(r"[’'`.]", '', name.lower()).replace('&', ' and ')
    return re.sub(r'[^a-z0-9]+', ' ', name).strip()


mine = [s['n'] for s in json.loads((ROOT / 'src/data/stations.json').read_text())]
by_key = {key(n): n for n in mine}

# TfL's own names for stations that our list spells differently. None means "not on our list".
SPECIAL = {
    'Bank and Monument': 'Bank',
    'Edgware Road (Bak)': 'Edgware Road (Bakerloo)',
    'Edgware Road (DIS)': 'Edgware Road (Circle Line)',
    'Hammersmith (DIS)': 'Hammersmith (District & Piccadilly)',
    'Hammersmith (H&C)': 'Hammersmith (Hammersmith & City)',
    'Heathrow Terminals 123 LU': 'Heathrow Terminals 2 & 3',
    'Heathrow Terminals 2 & 3 EL': 'Heathrow Terminals 2 & 3',
}
# Stations on our list that share another's figures, because TfL counts them as one.
ALIAS = {'Monument': 'Bank'}
LABEL = {'Bank': 'Bank and Monument'}
SUFFIX = re.compile(r'\s+(LU|LO|DLR|EL|NR|TfL)$')


def to_mine(numbat_name):
    if numbat_name in SPECIAL:
        return SPECIAL[numbat_name]
    return by_key.get(key(SUFFIX.sub('', numbat_name)))


# ---- station key: NLC code -> our station name ----
book = Book(RAW / 'outputs.xlsx')
nlc = {}
unmatched = set()
for i, r in enumerate(book.rows('Station_Entries')):
    if i >= 3 and r and r[0]:
        name = to_mine(r[2])
        if name:
            nlc[r[0]] = name
        elif 'Trams' not in r[2]:
            unmatched.add(r[2])

# ---- line links, for counting stops ----
lines = []
links = set()
for i, r in enumerate(book.rows('Link_Loads')):
    if i < 3 or not r or not r[0]:
        continue
    for code, name in ((r[4], r[6]), (r[7], r[9])):
        if code not in nlc and to_mine(name):
            nlc[code] = to_mine(name)
    a, b = nlc.get(r[4]), nlc.get(r[7])
    if not a or not b or a == b:
        continue
    if r[1] not in lines:
        lines.append(r[1])
    links.add((lines.index(r[1]), *sorted((mine.index(a), mine.index(b)))))

# ---- yearly entries and exits ----
year = collections.Counter()
year_in = collections.Counter()


def week(cells):
    """A week from the typical Monday, midweek day (three of them), Friday, Saturday and Sunday."""
    mon, mid, fri, sat, sun = (float(c) if re.fullmatch(r'[\d.]+', c or '') else 0 for c in cells)
    return mon + 3 * mid + fri + sat + sun


counts = Book(RAW / 'counts.xlsx')
sheet = next(iter(counts.sheets))
for r in counts.rows(sheet):
    if len(r) > 18 and r[1] and r[1].isdigit() and re.fullmatch(r'[\d.]+', r[18] or ''):
        name = nlc.get(r[1]) or to_mine(r[3])
        if name:
            year[name] += float(r[18])
            # The yearly figure is entries and exits together; split it as a typical week splits.
            entries, exits = week(r[6:11]), week(r[11:16])
            if entries + exits > 0:
                year_in[name] += float(r[18]) * entries / (entries + exits)

# ---- journeys between each pair, typical midweek day ----
AM_PEAK = '3'  # timebands run 2 early, 3 AM peak (0700-1000), 4 midday, 5 PM peak, 6 evening, 7 late
day = collections.Counter()
am = collections.Counter()
with open(RAW / 'od.csv', newline='') as f:
    for row in csv.DictReader(f):
        a, b = nlc.get(row['mnlc_o']), nlc.get(row['mnlc_d'])
        if not a or not b or a == b:
            continue
        vol = float(row['vol'])
        day[(a, b)] += vol
        if row['tb_o'] == AM_PEAK:
            am[(a, b)] += vol

# ---- coordinates ----
coords = {}
API_NAMES = {
    'Hammersmith (Dist&Picc Line)': 'Hammersmith (District & Piccadilly)',
    'Hammersmith (H&C Line)': 'Hammersmith (Hammersmith & City)',
}
STATION_TYPES = ('NaptanMetroStation', 'NaptanRailStation')
TAIL = re.compile(r'\s+(Underground|DLR|Rail)?\s*Station$')
for mode in ('elizabeth-line', 'overground', 'dlr', 'tube'):
    data = json.loads((RAW / f'sp-{mode}.json').read_text())
    for sp in data['stopPoints'] if isinstance(data, dict) else data:
        if sp['stopType'] not in STATION_TYPES:
            continue
        plain = TAIL.sub('', sp['commonName'])
        plain = API_NAMES.get(plain, plain)
        name = by_key.get(key(plain)) or by_key.get(key(re.sub(r'\s*\(.*?\)|\s+ELL$', '', plain)))
        if name and name not in coords:
            coords[name] = (round(sp['lat'], 4), round(sp['lon'], 4))

# ---- write ----
used = sorted({n for pair in day for n in pair} | set(year) | {mine[i] for link in links for i in link[1:]})
index = {n: i for i, n in enumerate(used)}
flows = [[] for _ in used]
for (a, b), vol in sorted(day.items(), key=lambda kv: (index[kv[0][0]], index[kv[0][1]])):
    if round(vol) >= 1:
        flows[index[a]] += [index[b], round(vol), round(am[(a, b)])]

out = {
    'note': 'Built by scripts/build-travel-data.py from TfL open data. Do not edit by hand.',
    'odYear': 2024,
    'countsYear': 2025,
    # name, label where TfL's differs, latitude, longitude, yearly entries and exits, yearly entries alone
    'stations': [[n, LABEL.get(n, ''), *coords.get(n, (0, 0)), round(year.get(n, 0)), round(year_in.get(n, 0))] for n in used],
    'alias': ALIAS,
    'lines': lines,
    # line, station, station
    'links': sorted([line, index[mine[a]], index[mine[b]]] for line, a, b in links),
    # for each station in turn: destination, journeys a day, of which in the morning peak, repeated
    'flows': flows,
}
target = ROOT / 'src/data/travel.json'
target.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n')

print(f'{len(used)} stations, {sum(len(f) for f in flows) // 3} pairs, {len(links)} links, {target.stat().st_size / 1024:.0f} KB')
print('TfL stations not on our list:', sorted(unmatched))
print('Our stations with no journey figures:', [n for n in mine if n not in index and n not in ALIAS])
print('No coordinates:', [n for n in used if n not in coords])
print('No yearly count:', [n for n in used if n not in year])
print('Lines:', lines)
