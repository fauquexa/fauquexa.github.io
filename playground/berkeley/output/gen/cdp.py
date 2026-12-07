"""Minimal headless-Chrome driver over the DevTools protocol (stdlib only), with request rewriting.

    with Chrome() as c:
        c.rewrite = lambda url: ('url', new_url) | ('body', status, bytes, content_type) | None   # for requests under /berkeley/output/
        c.navigate('http://localhost:8765/playground/berkeley.html?...')
        c.ev('1+1')

ONE Chrome at a time across all agents: take the scratchpad chrome.lock first (see the project notes). Needs the local
server on port 8765. Refuses to start with under 3 GB free on C:. The temp profile is deleted on exit.
"""
import subprocess, os, tempfile, shutil, json, time, socket, base64, struct, urllib.request

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


class Chrome:
    def __init__(self, size=(1600, 900), gpu=True):
        free = shutil.disk_usage('C:/').free / 2**30
        if free < 3:
            raise SystemExit(f'only {free:.1f} GB free on C:, not running')
        self.size, self.gpu, self.rewrite, self.mid, self.buf, self.logs = size, gpu, None, 0, b'', []

    def __enter__(self):
        self.port = 9300 + os.getpid() % 500
        self.ud = tempfile.mkdtemp(prefix='cdp_')
        flags = [CHROME, '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-timer-throttling',
                 '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', f'--user-data-dir={self.ud}',
                 f'--window-size={self.size[0]},{self.size[1]}', f'--remote-debugging-port={self.port}', 'about:blank']
        if self.gpu:
            flags[2:2] = ['--use-angle=d3d11', '--enable-gpu', '--enable-gpu-rasterization', '--ignore-gpu-blocklist']
        self.p = subprocess.Popen(flags, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(60):
            try:
                tabs = json.load(urllib.request.urlopen(f'http://127.0.0.1:{self.port}/json')); break
            except Exception:
                time.sleep(0.5)
        ws = [t for t in tabs if t.get('type') == 'page'][0]['webSocketDebuggerUrl']
        path = ws.split(f':{self.port}', 1)[1]
        self.s = socket.create_connection(('127.0.0.1', self.port))
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall(f'GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n'.encode())
        while b'\r\n\r\n' not in self.buf:
            self.buf += self.s.recv(4096)
        self.buf = self.buf.split(b'\r\n\r\n', 1)[1]
        self.call('Page.enable'); self.call('Runtime.enable')
        return self

    def __exit__(self, *a):
        try: self.p.kill()
        except Exception: pass
        for _ in range(20):
            time.sleep(1); shutil.rmtree(self.ud, ignore_errors=True)
            if not os.path.exists(self.ud): break

    def _rd(self, n):
        while len(self.buf) < n:
            self.buf += self.s.recv(1 << 20)
        r, self.buf = self.buf[:n], self.buf[n:]; return r

    def _send(self, obj):
        d = json.dumps(obj).encode(); m = os.urandom(4); h = bytes([0x81])
        h += bytes([0x80 | len(d)]) if len(d) < 126 else bytes([0x80 | 126]) + struct.pack('>H', len(d)) if len(d) < 65536 else bytes([0x80 | 127]) + struct.pack('>Q', len(d))
        mm = (m * (len(d) // 4 + 1))[:len(d)]
        self.s.sendall(h + m + (int.from_bytes(d, 'big') ^ int.from_bytes(mm, 'big')).to_bytes(len(d), 'big'))

    def _recv(self):
        data = b''
        while True:
            b0, b1 = self._rd(2); n = b1 & 0x7f
            if n == 126: n = struct.unpack('>H', self._rd(2))[0]
            elif n == 127: n = struct.unpack('>Q', self._rd(8))[0]
            data += self._rd(n)
            if b0 & 0x80: return json.loads(data.decode('utf-8', 'replace'))

    def _event(self, r):
        m = r.get('method')
        if m == 'Fetch.requestPaused':
            p = r['params']; rid = p['requestId']; act = self.rewrite(p['request']['url']) if self.rewrite else None
            if act is None:
                self._send_nowait('Fetch.continueRequest', requestId=rid)
            elif act[0] == 'url':
                self._send_nowait('Fetch.continueRequest', requestId=rid, url=act[1])
            else:
                _, status, body, ctype = act
                self._send_nowait('Fetch.fulfillRequest', requestId=rid, responseCode=status, body=base64.b64encode(body).decode(),
                                  responseHeaders=[{'name': 'Content-Type', 'value': ctype}])
        elif m == 'Runtime.consoleAPICalled':
            self.logs.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:400])

    def _send_nowait(self, method, **params):
        self.mid += 1; self._send({'id': self.mid, 'method': method, 'params': params})

    def call(self, method, **params):
        self.mid += 1; me = self.mid; self._send({'id': me, 'method': method, 'params': params})
        while True:
            r = self._recv()
            if r.get('id') == me:
                if 'error' in r: raise RuntimeError(f'{method}: {r["error"]}')
                return r.get('result', {})
            self._event(r)

    def pump(self, secs):
        """Keep handling events (request rewrites, console) for a while."""
        import select
        t0 = time.time()
        while time.time() - t0 < secs:
            if self.buf or select.select([self.s], [], [], 0.2)[0]:
                self._event(self._recv())

    def ev(self, expr, await_promise=False):
        r = self.call('Runtime.evaluate', expression=expr, returnByValue=True, awaitPromise=await_promise)
        if 'exceptionDetails' in r: raise RuntimeError(json.dumps(r['exceptionDetails'])[:600])
        return r.get('result', {}).get('value')

    def navigate(self, url, inject=None):
        if self.rewrite:
            self.call('Fetch.enable', patterns=[{'urlPattern': '*berkeley/output/*'}])
        if inject:
            self.call('Page.addScriptToEvaluateOnNewDocument', source=inject)
        self.call('Page.navigate', url=url)

    def wait_for(self, expr, timeout=300, every=2):
        t0 = time.time()
        while time.time() - t0 < timeout:
            self.pump(every)
            if self.ev(expr): return round(time.time() - t0, 1)
        raise TimeoutError(expr)

    def screenshot(self, path):
        d = self.call('Page.captureScreenshot', format='png').get('data')
        open(path, 'wb').write(base64.b64decode(d))
