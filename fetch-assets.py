import json, os, urllib.request

OUT = os.path.join(os.path.dirname(__file__), 'public')
# pine_sapling_small removed in batch 4: the game never loads it (not in env.js MODELS),
# so its 17 MB .bin was pure dead weight in public/ and in every dist copy.
MODELS = ['boulder_01', 'rock_moss_set_01', 'dead_tree_trunk_02',
          'shrub_01', 'fern_02', 'wooden_barrels_01', 'modular_fort_01']
TEX = ['rocky_terrain_02']


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'arena-build/1.0'})
    return urllib.request.urlopen(req, timeout=180).read()


def api(slug):
    return json.loads(get('https://api.polyhaven.com/files/' + slug))


def dl(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 1000:
        return os.path.getsize(path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = get(url)
    with open(path, 'wb') as f:
        f.write(data)
    return len(data)


def fetch_model(slug):
    d = api(slug)
    g = d['gltf']
    res = '1k' if '1k' in g else sorted(g.keys())[0]
    entry = g[res]['gltf']
    total = 0
    n = 0
    # the .gltf itself
    total += dl(entry['url'], os.path.join(OUT, 'models', slug + '_1k.gltf')); n += 1
    # everything it references, at the same relative paths the gltf expects
    for rel, info in entry.get('include', {}).items():
        total += dl(info['url'], os.path.join(OUT, 'models', rel)); n += 1
    print(f'{slug}: {n} files, {total/1e6:.1f} MB')


def fetch_tex(slug):
    d = api(slug)
    for kind in ['Diffuse', 'nor_gl', 'Rough']:
        try:
            url = d[kind]['1k']['jpg']['url']
        except Exception:
            try:
                url = d[kind]['1k']['png']['url']
            except Exception:
                continue
        name = f'{slug}_{kind}.jpg'
        try:
            print(f'  {name}: {dl(url, os.path.join(OUT, "tex", name))/1e6:.1f} MB')
        except Exception as e:
            print('  fail', name, e)


CASTERS = ['blocky_05_wizard', 'blocky_19_princess', 'blocky_01_hero']
def fetch_casters():
    base = 'https://raw.githubusercontent.com/Vuena/free-low-poly-characters-cc0/main/'
    for n in CASTERS:
        print(n, dl(base + 'GLB/' + n + '.glb', os.path.join(OUT, 'models', 'casters', n + '.glb')))
    dl(base + 'LICENSE', os.path.join(OUT, 'models', 'casters', 'LICENSE-CC0.txt'))


if __name__ == '__main__':
    try:
        fetch_casters()
    except Exception as e:
        print('casters fail', e)
    for m in MODELS:
        try:
            fetch_model(m)
        except Exception as e:
            print('model fail', m, e)
    for t in TEX:
        try:
            fetch_tex(t)
        except Exception as e:
            print('tex fail', t, e)
