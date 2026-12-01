/**
 * check-cabeceras.mjs — las cabeceras de seguridad salen en TODAS las respuestas del contenedor.
 *
 * En nginx un `add_header` adentro de un `location` reemplaza a todos los del `server`. Así que
 * «ponerlas una vez arriba» no alcanza: cada bloque que tenga un add_header propio (todos tienen su
 * Cache-Control) tiene que repetir las cuatro. Este check lee deploy/nginx-spa.conf y lo exige.
 *
 *  1) Cada bloque con add_header (el server y cada location) lleva las cuatro cabeceras, con `always`.
 *  2) frame-ancestors permite al panel de tiendita (la vista previa de «Mi web» es un iframe) y a nadie más.
 *  3) No hay X-Frame-Options (rompería esa vista previa) y `server_tokens` está apagado.
 *  4) MUTACIÓN: se le saca una cabecera a un location en una copia y el check tiene que fallar.
 *
 *   node scripts/check-cabeceras.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const conf = readFileSync(resolve(raiz, 'deploy/nginx-spa.conf'), 'utf8').replace(/\r\n/g, '\n')

const OBLIGATORIAS = [
  ['X-Content-Type-Options', /^"nosniff"$/],
  ['Referrer-Policy', /^"strict-origin-when-cross-origin"$/],
  ['Content-Security-Policy', /^"frame-ancestors 'self' https:\/\/soytiendita\.store"$/],
  ['Strict-Transport-Security', /^"max-age=\d{7,}"$/],
]

/** Parte el archivo en bloques: el `server` (sin sus locations) y cada `location { … }`. */
function bloques(texto) {
  const sinComentarios = texto.split('\n').map((l) => l.replace(/^\s*#.*$/, '')).join('\n')
  const out = []
  let resto = sinComentarios
  const re = /location\s+[^{]+\{/g
  let m
  const locs = []
  while ((m = re.exec(sinComentarios))) {
    let i = m.index + m[0].length, prof = 1
    while (prof > 0 && i < sinComentarios.length) { if (sinComentarios[i] === '{') prof++; if (sinComentarios[i] === '}') prof--; i++ }
    locs.push({ nombre: m[0].replace(/\s*\{$/, '').trim(), cuerpo: sinComentarios.slice(m.index + m[0].length, i - 1), todo: sinComentarios.slice(m.index, i) })
  }
  for (const l of locs) resto = resto.replace(l.todo, '')
  out.push({ nombre: 'server', cuerpo: resto })
  return out.concat(locs)
}

function revisar(texto) {
  let conCabeceras = 0
  for (const b of bloques(texto)) {
    // «¿Este bloque tiene algún add_header?» se decide con el texto crudo, NO con el parseo de abajo: un
    // add_header escrito sin comillas o con comillas simples también pisa los del server, y si se lo
    // ignorara el bloque pasaría por «hereda» con las cabeceras pisadas (heimdall INF-007).
    if (!/\badd_header\s/.test(b.cuerpo)) continue // sin add_header propio: hereda los del server
    const headers = [...b.cuerpo.matchAll(/add_header\s+(\S+)\s+("[^"]*")\s*(always)?\s*;/g)].map((m) => ({ nombre: m[1], valor: m[2], always: !!m[3] }))
    conCabeceras++
    for (const [nombre, forma] of OBLIGATORIAS) {
      const h = headers.filter((x) => x.nombre === nombre)
      assert.equal(h.length, 1, `«${b.nombre}»: falta ${nombre} (o está repetida)`)
      assert.match(h[0].valor, forma, `«${b.nombre}»: valor inesperado de ${nombre}: ${h[0].valor}`)
      assert.ok(h[0].always, `«${b.nombre}»: ${nombre} sin «always» (no saldría en los 404 ni en los 301)`)
    }
  }
  return conCabeceras
}

const n = revisar(conf)
assert.ok(n >= 5, `se esperaban al menos 5 bloques con cabeceras, hay ${n}`)
console.log(`✔ los ${n} bloques con add_header llevan las cuatro cabeceras de seguridad, con «always»`)

const sinComentarios = conf.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n')
assert.doesNotMatch(sinComentarios, /X-Frame-Options/, 'X-Frame-Options rompería la vista previa del panel: se usa frame-ancestors')
assert.match(sinComentarios, /^\s*server_tokens off;/m, 'server_tokens apagado')
console.log('✔ sin X-Frame-Options (el panel muestra el sitio en un iframe) y sin anunciar la versión de nginx')

// Mutación: a un location se le saca nosniff → tiene que fallar.
const i = conf.lastIndexOf('add_header X-Content-Type-Options')
const rota = conf.slice(0, i) + '# ' + conf.slice(i)
assert.notEqual(rota, conf)
assert.throws(() => revisar(rota), /falta X-Content-Type-Options/, 'sacarle una cabecera a un location tiene que poner rojo el check')
console.log('✔ mutación: un location sin una de las cabeceras pone rojo el check')

// Segunda mutación (INF-007): un location NUEVO con un add_header sin comillas y sin las cuatro → tiene que fallar.
const j = conf.lastIndexOf('}')
const conIntruso = conf.slice(0, j) + '    location = /nuevo { add_header Cache-Control no-store always; }\n' + conf.slice(j)
assert.throws(() => revisar(conIntruso), /«location = \/nuevo»: falta X-Content-Type-Options/, 'un location nuevo con un add_header sin comillas y sin las cuatro tiene que poner rojo el check')
console.log('✔ mutación: un location nuevo con un add_header sin comillas, sin las cuatro, pone rojo el check')
