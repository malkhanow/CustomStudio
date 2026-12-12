from datetime import date
import base64, json, re, html
from pathlib import Path
from urllib.parse import quote

SITE = 'https://custom-studio.ru'
ROOT = Path(__file__).resolve().parents[1]
CATEGORIES = ['Полезные советы','Идеи для принтов','Сравнения изделий','Технологии печати','Наши работы','Корпоративный мерч','Новости студии']
e = lambda x: html.escape(str(x),quote=True)
def dumps(x):
    return json.dumps(x,ensure_ascii=False,indent=2)+'\n'

def validate(p):
    for k,n in [('slug',90),('title',130),('intro',390),('alt',180),('body',32000)]:
        if not isinstance(p.get(k),str) or not p[k].strip() or len(p[k])>n:
            raise ValueError('Проверьте обязательные поля и длину текста')
    if not re.fullmatch('[a-z0-9]+(?:-[a-z0-9]+)*',p['slug']):raise ValueError('Проверьте адрес статьи')
    if p.get('category') not in CATEGORIES: raise ValueError('Выберите рубрику')
    date.fromisoformat(p['date'])
    if not 1<=len(p['images'])<=4:raise ValueError('Нужно от 1 до 4 фото')
    for photo in p['images']:
        if not re.fullmatch(r'/(?:uploads|blog/images)/[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp)',photo):raise ValueError('Неверный формат обложки')
    return p

def link(p):return '/blog/'+p['slug']+'/'
def when(p):return date.fromisoformat(p['date']).strftime('%d.%m.%Y')
def minutes(p):return max(1,round(len((p['body']+' '+p['intro']).split())/160))
def page(title,desc,url,body,photo,structured):
    structured=json.dumps(structured,ensure_ascii=False).replace('<','\\u003c')
    typ='article' if url!='/blog/' else 'website'
    return f'''<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)} — Custom Studio</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{SITE}{url}">
<meta property="og:type" content="{typ}"><meta property="og:locale" content="ru_RU">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}">
<meta property="og:image" content="{SITE}{photo}"><meta property="og:url" content="{SITE}{url}">
<link rel="stylesheet" href="/fonts.css"><link rel="stylesheet" href="/studio.css"><link rel="stylesheet" href="/blog/journal.css">
<link rel="icon" href="/static/d8290e55.png">
<script type="application/ld+json">{structured}</script>
<script defer src="/metrics.js"></script>
<script defer src="/blog/journal.js"></script>
</head><body>
<header><nav><a href="/" class="blogLogo"><img src="/static/d8290e55.png" width="38" height="38" alt="Custom Studio"><b>КАСТОМ<br>СТУДИЯ</b></a>
<a href="/#catalog">Каталог</a><a href="/blog/" aria-current="page">Блог</a><a class="hideSmall" href="/#contacts">Контакты</a>
<a class="navLink highlight" href="/#constructor">Конструктор</a></nav></header>
<main>{body}</main>
<footer><span>© Custom Studio · Санкт-Петербург</span><a href="/#order">Быстрый заказ ↗</a></footer>
</body></html>'''

def card(p):
    return f'''<a href="{link(p)}" data-cat="{e(p['category'])}" class="post">
<img src="{p['images'][0]}" loading="lazy" alt="{e(p['alt'])}">
<div><div class="eyebrow">{e(p['category'])}</div><h2>{e(p['title'])}</h2><p>{e(p['intro'])}</p>
<small>{when(p)} · {minutes(p)} мин чтения</small></div></a>'''

def article(p,posts):
    title=e(p['title'])
    photo=p['images'][0]
    content=[]
    for block in p['body'].strip().split('\n\n'):
        for line in block.splitlines():
            line=line.strip()
            if not line: continue
            if line.startswith('## '):content.append('<h2>'+e(line[3:])+'</h2>')
            else:content.append('<p>'+e(line)+'</p>')
    photos=''.join(f'<img loading="lazy" src="{img}" alt="{e(p["alt"])}">' for img in p['images'][1:])
    related=''.join(card(x) for x in sorted([x for x in posts if x['slug']!=p['slug']],key=lambda x:x['category']!=p['category'])[:3])
    body=f'''<article>
<a class="back" href="/blog/">← Все статьи</a>
<div class="eyebrow">{e(p['category'])} · {when(p)} · {minutes(p)} мин чтения</div>
<h1>{title}</h1><p class="lead">{e(p['intro'])}</p>
<img class="cover" src="{photo}" alt="{e(p['alt'])}">
{''.join(content)}{photos}
<div class="action"><h2>Посмотри, как будет выглядеть твой принт</h2>
<a class="solid" href="/#constructor">В конструктор ↗</a><a class="outline" href="/#catalog">Выбрать изделие</a></div>
</article><h2>Читать дальше</h2><div class="more">{related}</div>'''
    data={'@context':'https://schema.org','@type':'BlogPosting','headline':p['title'],'datePublished':p['date'],'description':p['intro'],'image':[SITE+x for x in p['images']],'articleSection':p['category'],'mainEntityOfPage':SITE+link(p),'author':{'@type':'Organization','name':'Custom Studio','url':SITE+'/'}}
    return page(p['title'],p['intro'][:175],link(p),body,photo,data)

def build(posts):
    if not posts or len(set(p['slug'] for p in posts))!=len(posts):raise ValueError('Проверьте уникальность адресов')
    posts=sorted(map(validate,posts),key=lambda p:p['date'],reverse=True)
    files={'blog/posts.json':dumps(posts)}
    for p in posts:files['blog/'+p['slug']+'/index.html']=article(p,posts)
    filters=''.join(f'<button aria-pressed="false">{e(c)}</button>' for c in CATEGORIES)
    body=f'''<div class="intro"><h1>Блог студии</h1>
<input type="search" placeholder="Поиск по статьям" aria-label="Поиск по статьям" maxlength="120"></div>
<div class="filters"><button aria-pressed="true">Все</button>{filters}</div>
<div id="feed">{''.join(map(card,posts))}</div><p role="status" id="empty" hidden>Ничего не найдено. <button id="reset">Сбросить фильтры</button></p>'''
    files['blog/index.html']=page('Блог о печати на одежде и мерче','Статьи о печати на футболках и худи, подготовке файлов, размерах и выборе изделий. Идеи и примеры работ Custom Studio в Санкт-Петербурге.','/blog/',body,posts[0]['images'][0],{'@context':'https://schema.org','@type':'Blog','name':'Блог Custom Studio','url':SITE+'/blog/','blogPost':[{'@type':'BlogPosting','headline':p['title'],'url':SITE+link(p)} for p in posts]})
    files['sitemap.xml']='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join(f'<url><loc>{SITE}{s}</loc></url>\n' for s in ['/','/blog/']+[link(p) for p in posts])+'</urlset>\n'
    return files

if __name__=='__main__':
    for name,text in build(json.loads((ROOT/'blog/posts.json').read_text('utf8'))).items():
        path=ROOT/name
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(text.encode('utf8'))
