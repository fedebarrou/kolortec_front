/**
 * check-vista-previa.mjs — la vista previa del borrador (contrato CONTRATO-VISTA-PREVIA.md).
 *
 *  1) UNIDAD   — src/shared/utils/vistaPrevia.js: el token sale de la URL y se guarda en
 *                sessionStorage; el header `X-Vista-Previa` va sólo con token (nunca vacío); con
 *                token no hay caché; el token no sale en la ruta que va a analytics.
 *  2) FUENTES  — contentService manda el header desde buildHeaders, saltea `_publicFetchCache` y
 *                pide `no-store`; PublishGate usa el token (no una bandera); tracking lo filtra;
 *                nada loguea el token.
 *  3) MUTACIÓN — se rompe una COPIA del helper (el header sale vacío / la caché sigue activa / el
 *                POST lleva el header / el token queda en la barra) y la unidad tiene que ponerse roja.
 *
 * Correcciones de revisión (joan REG-002, sekh SEC-002): el header y el salto de caché sólo en
 * GET/HEAD; el token sale de la barra tras guardarse; no viaja en `?preview_token=` de web-config
 * ni en el `destino` del login.
 *
 *   node scripts/check-vista-previa.mjs
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as real from '../src/shared/utils/vistaPrevia.js'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const leer = (rel) => readFileSync(resolve(raiz, rel), 'utf8').replace(/\r\n/g, '\n')

function storageFalso(inicial = {}) {
  const datos = new Map(Object.entries(inicial))
  return {
    getItem: (k) => (datos.has(k) ? datos.get(k) : null),
    setItem: (k, v) => void datos.set(k, String(v)),
    removeItem: (k) => void datos.delete(k),
    datos,
  }
}

const TOKEN = 'abc123DEF456ghi789'

/** Un `window` mínimo: location + history.replaceState que actualiza la ubicación. */
function ventanaFalsa(url, storage) {
  const u = new URL(url)
  const w = {
    location: { href: u.href, pathname: u.pathname, search: u.search, hash: u.hash },
    sessionStorage: storage,
    history: {
      state: { idx: 3, key: 'k' },
      llamadas: [],
      replaceState(estado, titulo, destino) {
        this.llamadas.push({ estado, destino })
        const n = new URL(destino, 'https://kolortec.com.ar')
        Object.assign(w.location, { href: n.href, pathname: n.pathname, search: n.search, hash: n.hash })
      },
    },
  }
  return w
}

