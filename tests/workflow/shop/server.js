const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }
http.createServer((request, response) => {
  const name = new URL(request.url, 'http://x').pathname
  const file = path.join(__dirname, 'site', path.normalize(name === '/' ? '/index.html' : name))
  fs.readFile(file, (error, body) => {
    response.writeHead(error ? 404 : 200, { 'content-type': error ? 'text/plain' : types[path.extname(file)] ?? 'text/plain', 'cache-control': 'no-store' })
    response.end(error ? 'Not found' : body)
  })
}).listen(process.env.PORT ?? 3000, '127.0.0.1')
