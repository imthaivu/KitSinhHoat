import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 3000;
const SSE_PATH = '/__live-reload';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const IGNORED_PARTS = new Set(['.git', 'node_modules', 'scripts']);

const LIVE_RELOAD_SNIPPET = `
<script>
window.addEventListener('load', () => {
  const es = new EventSource('${SSE_PATH}');
  window.addEventListener('pagehide', () => es.close());
  window.addEventListener('beforeunload', () => es.close());
  es.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.type === 'css') {
      const links = document.querySelectorAll('link[rel="stylesheet"]');
      let updated = false;
      for (const link of links) {
        const href = link.getAttribute('href');
        if (!href || href.startsWith('http://') || href.startsWith('https://')) continue;
        const url = new URL(link.href);
        if (url.pathname.endsWith(data.file) || data.file.endsWith(url.pathname)) {
          url.searchParams.set('v', Date.now());
          link.href = url.toString();
          updated = true;
        }
      }
      if (!updated) location.reload();
      return;
    }
    if (data.type === 'reload') {
      es.close();
      location.reload();
    }
  };
  es.onerror = () => {
    // Reconnect automatically via EventSource; avoid console spam while restarting.
  };
});
</script>
`;

const clients = new Set();

function broadcast(payload) {
  const message = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    res.write(message);
  }
}

function injectLiveReload(html) {
  const lower = html.toLowerCase();
  const bodyIdx = lower.lastIndexOf('</body>');
  if (bodyIdx !== -1) {
    return html.slice(0, bodyIdx) + LIVE_RELOAD_SNIPPET + html.slice(bodyIdx);
  }
  return html + LIVE_RELOAD_SNIPPET;
}

function isIgnored(relPath) {
  if (!relPath) return true;
  const parts = relPath.split(/[\\/]/);
  return parts.some((part) => IGNORED_PARTS.has(part) || part.startsWith('.'));
}

function resolveFilePath(urlPath) {
  const decoded = decodeURIComponent(urlPath);
  const safePath = path.normalize(decoded).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.join(ROOT, safePath);
  if (!fullPath.startsWith(ROOT)) return null;
  return fullPath;
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`);

  if (reqUrl.pathname === SSE_PATH) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let filePath = resolveFilePath(reqUrl.pathname);
  if (!filePath) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (statErr, stats) => {
    if (statErr) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Not Found');
      return;
    }

    if (stats.isDirectory()) {
      if (!reqUrl.pathname.endsWith('/')) {
        res.writeHead(301, {
          Location: `${reqUrl.pathname}/${reqUrl.search}`,
          'Cache-Control': 'no-store',
        });
        res.end();
        return;
      }
      filePath = path.join(filePath, 'index.html');
    }

    fs.readFile(filePath, (readErr, content) => {
      if (readErr) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      let body = content;

      if (ext === '.html' || ext === '.htm') {
        body = Buffer.from(injectLiveReload(content.toString('utf8')), 'utf8');
      }

      const isStaticAsset = ['.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.mp3', '.wav', '.ogg', '.woff', '.woff2', '.ttf'].includes(ext);
      const cacheHeaders = isStaticAsset
        ? { 'Cache-Control': 'public, max-age=3600' }
        : {
            'Cache-Control': 'no-store, no-cache, must-revalidate',
            Pragma: 'no-cache',
            Expires: '0',
          };

      res.writeHead(200, {
        'Content-Type': contentType,
        ...cacheHeaders,
        'Content-Length': body.length,
      });

      if (req.method === 'HEAD') {
        res.end();
      } else {
        res.end(body);
      }
    });
  });
});

let debounceTimer = null;
let pendingChanges = new Map();

function scheduleBroadcast(relPath) {
  const normalized = relPath.replace(/\\/g, '/');
  const ext = path.extname(normalized).toLowerCase();
  const type = ext === '.css' ? 'css' : 'reload';
  pendingChanges.set(normalized, type);

  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    const entries = [...pendingChanges.entries()];
    pendingChanges.clear();

    const needsFullReload = entries.some(([, t]) => t === 'reload');
    if (needsFullReload) {
      console.log(`[reload] ${entries.map(([f]) => f).join(', ')}`);
      broadcast({ type: 'reload', files: entries.map(([f]) => f) });
    } else {
      for (const [file] of entries) {
        console.log(`[css] ${file}`);
        broadcast({ type: 'css', file: `/${file}` });
      }
    }
  }, 80);
}

try {
  fs.watch(ROOT, { recursive: true }, (_eventType, filename) => {
    if (!filename) return;
    if (isIgnored(filename)) return;
    scheduleBroadcast(filename);
  });
} catch (err) {
  console.warn('[warn] fs.watch failed:', err.message);
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Try: PORT=3001 npm run dev`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  console.log(`\n  KitSinhHoat dev server (live reload enabled)`);
  console.log(`  ➜  Local:   http://${HOST}:${PORT}/`);
  console.log(`  ➜  Mật Thư: http://${HOST}:${PORT}/kits/matthu/\n`);
});

process.on('SIGINT', () => {
  for (const res of clients) res.end();
  server.close(() => process.exit(0));
});
