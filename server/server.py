"""RailNet aggregation prototype. Localhost by default; put TLS/auth/rate limiting in front of production deployments."""
import argparse, datetime, hashlib, json, re, sqlite3, time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path

KINDS = {'good', 'fair', 'poor', 'offline'}

def valid(s):
    if not isinstance(s, dict) or s.get('v') != 1: return False
    if not re.fullmatch(r'[a-f0-9-]{36}', str(s.get('id', ''))): return False
    if not re.fullmatch(r'-?\d{1,8}:-?\d{1,8}', str(s.get('cell', ''))): return False
    if s.get('source') not in ('phone-hotspot', 'oebb-wifi', 'other') or s.get('kind') not in KINDS: return False
    if not isinstance(s.get('provider'), str) or len(s['provider']) > 80 or '|' in s['provider']: return False
    try:
        day = datetime.date.fromisoformat(s['day'])
        if abs((datetime.date.today()-day).days) > 90: return False
        if not -90 <= s['lat'] <= 90 or not -180 <= s['lon'] <= 180: return False
        for name, top in [('medianMs', 30000), ('p95Ms', 30000), ('failureRate', 1), ('speedKmh', 500)]:
            v = s.get(name)
            if v is not None and (not isinstance(v, (float, int)) or not 0 <= v <= top): return False
    except (ValueError, KeyError, TypeError): return False
    return True

class Store:
    def __init__(self, file):
        self.file = file
        with self.db() as db:
            db.execute('CREATE TABLE IF NOT EXISTS samples(id TEXT PRIMARY KEY, contributor TEXT, cell TEXT, source TEXT, provider TEXT, day TEXT, kind TEXT, at REAL, UNIQUE(contributor,cell,source,provider,day))')
    def db(self): return sqlite3.connect(self.file, timeout=10)
    def add(self, token, samples):
        contributor = hashlib.sha256(token.encode()).hexdigest()
        accepted = []
        with self.db() as db:
            db.execute('DELETE FROM samples WHERE at < ?', (time.time()-90*86400,))
            count = db.execute('SELECT count(*) FROM samples WHERE contributor=? AND at>?', (contributor,time.time()-86400)).fetchone()[0]
            for s in samples:
                if not valid(s): continue
                existing = db.execute('SELECT id FROM samples WHERE contributor=? AND cell=? AND source=? AND provider=? AND day=?', (contributor,s['cell'],s['source'],s['provider'],s['day'])).fetchone()
                if existing:
                    accepted.append(s['id']); continue
                if count >= 5000: break
                db.execute('INSERT OR IGNORE INTO samples VALUES(?,?,?,?,?,?,?,?)', (s['id'], contributor, s['cell'], s['source'], s['provider'], s['day'], s['kind'], time.time()))
                accepted.append(s['id']); count += 1
        return accepted
    def coverage(self):
        cells = {}
        with self.db() as db:
            rows = db.execute('SELECT source,provider,cell,kind,count(*),max(at) FROM samples GROUP BY source,provider,cell,kind LIMIT 100000').fetchall()
            for source, provider, cell, kind, count, at in rows:
                key = '|'.join((source,provider,cell))
                v = cells.setdefault(key, {'counts': {}, 'updatedMs':0, 'contributors':0})
                v['counts'][kind] = count; v['updatedMs'] = max(v['updatedMs'], int(at*1000))
            for source, provider, cell, count in db.execute('SELECT source,provider,cell,count(DISTINCT contributor) FROM samples GROUP BY source,provider,cell'):
                key = '|'.join((source,provider,cell))
                if key in cells: cells[key]['contributors'] = count
        return {'v':1, 'cells':cells}

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_): pass  # Do not retain IPs, credentials or request paths.
    def reply(self, code, data):
        raw=json.dumps(data).encode(); self.send_response(code); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(raw))); self.send_header('Cache-Control','no-store'); self.end_headers(); self.wfile.write(raw)
    def token(self):
        value=self.headers.get('Authorization','')
        return value[7:] if re.fullmatch(r'Bearer [a-f0-9]{64}',value) else None
    def do_GET(self):
        if not self.token(): return self.reply(401, {'error':'Token required'})
        if self.path != '/v1/coverage': return self.reply(404, {})
        self.reply(200,self.server.store.coverage())
    def do_POST(self):
        token=self.token()
        if not token: return self.reply(401, {})
        if self.path != '/v1/contributions': return self.reply(404, {})
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=262144: return self.reply(413,{})
            self.connection.settimeout(5)
            data=json.loads(self.rfile.read(n)); samples=data['samples']
            if data.get('v')!=1 or not isinstance(samples,list) or len(samples)>200: raise ValueError()
        except (ValueError,KeyError,TypeError,TimeoutError): return self.reply(400,{})
        self.reply(200,{'accepted':self.server.store.add(token,samples)})

if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('--port',type=int,default=48486); p.add_argument('--db',default='railnet.sqlite'); a=p.parse_args()
    s=ThreadingHTTPServer(('127.0.0.1',a.port),Handler); s.store=Store(a.db)
    print(f'RailNet development server: http://127.0.0.1:{a.port}',flush=True); s.serve_forever()
