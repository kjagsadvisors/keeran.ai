"""Render a shareable film study. Source links work independently of local video."""
from pathlib import Path
from urllib.parse import urlsplit
import argparse,csv,html,json
def build(table,dest,title,lead,local):
    with open(table,encoding='utf-8-sig',newline='') as fp:
        rows=list(csv.DictReader(fp))
    if not rows:
        raise ValueError('The table is empty')
    for row in rows:
        if urlsplit(row.get('source','')).scheme not in ('https','http'):
            row['source']=''
        if local and row.get('clip'):
            clip=Path(table).parent.parent/row['clip']
            if not clip.is_file():
                raise FileNotFoundError(clip)
            import os
            row['clip']=os.path.relpath(clip,Path(dest).parent)
        else:
            row['clip']=''
    data=json.dumps(rows,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
    template=Path(__file__).with_name('review.html').read_text()
    Path(dest).write_text(template.replace('@TITLE@',html.escape(title)).replace('@LEAD@',html.escape(lead)).replace('@DATA@',data),encoding='utf8')
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('ledger')
    p.add_argument('output')
    p.add_argument('--title',default='Defensive film study')
    p.add_argument('--lead',default='')
    p.add_argument('--local',action='store_true',help='Reference local clips provided in the project')
    a=p.parse_args()
    build(a.ledger,a.output,a.title,a.lead,a.local)
