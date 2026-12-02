import argparse
import base64
import json
from pathlib import Path

SOURCE = Path(__file__).resolve().parent
OUTPUT = SOURCE.parent / '上海2026落叶不扫地图.html'
CARD_NAMES = {1: '局门路', 7: '巨鹿路', 6: '安亭路', 2: '思南路', 20: '美兰湖', 31: '袜子弄'}


def read_json(name):
    return json.loads((SOURCE / name).read_text(encoding='utf-8'))


def pack(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')


def pack_photo(photo, web):
    image = photo['url']
    if not web:
        raw = (SOURCE / 'photos' / photo['file']).read_bytes()
        if not raw.startswith(b'\xff\xd8') or not raw.endswith(b'\xff\xd9'):
            raise ValueError(f"Invalid JPEG: {photo['file']}")
        image = 'data:image/jpeg;base64,' + base64.b64encode(raw).decode('ascii')
    return dict(
        image=image,
        label=photo['label'],
        when=f"{photo['pubDate']} 发布 · {photo['kind']} · 拍摄日未注明",
        source=photo['sourceUrl'],
        credit=photo['credit'],
    )


def pack_spot(spot):
    note = spot['note']
    if spot['address'] not in note:
        note += ' ' + spot['address'] + '。'
    return dict(name=spot['name'], note=note, coordinate=spot.get('point'), navUrl=spot['navUrl'])


def build(output, web):
    features = read_json('sh-leaf-features.json')
    stories = {story['id']: story for story in read_json('sh-autumn-photo-research.json')['stories']}
    walks = read_json('sh-autumn-walk-research.json')['outings']
    basemap = read_json('sh-autumn-basemap.json')
    basemap['neighborhoods'] = read_json('sh-autumn-neighborhoods.json')
    basemap['labels'].extend([
        dict(name='黄浦江', coordinates=[121.504, 31.254], category='water'),
        dict(name='苏州河', coordinates=[121.429, 31.238], category='water'),
    ])
    cards = []
    for walk in walks:
        road_id = walk['roadIds'][0]
        story = stories[road_id]
        photos = [pack_photo(photo, web) for photo in walk['photos'] if 'file' in photo]
        if not photos:
            raise ValueError(f'缺少本地实拍图：{story["name"]}')
        summary = story['teaser']
        if road_id == 1:
            summary += ' 2026年12月1日的报道记录了当时的银杏黄叶。'
        nearby = ' → '.join(walk['steps'][1:]) + '。' + walk['time'] + '。'
        if story['nearby'] and story['nearby'][0]['name'] not in nearby:
            nearby += ' ' + story['nearby'][0]['tip']
        cards.append(dict(
            id=road_id,
            label=CARD_NAMES[road_id],
            neighborhood=story['area'],
            summary=summary,
            photos=photos,
            spots=[pack_spot(spot) for spot in walk['spots']],
            transit=story['entry'],
            navUrl=walk['start']['navUrl'],
            source=walk['spots'][0]['sourceUrl'],
            nearby=nearby,
        ))

    assert len(features['features']) == 45 and len(cards) == 6
    assert sum(len(card['spots']) for card in cards) == 13
    template = (SOURCE / 'template.html').read_text(encoding='utf-8')
    sections = dict(
        LEAFLET_LICENSE=(SOURCE / 'leaflet.LICENSE').read_text(encoding='utf-8'),
        LEAFLET_CSS=(SOURCE / 'leaflet.css').read_text(encoding='utf-8'),
        LEAFLET_JS=(SOURCE / 'leaflet.js').read_text(encoding='utf-8'),
        FEATURES=pack(features),
        BASEMAP=pack(basemap),
        GUIDE=pack(dict(cards=cards)),
        APP=(SOURCE / 'app.js').read_text(encoding='utf-8'),
    )
    for key, value in sections.items():
        token = f'__{key}__'
        assert template.count(token) == 1, key
        template = template.replace(token, value)
    output.write_text(template, encoding='utf-8')
    print(f'{output} ({output.stat().st_size} bytes)')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--web', action='store_true', help='Use source-hosted photos for the public site')
    parser.add_argument('--output', type=Path, default=OUTPUT)
    args = parser.parse_args()
    build(args.output, args.web)