function unidad(m) {
  // Token en la URL: se lee y se guarda en sessionStorage.
  const ss = storageFalso()
  assert.equal(m.resolverToken(`https://kolortec.com.ar/productos?preview=${TOKEN}`, ss), TOKEN)
  assert.equal(ss.datos.get('kt:preview'), TOKEN, 'se guarda el TOKEN, no una bandera')

  // Navegando (sin ?preview en la URL) el token sigue.
  assert.equal(m.resolverToken('https://kolortec.com.ar/contacto', ss), TOKEN)
  // Sin token en ningún lado: ''.
  assert.equal(m.resolverToken('https://kolortec.com.ar/', storageFalso()), '')
  // Un token nuevo en la URL pisa al guardado (se rotó).
  assert.equal(m.resolverToken('https://x.com/?preview=otroTokenNuevo99', ss), 'otroTokenNuevo99')
  // Storage bloqueado: no explota; vale sólo lo que trae la URL.
  const roto = { getItem() { throw new Error('bloqueado') }, setItem() { throw new Error('bloqueado') } }
  assert.equal(m.resolverToken(`https://x.com/?preview=${TOKEN}`, roto), TOKEN)
  assert.equal(m.resolverToken('https://x.com/', roto), '')

  // Header: con token va; sin token (o con basura) NO va, ni vacío.
  assert.deepEqual(m.cabeceraVistaPrevia(TOKEN), { 'X-Vista-Previa': TOKEN })
  for (const nada of ['', null, undefined, '   ', 'con espacio', 'acentó', 'a\nb']) {
    assert.deepEqual(m.cabeceraVistaPrevia(nada), {}, `sin header para ${JSON.stringify(nada)}`)
  }

  // Caché: sólo sin token. Con token, `no-store` también para el navegador.
  assert.equal(m.puedeUsarCache(''), true)
  assert.equal(m.puedeUsarCache(TOKEN), false)
  assert.deepEqual(m.opcionesDeFetch(TOKEN), { cache: 'no-store' })
  assert.deepEqual(m.opcionesDeFetch(''), {})

  // REG-002 — el header y el salto de caché son SÓLO de GET/HEAD: un POST no lleva el header.
  for (const lee of ['GET', 'get', 'HEAD', undefined]) {
    assert.deepEqual(m.cabeceraVistaPrevia(TOKEN, lee), { 'X-Vista-Previa': TOKEN }, `${lee} lleva el header`)
    assert.deepEqual(m.opcionesDeFetch(TOKEN, lee), { cache: 'no-store' }, `${lee} salta la caché`)
    assert.equal(m.puedeUsarCache(TOKEN, lee), false, `${lee} no usa la caché con token`)
  }
  for (const escribe of ['POST', 'post', 'PUT', 'PATCH', 'DELETE']) {
    assert.deepEqual(m.cabeceraVistaPrevia(TOKEN, escribe), {}, `${escribe} NO lleva el header`)
    assert.deepEqual(m.opcionesDeFetch(TOKEN, escribe), {}, `${escribe} no cambia las opciones de fetch`)
    assert.equal(m.puedeUsarCache(TOKEN, escribe), true, `${escribe} no toca la caché`)
  }

  // SEC-002 — la ruta pierde el token y conserva el resto TAL CUAL (sin re-codificar), hash incluido.
  assert.equal(m.sinTokenVistaPrevia(`/p?q=a%20b&preview=${TOKEN}&z=1#h`), '/p?q=a%20b&z=1#h')
  assert.equal(m.sinTokenVistaPrevia(`/p?%70review=${TOKEN}&z=1`), '/p?z=1', 'el nombre codificado también')
  assert.equal(m.sinTokenVistaPrevia(`/p?preview=${TOKEN}`), '/p', 'no queda un `?` huérfano')
  assert.equal(m.sinTokenVistaPrevia('/p?preview_otro=1&z=1'), '/p?preview_otro=1&z=1', 'otro parámetro que empieza igual no se toca')

  // SEC-002 — el token sale de la barra después de guardarse; conserva query, hash e history.state.
  const w1 = (globalThis.window = ventanaFalsa(`https://kolortec.com.ar/productos?cat=luces&preview=${TOKEN}#fotos`, storageFalso()))
  assert.equal(m.tokenVistaPrevia(), TOKEN)
  assert.equal(w1.sessionStorage.datos.get('kt:preview'), TOKEN, 'primero se guarda')
  assert.equal(w1.history.llamadas.length, 1, 'se reemplaza la URL una sola vez')
  assert.equal(w1.history.llamadas[0].destino, '/productos?cat=luces#fotos', 'queda el resto de la query y el hash')
  assert.deepEqual(w1.history.llamadas[0].estado, { idx: 3, key: 'k' }, 'history.state (react-router) se conserva')
  assert.ok(!w1.location.href.includes(TOKEN), 'la barra ya no tiene el token')
  assert.equal(m.tokenVistaPrevia(), TOKEN, 'el token sigue vigente desde sessionStorage')
  assert.equal(w1.history.llamadas.length, 1, 'ya limpia: no vuelve a reemplazar')

  // Storage bloqueado: NO se saca de la barra (se perdería en la próxima recarga).
  const w2 = (globalThis.window = ventanaFalsa(`https://kolortec.com.ar/?preview=${TOKEN}`, roto))
  assert.equal(m.tokenVistaPrevia(), TOKEN)
  assert.equal(w2.history.llamadas.length, 0, 'sin storage el token se queda en la URL')

  // Sin token en la URL no se toca la barra.
  const w3 = (globalThis.window = ventanaFalsa('https://kolortec.com.ar/productos?cat=luces#a', storageFalso()))
  assert.equal(m.tokenVistaPrevia(), '')
  assert.equal(w3.history.llamadas.length, 0)
  delete globalThis.window

  // Analytics: la ruta pierde el token y conserva el resto.
  assert.equal(m.sinTokenVistaPrevia(`/?preview=${TOKEN}`), '/')
  assert.equal(m.sinTokenVistaPrevia(`/productos?cat=luces&preview=${TOKEN}`), '/productos?cat=luces')
  assert.equal(m.sinTokenVistaPrevia(`/p?preview=${TOKEN}&a=1#fotos`), '/p?a=1#fotos')
  assert.equal(m.sinTokenVistaPrevia('/productos?cat=luces'), '/productos?cat=luces')
  assert.ok(!m.sinTokenVistaPrevia(`/x?preview=${TOKEN}`).includes(TOKEN))
}

// 1) UNIDAD sobre el real
unidad(real)

