import http from 'node:http'
import {createReadStream} from 'node:fs'
import {stat} from 'node:fs/promises'
import {resolve, extname, sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {networkInterfaces} from 'node:os'
import {attachRooms} from './rooms.js'

const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json'}

export async function createArenaServer(options = {}) {
  let vite
  if (options.dev) {
    const {createServer} = await import('vite')
    vite = await createServer({configLoader:'native',server:{middlewareMode:true,hmr:false}})
  }
  const dist = resolve('dist')
  const server = http.createServer(async (req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','same-origin')
    res.setHeader('X-Frame-Options','DENY')
    if (req.url === '/healthz') {
      res.writeHead(200,{'Content-Type':'application/json'})
      res.end('{"status":"ok"}')
      return
    }
    if (vite) {
      vite.middlewares(req,res,() => { res.writeHead(404); res.end() })
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405)
      res.end()
      return
    }
    try {
      const path = decodeURIComponent(new URL(req.url,'http://localhost').pathname)
      const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path))
      if (!file.startsWith(dist + sep) || !(await stat(file)).isFile()) throw new Error()
      res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https: wss: ws:; base-uri 'none'; frame-ancestors 'none'; object-src 'none'")
      res.setHeader('Content-Type',types[extname(file)] || 'application/octet-stream')
      res.setHeader('Cache-Control',path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
      if (req.method === 'HEAD') res.end()
      else createReadStream(file).on('error',() => res.destroy()).pipe(res)
    } catch {
      res.writeHead(404)
      res.end('Arquivo indisponível.')
    }
  })
  const rooms = attachRooms(server, options)
  return {server, ...rooms, close:async () => { await rooms.close(); await vite?.close() }}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.HOST || '127.0.0.1'
  const port = Number(process.env.PORT || 3000)
  const origin = process.env.PUBLIC_ORIGIN
  if (origin && (new URL(origin).protocol !== 'https:' || new URL(origin).origin !== origin)) {
    throw new Error('PUBLIC_ORIGIN deve ser a origem HTTPS completa, sem caminho ou barra final.')
  }
  const app = await createArenaServer({dev:process.argv.includes('--dev'), dataDir:process.env.DATA_DIR,
    origin, rankingEnabled:process.env.ENABLE_RANKING === '1'})
  app.server.listen(port,host,() => {
    console.log('Ludo Arena disponível na porta ' + app.server.address().port + '.')
    if (host === '0.0.0.0') for (const entries of Object.values(networkInterfaces())) {
      for (const entry of entries) if (entry.family === 'IPv4' && !entry.internal) console.log('LAN: http://' + entry.address + ':' + port)
    }
  })
}
