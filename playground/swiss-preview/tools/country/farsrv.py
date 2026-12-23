# local helper for tools/farhouses.html?cells=…: hands out the house tiles, the list of cells that are ready, and stores the results
import sys,os,json,gzip,struct,threading
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
SRC,OUT,IX=sys.argv[1:4]; b=gzip.open(IX).read(); n=struct.unpack('<I',b[:4])[0]; cells={}
def lv(lon,lat):
    p=(lat*3600-169028.66)/1e4; l=(lon*3600-26782.5)/1e4
    return 2600072.37+211455.93*l-10938.51*l*p-.36*l*p*p, 1200147.07+308807.95*p+3745.25*l*l+76.63*p*p
for s in json.loads(b[4:4+n]):
    k=s['path'].split('/')[1]
    for i,v in enumerate(b[4+n+s['o']:4+n+s['o']+s['n']]):
        if v:
            for q in range(8):
                if v>>q&1:
                    j=i*8+q; x,y=s['x0']+j%s['w'],s['y0']+j//s['w']; E,N=lv(s['lon0']+(x+.5)*s['dlon'],s['lat0']+(y+.5)*s['dlat']); cells.setdefault((int(E//4000),int(N//4000)),[]).append(f'{k}_{x}_{y}.b3dm')
class H(SimpleHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(self,*a): pass
    def end_headers(self): self.send_header('Access-Control-Allow-Origin','*'); self.send_header('Access-Control-Allow-Headers','*'); super().end_headers()
    def do_GET(self):
        if not self.path.startswith('/cells.json'): return super().do_GET()
        have=set(os.listdir(SRC)); done=set(os.listdir(OUT)); L=[c for c,t in cells.items() if f'{c[0]}_{c[1]}.bin' not in done and all(f in have for f in t)]
        L.sort(key=lambda c:abs(c[0]-660.75)+abs(c[1]-311.75)); d=json.dumps(L).encode(); self.send_response(200); self.send_header('Content-Length',str(len(d))); self.end_headers(); self.wfile.write(d)
    def do_POST(self):
        d=self.rfile.read(int(self.headers['Content-Length'])); open(f'{OUT}/{os.path.basename(self.path)}','wb').write(d); self.send_response(200); self.send_header('Content-Length','0'); self.end_headers()
    def do_OPTIONS(self): self.send_response(204); self.end_headers()
class V(ThreadingHTTPServer): request_queue_size=512; daemon_threads=True
print(len(cells),'cells',flush=True); os.chdir(SRC); V(('127.0.0.1',8776),H).serve_forever()
