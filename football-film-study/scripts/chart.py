"""Audit a defensive play ledger and join direct film observations by stable event ID."""
from pathlib import Path
import argparse, csv, collections, json

def read(path):
    with open(path,encoding='utf-8-sig',newline='') as stream:
        return list(csv.DictReader(stream))
def write(path,rows,keys):
    with path.open('w',encoding='utf-8',newline='') as stream:
        w=csv.DictWriter(stream,fieldnames=keys)
        w.writeheader()
        w.writerows(rows)
def check(condition,reason):
    if not condition:
        raise ValueError(reason)
def study(official,film,out):
    rows=read(official)
    check(rows,'Empty play log')
    game='game' if 'game' in rows[0] else 'team'
    required=set('event drive play quarter snap_clock down distance kind yards result'.split()+[game])
    check(required <= set(rows[0]),'Missing official columns '+str(required-set(rows[0])))
    ids=set()
    groups=collections.defaultdict(list)
    for r in rows:
        e=r['event']
        check(e and e not in ids,'Missing or duplicate event '+e)
        ids.add(e)
        g=groups[r[game]]
        check(r[game] and r['drive'] and r['snap_clock'],'Missing game, drive or clock for '+e)
        check(not g or int(r['play'])>int(g[-1]['play']),'Check play order at '+e)
        check(int(r['down']) in range(1,5) and int(r['distance'])>0,'Down or distance error '+e)
        check(r['kind'] in ('run','sack','pass','spike','scramble','kneel'),'Unexpected kind '+e)
        if r['kind']=='pass':
            check(r['result'] in ('complete','incomplete','TD','INT'),'Pass result missing '+e)
        int(r['yards'])
        g.append(r)
    data={}
    extras=['clip','start','end','observation']
    for f in read(film) if film else []:
        e=f['event']
        check(e in ids and e not in data,'Unknown or duplicate film event '+e)
        check(all(f.get(k,'').strip() for k in extras[:4]),'Missing evidence '+e)
        check(0<=float(f['start'])<float(f['end'])<float('inf'),'Invalid video interval '+e)
        for field in f:
            if field not in rows[0] and field not in extras:
                extras.append(field)
        data[e]=f
    check(not (set(extras+['evidence']) & set(rows[0])),'Use a clean official table')
    fields=list(rows[0])+['evidence']+extras
    for r in rows:
        item=data.get(r['event'],{})
        r['evidence']='film' if item else 'log only'
        r.update({k:item.get(k,'') for k in extras})
    pairs=[]
    report={}
    for name,g in groups.items():
        s=[]
        for i,r in enumerate(g):
            if r['kind']!='sack' or int(r['down'])>2: continue
            n=g[i+1] if i+1<len(g) and g[i+1]['drive']==r['drive'] else None
            link={'game':name,'sack_id':r['event'],'next_id':n['event'] if n else '',
                'needed':n['distance'] if n else '', 'gain':n['yards'] if n else '',
                'reached_line':int(int(n['yards'])>=int(n['distance'])) if n else '',
                'drive_result':r.get('drive_result','')}
            s.append(link)
        pairs.extend(s)
        throws=[r for r in g if r['kind'] in ('pass','spike')]
        report[name]=dict(plays=len(g),film=sum(r['evidence']=='film' for r in g),
             attempts=len(throws),pass_yards=sum(int(r['yards']) for r in throws),
             pass_td=sum(r['result']=='TD' for r in throws),sacks=sum(r['kind']=='sack' for r in g),
             early_sacks=len(s),next_play_known=sum(p['next_id']!='' for p in s),
             next_play_made_line=sum(p['reached_line']==1 for p in s))
    out=Path(out)
    out.mkdir(exist_ok=True,parents=True)
    write(out/'ledger.csv',rows,fields)
    write(out/'after-sacks.csv',pairs,['game','sack_id','next_id','needed','gain','reached_line','drive_result'])
    (out/'summary.json').write_text(json.dumps(report,indent=2)+'\n')
    return report
if __name__=='__main__':
    args=argparse.ArgumentParser(description=__doc__)
    args.add_argument('official')
    args.add_argument('--film')
    args.add_argument('--out',required=True)
    a=args.parse_args()
    print(json.dumps(study(a.official,a.film,a.out),indent=2))
