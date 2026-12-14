/**
 * check-footer-carga.mjs — el pie se muestra una sola vez y su tira de fotos tiene tope.
 *
 *  1) UNIDAD   — src/shared/utils/tiraDelPie.js: recorta al tope, saca las fotos rotas y completa con las
 *                que siguen; acepta urls y { src, video }; una galería que no es lista da vacío.
 *  2) FUENTES  — FooterSection usa el helper y no se muestra hasta tener sus datos (o el tiempo máximo).
 *  3) MUTACIÓN — una COPIA del helper sin el recorte (el bug: 200 fotos, 400 imágenes por página) tiene
 *                que poner rojo el caso.
 *
 *   node scripts/check-footer-carga.mjs
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as real from '../src/shared/utils/tiraDelPie.js'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const leer = (rel) => readFileSync(resolve(raiz, rel), 'utf8')
const GALERIA = Array.from({ length: 200 }, (_, i) => (i % 2 ? { src: `https://cdn/${i}.jpg`, video: null } : `https://cdn/${i}.jpg`))

function unidad(mod) {
  assert.equal(mod.MAX_FOTOS_TIRA, 30, 'tope de la tira')
  const tira = mod.fotosDeLaTira(GALERIA, new Set())
  assert.equal(tira.length, 30, 'con 200 fotos la tira muestra 30')
  assert.deepEqual(tira, GALERIA.slice(0, 30), 'son las primeras, en su orden')
  const sinRotas = mod.fotosDeLaTira(GALERIA, new Set(['https://cdn/0.jpg', 'https://cdn/1.jpg']))
  assert.equal(sinRotas.length, 30, 'las rotas se reemplazan con las que siguen')
  assert.equal(sinRotas[0], 'https://cdn/2.jpg', 'una rota (url o { src }) no se muestra')
  assert.equal(mod.fotosDeLaTira(GALERIA.slice(0, 4), new Set()).length, 4, 'con pocas fotos van todas')
  assert.deepEqual(mod.fotosDeLaTira(null, new Set()), [], 'sin galería, vacío')
}

unidad(real)

const pie = leer('src/features/landing/components/FooterSection.jsx')
assert.match(pie, /fotosDeLaTira\(footerData\.gallery, rotas\)/, 'el pie recorta la galería con el helper')
assert.match(pie, /aria-busy=\{!listo\}/, 'el pie avisa que está cargando')
assert.match(pie, /listo \? undefined : \{ visibility: 'hidden' \}/, 'el pie no se ve hasta estar listo')
assert.match(pie, /setTimeout\(mostrar, ESPERA_MAXIMA_MS\)/, 'si un dato no llega, el pie se muestra igual')
assert.equal((pie.match(/useEffect\(/g) || []).length, 1, 'un solo efecto pide los datos: no hay pedidos sueltos que lo redibujen')

const dir = mkdtempSync(join(tmpdir(), 'tira-'))
try {
  const roto = join(dir, 'tiraDelPie.mjs')
  writeFileSync(roto, leer('src/shared/utils/tiraDelPie.js').replace('return sanas.slice(0, max)', 'return sanas'))
  const mutado = await import(pathToFileURL(roto).href)
  assert.throws(() => unidad(mutado), 'sin el recorte el caso tiene que fallar')
} finally {
  rmSync(dir, { recursive: true, force: true })
}

console.log('check-footer-carga: OK')
