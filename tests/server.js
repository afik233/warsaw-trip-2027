// Static server for tests with a switchable "weak network" mode: GET /__mode?m=normal|hang|slow
const http = require('http'), fs = require('fs'), path = require('path');
const root = process.argv[2], port = +process.argv[3] || 8091;
let mode = 'normal';
const types = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__mode') { mode = u.searchParams.get('m'); res.end(mode); return; }
  if (mode === 'hang') return; // never answer
  const send = () => {
    let f = path.join(root, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(fs.readFileSync(f));
  };
  mode === 'slow' ? setTimeout(send, 1500) : send();
}).listen(port, () => console.log('listening ' + port));
