import datetime, json, sqlite3, sys, re
r=json.load(sys.stdin)
db=sqlite3.connect(':memory:')
def pg_timestamp(value):
    # pg-proxy's PgTimestamp decoder expects a UTC-naive DB text value, not an ISO Z value.
    if isinstance(value,str) and re.fullmatch(r'\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)',value):
        return datetime.datetime.fromisoformat(value.replace('Z','+00:00')).astimezone(datetime.timezone.utc).replace(tzinfo=None).isoformat(sep=' ')
    return value
for name, columns in r['columns'].items():
    db.execute('CREATE TABLE "'+name+'" ('+', '.join(('"id" INTEGER PRIMARY KEY' if c == 'id' else '"'+c+'" DEFAULT CURRENT_TIMESTAMP' if c in ['createdAt','updatedAt'] else '"'+c+'"') for c in columns)+')')
    for row in r['rows'].get(name,[]):
        vals=[row.get(c) for c in columns]
        vals=[json.dumps(v,ensure_ascii=False,separators=(',',':')) if isinstance(v,(dict,list)) else pg_timestamp(v) for v in vals]
        db.execute('INSERT INTO "'+name+'" VALUES ('+','.join('?' for _ in columns)+')',vals)
sql=re.sub(r'\s+for\s+(update|share)\s*$', '',r['sql'],flags=re.I)
sql=re.sub(r'\bILIKE\b','LIKE',sql,flags=re.I)
sql=re.sub(r'\bESCAPE\s+\'\\\'','ESCAPE \'\\\'',sql,flags=re.I)
# SQLite cannot accept per-value DEFAULT. Omit only those columns, preserving the DB default.
insert=re.fullmatch(r'(insert into "[^"]+" )\(([^)]+)\)( values )\(([^)]+)\)(.*)',sql,flags=re.I)
if insert:
    cols=insert[2].split(',');values=insert[4].split(',')
    if len(cols) != len(values):
        raise RuntimeError('BF_UNSUPPORTED_INSERT_SHAPE')
    kept=[(c,v) for c,v in zip(cols,values) if v.strip().lower() != 'default']
    sql=insert[1]+'('+','.join(c for c,v in kept)+')'+insert[3]+'('+','.join(v for c,v in kept)+')'+insert[5]
try:
    q=db.execute(sql,{str(i+1):pg_timestamp(v) for i,v in enumerate(r['params'])})
    result=q.fetchall()
    rows={n:[dict(zip(cs,row)) for row in db.execute('SELECT * FROM "'+n+'"')] for n,cs in r['columns'].items()}
    print(json.dumps({'result':result,'rows':rows},ensure_ascii=False))
except Exception as e:
    print(json.dumps({'error':str(e),'sql':sql,'params':r['params']},ensure_ascii=False));sys.exit(1)
