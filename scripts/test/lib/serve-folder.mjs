// A web server for a test: one folder, on this computer only, on a port the system picks.
//   node serve-folder.mjs <folder> <file>    writes the port in <file> once it's listening
// It never looks up a name. Python's own server asks for this computer's full name before it answers, and where nothing
// replies to that, it waits a minute or more.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [, , folder, file] = process.argv, root = path.resolve(folder), TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };
http.createServer((request, reply) => {
  const { pathname } = new URL(request.url, 'http://127.0.0.1'), at = path.join(root, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
  fs.readFile(at, (error, body) => { reply.writeHead(error ? 404 : 200, { 'content-type': error ? 'text/plain' : TYPES[path.extname(at)] || 'application/octet-stream' }); reply.end(error ? 'Not found' : body); });
}).listen(0, '127.0.0.1', function () { fs.writeFileSync(file, String(this.address().port)); });
