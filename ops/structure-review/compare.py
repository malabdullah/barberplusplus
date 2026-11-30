"""Compare the hash-only CI and hosted catalog inventories. No database connection."""
import collections, csv, hashlib, json, pathlib, re, sys

def sha(value):
    return hashlib.sha256(value.encode()).hexdigest()

def normalize(rows):
    records, internals, physical = {}, collections.defaultdict(list), 0
    for kind, ident, child, digest in rows:
        if not re.fullmatch(r'[0-9a-f]{64}', digest):
            raise ValueError('Invalid digest')
        if kind == 'dependency' and child == 'toast table':
            physical += 1
            continue
        if kind == 'dependency' and child == 'trigger':
            match = re.fullmatch(r'"RI_ConstraintTrigger_([ac])_[0-9]+" on (.+)', ident)
            if match:
                internals['FK ' + match[1] + ' on ' + match[2]].append(digest)
                continue
        key = (kind, ident, child)
        if key in records:
            raise ValueError('Unexpected duplicate key')
        records[key] = digest
    for group, digests in internals.items():
        records['dependency', group, 'internal FK triggers'] = sha('\n'.join(sorted(digests)))
    return records, {'toast':physical, 'fk_raw':sum(map(len,internals.values())), 'fk_groups':len(internals)}

def manifest(text):
    keys = set()
    for line in text.splitlines():
        if not line.startswith('| '):
            continue
        fields = [v.strip() for v in line.strip(' |').split('|')]
        if fields[0] in {'function','schema','table'}:
            keys.add((fields[0], fields[1].strip('`'), ''))
        elif fields[0].startswith('`'):
            parent, kind, names = fields
            for name in re.findall(r'`([^`]+)`', names):
                keys.add((kind,parent.strip('`'),name))
    if len(keys) != 536:
        raise ValueError('Unexpected manifest size')
    return keys

def schema(key):
    kind, identity, child = key
    if kind in ('role','membership','extension'):
        return '[cluster]'
    if kind in ('schema','schema access','platform bootstrap') or (kind == 'platform ACL' and child == 'schema'):
        return identity
    if kind == 'dependency':
        if ' on ' in identity:
            identity = identity.rsplit(' on ',1)[1]
        if identity.startswith('for '):
            identity = identity[4:]
    return identity.partition('.')[0] if '.' in identity else '[cluster]'

def run(work):
    hosted = json.loads((work/'hosted.json').read_text())
    if len(hosted['items']) != hosted['n']:
        raise ValueError('Incomplete hosted snapshot')
    actual, actual_norm = normalize(hosted['items'])
    allow = manifest((work/'repo/docs/test-structure-pilot-objects.md').read_text())
    for path in sorted((work/'receipts').glob('baseline-*')):
        with (path/'objects.csv').open(newline='') as f:
            baseline, norm = normalize((r['kind'],r['ident'],r['child'],r['hash']) for r in csv.DictReader(f))
        detail, totals, grouped, bykind = [],collections.Counter(),collections.defaultdict(collections.Counter),collections.defaultdict(collections.Counter)
        for key in sorted(actual.keys() | baseline.keys()):
            left,right=baseline.get(key),actual.get(key)
            category=('same' if left==right else 'baseline only' if right is None else 'pilot only' if left is None and key in allow else 'Test only' if left is None else 'changed')
            totals[category]+=1
            grouped[schema(key)][category]+=1
            bykind[key[0]][category]+=1
            if category!='same':
                detail.append([category,*key,left,right])
        stale=allow-actual.keys()
        collisions=allow & actual.keys() & baseline.keys()
        prefix=path.name
        (work/(prefix+'.diff.json')).write_text(json.dumps(detail,indent=1))
        (work/(prefix+'.summary.json')).write_text(json.dumps(dict(totals=totals,schemas=grouped,kinds=bykind,stale=sorted(stale),collisions=sorted(collisions),normalized=dict(Test=actual_norm,baseline=norm)),indent=2))
        print(prefix,dict(totals),'stale',len(stale),'collisions',len(collisions))
if __name__=='__main__':
    run(pathlib.Path(sys.argv[1]))