// 2) FUENTES
const cs = leer('src/shared/services/contentService.js')
assert.match(cs, /function buildHeaders\(metodo = 'GET'\)/, 'buildHeaders sabe el método')
assert.match(cs, /Object\.assign\(headers, cabeceraVistaPrevia\(tokenVistaPrevia\(\), metodo\)\)/, 'buildHeaders suma X-Vista-Previa según el método')
assert.match(cs, /if \(!puedeUsarCache\(tokenVistaPrevia\(\)\)\) \{\s+try \{\s+return await fetchJson\(path\)/, 'con token fetchWithFallback saltea _publicFetchCache')
assert.match(cs, /\.\.\.opcionesDeFetch\(tokenVistaPrevia\(\), 'GET'\)/, 'fetchJson (GET) pide cache: no-store con token')
const pedidos = [...cs.matchAll(/fetch\(`\$\{API_BASE_URL\}[^`]*`, \{[^}]*?headers: ([^,\n]+)/g)].map((m) => m[1])
assert.ok(pedidos.length >= 8, `hay pedidos a /api/public (${pedidos.length})`)
assert.ok(pedidos.every((h) => /^buildHeaders\(/.test(h)), `todos los fetch usan buildHeaders: ${pedidos}`)
// REG-002: cada pedido dice su método a buildHeaders; los POST no llevan el header.
const conMetodo = [...cs.matchAll(/method: '(\w+)',\s+headers: (buildHeaders\([^)]*\))/g)]
assert.ok(conMetodo.length >= 6, `hay POST con método explícito (${conMetodo.length})`)
for (const [, metodo, llamada] of conMetodo) assert.equal(llamada, `buildHeaders('${metodo}')`, `un ${metodo} no puede pedir el header de lectura`)
assert.match(cs, /method,\s+headers: buildHeaders\(method\)/, 'publicRequest pasa su método')
assert.equal([...cs.matchAll(/method: 'POST'/g)].length, conMetodo.filter((c) => c[1] === 'POST').length, 'ningún POST quedó sin buildHeaders(\'POST\')')
// SEC-002: web-config no lleva el token en la URL (va por header) ni el login en el destino.
assert.doesNotMatch(cs, /preview_token/, 'contentService ya no manda ?preview_token=')
assert.match(cs, /function webConfigPath\(\) \{[^}]*return '\/public\/web-config'\s*\}/, 'web-config se pide sin query')
assert.match(cs, /sinTokenVistaPrevia\(redirect\)/, 'getGoogleAuthUrl saca el token del redirect')
assert.match(leer('src/shared/components/LoginDialog.jsx'), /const destino = sinTokenVistaPrevia\(window\.location\.pathname \+ window\.location\.search\)/, 'el destino del diálogo no lleva el token')
assert.match(leer('src/main.jsx'), /tokenVistaPrevia\(\)\s+const rootEl/, 'se limpia la barra antes de que el router lea la URL')
const pg = leer('src/shared/components/PublishGate.jsx')
assert.match(pg, /tokenVistaPrevia\(\)/, 'PublishGate lee el token')
assert.match(pg, /olvidarVistaPrevia\(\)/, 'PublishGate lo olvida cuando el back no lo reconoce')
assert.doesNotMatch(pg, /localStorage\.[gs]etItem\(\s*['"]kt:preview['"]/, 'el token NO va a localStorage')
assert.match(leer('src/shared/services/tracking.js'), /sinTokenVistaPrevia\(location\.pathname \+ location\.search\)/, 'analytics no recibe el token')
for (const f of ['src/shared/utils/vistaPrevia.js', 'src/shared/services/contentService.js', 'src/shared/components/PublishGate.jsx', 'src/shared/services/tracking.js']) {
  const lineas = leer(f).split('\n').filter((l) => /console\.\w+\(/.test(l) && /token|preview/i.test(l) && !/event_type/.test(l))
  assert.equal(lineas.length, 0, `${f} no loguea el token: ${lineas.join(' | ')}`)
}

// 3) MUTACIÓN: la copia rota tiene que ponerse roja
const tmp = mkdtempSync(join(tmpdir(), 'vp-'))
try {
  const fuente = leer('src/shared/utils/vistaPrevia.js')
  const mutaciones = {
    'header vacío sin token': fuente.replace('return t && esLectura(metodo) ? { [HEADER]: t } : {}', 'return { [HEADER]: t }'),
    'la caché sigue activa': fuente.replace('return !(limpiarToken(token) && esLectura(metodo))', 'return true'),
    'el token queda en analytics': fuente.replace('nombreDeParametro(p) !== PARAM_URL', 'true'),
    'el POST lleva el header': fuente.replace("return m === 'GET' || m === 'HEAD'", 'return true'),
    'el token queda en la barra': fuente.replace('window.history.replaceState(window.history.state, \'\', limpia)', 'void limpia'),
    'la barra pierde el hash': fuente.replace('const limpia = sinTokenVistaPrevia(actual)', 'const limpia = sinTokenVistaPrevia(pathname + search)'),
    'se saca de la barra sin guardarlo': fuente.replace('storage?.getItem(CLAVE_TOKEN) !== token', 'false'),
  }
  for (const [nombre, codigo] of Object.entries(mutaciones)) {
    assert.notEqual(codigo, fuente, `la mutación «${nombre}» tiene que cambiar algo`)
    const archivo = join(tmp, `${nombre.replace(/\W+/g, '_')}.mjs`)
    writeFileSync(archivo, codigo)
    const mod = await import(pathToFileURL(archivo).href)
    assert.throws(() => unidad(mod), undefined, `la mutación «${nombre}» tendría que fallar`)
  }
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

console.log('check-vista-previa: OK')
