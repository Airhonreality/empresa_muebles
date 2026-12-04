// DX-02: catálogo de modelos local (forma de OpenRouter) para que el guardado de topes no dependa de red externa.
import { createServer } from 'node:http'
const PUERTO = Number(process.env.DX02_PUERTO_CATALOGO ?? 3198)
const CUERPO = JSON.stringify({
  data: [
    { id: 'proveedor/con-tools', name: 'Con herramientas', pricing: { prompt: '0.0000005', completion: '0.0000015' }, context_length: 128000, supported_parameters: ['tools', 'temperature'] },
    { id: 'proveedor/gratis-cero', name: 'Gratis', pricing: { prompt: '0', completion: '0' }, context_length: 8000, supported_parameters: ['tools'] },
  ],
})
createServer((req, res) => {
  if (req.url?.startsWith('/api/v1/models')) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(CUERPO); return }
  res.writeHead(404); res.end()
}).listen(PUERTO, '127.0.0.1', () => process.stdout.write(`catalogo falso en ${PUERTO}\n`))
