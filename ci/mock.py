"""Stands in for the website and Primegram: serves this copy of the store, pointed at itself, with made-up answers."""
import http.server, json, pathlib, sys

ROOT, LOG = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2])
SWAPS = {
    'https://nrtvvddlnreqskzqksss.supabase.co/rest/v1/rpc/': '/rpc/',
    'https://primegramx.co.ke/connect': 'https://example.com/connect',
    'https://zvtttwmqrdmsdiwaaqoz.supabase.co/rest/v1/rpc/': '/rpc/',
    # fixed values, so the test can answer the sign-in the page started
    'const verifier = random(32);': "const verifier = 'v'.repeat(43);",
    'const state = random(16);': "const state = 'teststate0123456';",
}
developer = None


def card():
    return {'profile': {'username': 'sample_amina', 'display_name': 'Sample Amina', 'avatar_url': None, 'is_verified': True}, 'developer': developer}


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, body, kind='application/json', status=200):
        self.send_response(status)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split('?')[0].lstrip('/')
        if path in ('store-account.js', 'store-reviews.js'):
            text = (ROOT / path).read_text()
            for old, new in SWAPS.items():
                text = text.replace(old, new)
            return self.reply(text.encode(), 'text/javascript')
        return super().do_GET()

    def do_POST(self):
        global developer
        name = self.path.rsplit('/', 1)[1]
        given = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}')
        with LOG.open('a') as log:
            log.write(json.dumps([name, given]) + '\n')
        answer = {}
        if name == 'connect_exchange':
            good = given.get('p_code') == 'testcode' and given.get('p_verifier') == 'v' * 43
            answer = {**card(), 'token': 'sample-key', 'expires_at': '2099-01-01T00:00:00Z'} if good else None
        elif name == 'connect_me':
            answer = card() if given.get('p_token') == 'sample-key' else None
        elif name == 'store_developer_save':
            developer = {'name': given['p_name'], 'email': given['p_email'], 'website': None, 'about': given['p_about'], 'status': 'pending', 'note': None}
            answer = card()
        return self.reply(json.dumps(answer).encode())


http.server.ThreadingHTTPServer(('127.0.0.1', 8000), lambda *a: Handler(*a, directory=str(ROOT))).serve_forever()
