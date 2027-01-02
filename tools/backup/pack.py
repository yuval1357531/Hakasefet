"""אורז את כל מה שב-git (ועוד תיקיית _backup פרטית) לקבצי zip של עד 7MB, גודל שה-connector של Drive מקבל.
   python tools/backup/pack.py <out-dir> <private-dir> <version>"""
import hashlib, os, subprocess, sys, zipfile

out, private, version = sys.argv[1:4]
LIMIT = 6_900_000
os.makedirs(out, exist_ok=True)
tracked = subprocess.run(['git', 'ls-files', '-z'], capture_output=True, check=True).stdout.decode('utf-8').split('\0')
items = [(f, f) for f in tracked if f and os.path.isfile(f)]
for base, _, names in os.walk(private):
    for n in names:
        p = os.path.join(base, n)
        items.append((p, '_backup/' + os.path.relpath(p, private).replace('\\', '/')))
is_code = lambda a: not a.startswith(('assets/', 'tools/mockups/', '_backup/extra/'))
groups = [[i for i in items if is_code(i[1])], [i for i in items if not is_code(i[1])]]
parts = []
for kind, group in zip(('code', 'files'), groups):
    bins = []
    for p, a in sorted(group, key=lambda i: -os.path.getsize(i[0])):
        size = os.path.getsize(p)
        for b in bins:
            if b[0] + size <= LIMIT:
                b[0] += size; b[1].append((p, a)); break
        else:
            bins.append([size, [(p, a)]])
    parts += [(kind, b[1]) for b in bins]
count = 0
for n, (kind, files) in enumerate(parts, 1):
    path = os.path.join(out, f'hakasefet-{version}-part{n:02d}of{len(parts):02d}-{kind}.zip')
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for p, a in files: z.write(p, a)
    assert zipfile.ZipFile(path).testzip() is None
    count += len(files)
    print(hashlib.sha256(open(path, 'rb').read()).hexdigest(), os.path.getsize(path), os.path.basename(path))
assert count == len(items)
print('files packed:', count)
