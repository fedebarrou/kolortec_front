/**
 * check-sumate-marcas.mjs — /sumate muestra las marcas asociadas REALES de la cuenta, nunca marcas escritas en el código
 * (el cliente veía «marcas fantasma» —Sonora Pro Lighting, Prostage, Espectro Brasil, Andes Lighting Co.— que no cargó y no podía sacar).
 *
 * Tres partes:
 *  1. Fuente (texto): JoinPage.jsx y JoinPartners.jsx NO pueden tener una lista de marcas escrita (PARTNERS, `domain:`,
 *     `accent:`, example.com, nombres de los fantasmas) y JoinPage tiene que tomar las marcas del hook que lee /public/marcas.
 *  2. Lógica pura (marcas-asociadas.js): vacío / basura → [], sin nombre se descarta, orden intacto, link sólo http(s) y
 *     SIN usuario/clave (SEC-801), dominio sin www.
 *  3. EJECUTADO: se carga JoinPartners.jsx con Vite (SSR) y se renderiza de verdad —sin mockear nada del componente—:
 *     · logo roto (onError → registro compartido) → se muestra el NOMBRE, no la imagen rota (REG-003);
 *     · tamaño del logo = medirLogo() con la `escala` de la marca, para 10:1, 1:2 y cuadrado (VIS-002).
 * Uso: node scripts/check-sumate-marcas.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { enlaceSeguro, dominioDeLink, marcasMostrables } from '../src/shared/utils/marcas-asociadas.js'
import { medirLogo } from '../src/shared/utils/marcas-tamano.js'

let ok = 0
const caso = (nombre, fn) => { fn(); ok += 1; console.log(`  ✔ ${nombre}`) }
const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8')

const join = leer('../src/features/join/pages/JoinPage.jsx')
const partners = leer('../src/features/join/components/JoinPartners.jsx')
const hook = leer('../src/shared/hooks/useMarcasAsociadas.js')
const servicio = leer('../src/shared/services/contentService.js')
const tira = leer('../src/features/landing/components/PartnersStrip.jsx')
const traducciones = leer('../src/shared/i18n/translations.js')

// Se miran SIN comentarios: los comentarios pueden nombrar el bug; el código no.
const sinComentarios = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')

console.log('1. fuente')
for (const [nombre, src] of [['JoinPage.jsx', join], ['JoinPartners.jsx', partners]]) {
  const codigo = sinComentarios(src)
  caso(`${nombre}: sin lista PARTNERS escrita`, () => assert.doesNotMatch(codigo, /\bPARTNERS\b/))
  caso(`${nombre}: sin example.com`, () => assert.doesNotMatch(codigo, /example\.com/i))
  caso(`${nombre}: sin los nombres de los distribuidores falsos`, () =>
    assert.doesNotMatch(codigo, /Sonora\s*Pro|ProStage|Prostage|Espectro\s*Brasil|Andes\s*Lighting/i))
  caso(`${nombre}: sin objetos de marca escritos (domain/region/accent/mark)`, () =>
    assert.doesNotMatch(codigo, /\b(domain|region|accent)\s*:\s*['"`]/))
}
caso('JoinPartners: colores del sistema (sin rgba del primary ni hex sueltos de acento/hover)', () => {
  const codigo = sinComentarios(partners)
  assert.doesNotMatch(codigo, /rgba\(244,\s*223,\s*51/)
  assert.doesNotMatch(codigo, /#f4df33|#0d0d0d/i)
  assert.match(codigo, /border-primary\/\[0\.18\]/)
  assert.match(codigo, /hover:bg-\[var\(--panel\)\]/)
})
caso('JoinPartners: vecinos legibles (>= white/60), foco visible, contador anunciable', () => {
  const codigo = sinComentarios(partners)
  assert.doesNotMatch(codigo, /text-white\/(?:[0-5]\d|[0-9])\b/, 'texto de vecinos por debajo de white/60')
  assert.match(codigo, /focus-visible:outline-2/)
  assert.match(codigo, /focus-visible:outline-primary/)
  assert.match(codigo, /aria-live="polite"/)
  assert.match(codigo, /h-6 w-6/)
})
caso('JoinPartners: vecinos "Ver marca", pausa con foco, sin giro con reduced-motion, el punto reinicia el timer', () => {
  assert.match(partners, /join\.partnersVer/)
  assert.match(partners, /onFocus=\{\(\) => setPausaFoco\(true\)\}/)
  assert.match(partners, /prefers-reduced-motion: reduce/)
  assert.match(partners, /\[pausado, reducido, total, indice\]/)
  assert.match(partners, /setTimeout/)
})
caso('el título reusa la clave de la portada (landing.partners.aria) y no queda "Distribuidores autorizados"', () => {
  assert.match(partners, /landing\.partners\.aria/)
  assert.doesNotMatch(partners, /Distribuidores autorizados|networkTitle/)
  assert.match(tira, /landing\.partners\.aria/)
})
caso('i18n: sin claves huérfanas networkEyebrow / networkBlurb ni distributors.networkTitle / visitSite (ES y EN)', () => {
  assert.doesNotMatch(traducciones, /networkEyebrow|networkBlurb/)
  const bloquesDistributors = traducciones.match(/\n {4}distributors: \{[\s\S]*?\n {4}rentals: \{/g) || []
  assert.equal(bloquesDistributors.length, 2, 'hay un bloque distributors por idioma')
  for (const b of bloquesDistributors) assert.doesNotMatch(b, /networkTitle|visitSite/)
})
caso('la tira de la portada y /sumate comparten UN registro de proporciones y usan enlaceSeguro', () => {
  assert.match(tira, /from '..\/..\/..\/shared\/hooks\/useLogoMarca'/)
  assert.doesNotMatch(sinComentarios(tira), /new Map\(\)/)
  assert.match(tira, /enlaceSeguro\(logo\.link\)/)
  assert.doesNotMatch(sinComentarios(tira), /href=\{logo\.link\}/)
  assert.match(partners, /from '..\/..\/..\/shared\/hooks\/useLogoMarca'/)
  assert.match(partners, /medirLogo\(\{ proporcion, escala: marca\.escala, contexto \}\)/)
})
caso('JoinPage toma las marcas del hook y arma el aside y la marquesina con ellas', () => {
  assert.match(join, /useMarcasAsociadas\(\)/)
  assert.match(join, /<JoinPartnersAside marcas=\{marcas\}/)
  assert.match(join, /<JoinPartnersMarquee marcas=\{marcas\}/)
})
caso('el hook lee /public/marcas por el servicio compartido (sin fetch propio)', () => {
  assert.match(hook, /getMarcasAsociadas/)
  assert.doesNotMatch(hook, /fetch\(/)
  assert.match(servicio, /export async function getMarcasAsociadas[\s\S]*?\/public\/marcas/)
})
caso('los dos bloques no dibujan nada con la lista vacía', () => {
  assert.equal((partners.match(/if \(total === 0\) return null/g) || []).length, 2)
})
caso('los logos llevan loading="lazy", onError y alt = nombre; los links rel noopener noreferrer', () => {
  assert.match(partners, /alt=\{activa\.name\}|alt=\{m\.name\}/)
  assert.match(partners, /loading="lazy"/)
  assert.match(partners, /onError=\{\(\) => anotarLogoRoto/)
  assert.ok((partners.match(/rel="noopener noreferrer"/g) || []).length >= 2)
})

console.log('2. lógica pura')
caso('enlaceSeguro: http(s) pasa normalizado; javascript:, data:, vacío y basura no', () => {
  assert.equal(enlaceSeguro('https://audioluz.com'), 'https://audioluz.com/')
  assert.equal(enlaceSeguro('  http://a.com/x '), 'http://a.com/x')
  for (const malo of ['javascript:alert(1)', 'data:text/html,x', '', '   ', null, undefined, 42, 'no es url']) {
    assert.equal(enlaceSeguro(malo), null, String(malo))
  }
})
caso('enlaceSeguro (SEC-801): rechaza usuario y/o clave en la URL', () => {
  for (const malo of ['https://usuario:clave@sitio.com/', 'http://admin@sitio.com', 'https://:solo-clave@sitio.com', 'https://a%40b:c@sitio.com']) {
    assert.equal(enlaceSeguro(malo), null, malo)
  }
  assert.equal(enlaceSeguro('https://sitio.com/path?u=a@b.com'), 'https://sitio.com/path?u=a@b.com')
  assert.equal(dominioDeLink('https://usuario:clave@sitio.com/'), '')
})
caso('dominioDeLink: host sin www.; sin link → vacío', () => {
  assert.equal(dominioDeLink('https://www.audioluz.com.ar/tienda'), 'audioluz.com.ar')
  assert.equal(dominioDeLink('javascript:x'), '')
  assert.equal(dominioDeLink(null), '')
})
caso('marcasMostrables: no-array / vacío → [] (la cuenta sin marcas o la API caída no muestran nada)', () => {
  for (const v of [null, undefined, {}, 'x', 0, []]) assert.deepEqual(marcasMostrables(v), [])
})
caso('marcasMostrables: descarta sin nombre, conserva orden y escala, limpia el link', () => {
  const r = marcasMostrables([
    { name: 'B', logo: '/b.png', link: 'https://b.com', escala: 1.4 },
    { name: '  ', logo: '/x.png', link: null },
    null,
    { name: 'A', logo: '', link: 'javascript:alert(1)' },
    { logo: '/y.png' },
  ])
  assert.deepEqual(r.map((m) => m.name), ['B', 'A'])
  assert.equal(r[0].link, 'https://b.com/')
  assert.equal(r[0].escala, 1.4)
  assert.equal(r[1].logo, null)
  assert.equal(r[1].link, null)
})
caso('marcasMostrables: 1, 3 y 57 marcas pasan enteras', () => {
  for (const n of [1, 3, 57]) {
    const lista = Array.from({ length: n }, (_, i) => ({ name: `M${i}`, logo: `/m${i}.png`, link: null }))
    assert.equal(marcasMostrables(lista).length, n)
  }
})

console.log('3. ejecutado (JoinPartners.jsx renderizado con Vite SSR)')
const vite = await createServer({
  configFile: false,
  plugins: [react()],
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
})
try {
  const { JoinPartnersAside, JoinPartnersMarquee } = await vite.ssrLoadModule('/src/features/join/components/JoinPartners.jsx')
  const reg = await vite.ssrLoadModule('/src/shared/hooks/useLogoMarca.js')
  const marquesina = (marcas) => renderToStaticMarkup(createElement(JoinPartnersMarquee, { marcas }))
  const caja = (marcas) => renderToStaticMarkup(createElement(JoinPartnersAside, { marcas }))
  const estiloDe = (html, src) => {
    const m = html.match(new RegExp(`<img[^>]*src="${src.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}"[^>]*>`))
    assert.ok(m, `no se encontró <img src="${src}">`)
    return m[0]
  }
  const medida = (img) => {
    const w = img.match(/width:(\d+|auto)/)?.[1]
    const h = img.match(/height:(\d+|auto)/)?.[1]
    return { w, h }
  }
  const M = (n, logo, escala = 1) => ({ name: `Marca ${n}`, logo, link: null, escala })

  caso('sin proporción conocida: alto base × escala (como la portada antes de cargar)', () => {
    reg.reiniciarLogosMarca()
    const html = marquesina([M(1, '/l/a.png', 1.4)])
    assert.equal(medida(estiloDe(html, '/l/a.png')).h, String(medirLogo({ proporcion: null, escala: 1.4, contexto: 'tienda' }).h))
  })
  for (const [nombre, r] of [['10:1', 10], ['1:2', 0.5], ['cuadrado 1:1', 1]]) {
    for (const escala of [1, 1.4, 0.7]) {
      caso(`logo ${nombre} escala ${escala}: la marquesina lo mide con medirLogo() (${JSON.stringify(medirLogo({ proporcion: r, escala, contexto: 'tienda' }))})`, () => {
        reg.reiniciarLogosMarca()
        reg.anotarProporcion('/l/p.png', r)
        const esperado = medirLogo({ proporcion: r, escala, contexto: 'tienda' })
        const got = medida(estiloDe(marquesina([M(1, '/l/p.png', escala)]), '/l/p.png'))
        assert.equal(got.w, String(esperado.w))
        assert.equal(got.h, String(esperado.h))
      })
    }
  }
  caso('la escala de la marca se respeta: 1,4 mide más que 0,7 (mismo logo)', () => {
    reg.reiniciarLogosMarca()
    reg.anotarProporcion('/l/e.png', 2)
    const chico = Number(medida(estiloDe(marquesina([M(1, '/l/e.png', 0.7)]), '/l/e.png')).h)
    const grande = Number(medida(estiloDe(marquesina([M(1, '/l/e.png', 1.4)]), '/l/e.png')).h)
    assert.ok(grande > chico * 1.5, `${grande} vs ${chico}`)
  })
  caso('un logo 10:1 ya no queda de ~13px de alto (piso de la fórmula compartida)', () => {
    reg.reiniciarLogosMarca()
    reg.anotarProporcion('/l/x.png', 10)
    const { h } = medida(estiloDe(marquesina([M(1, '/l/x.png', 1)]), '/l/x.png'))
    assert.ok(Number(h) >= 17, `alto ${h}`)
  })
  caso('en la caja el logo principal se acota al ancho de la columna (max-width 100%) y sigue la proporción', () => {
    reg.reiniciarLogosMarca()
    reg.anotarProporcion('/l/w.png', 10)
    const img = estiloDe(caja([M(1, '/l/w.png')]), '/l/w.png')
    assert.match(img, /max-width:100%/)
    assert.match(img, /height:auto/)
    assert.equal(medida(img).w, String(medirLogo({ proporcion: 10, escala: 1, contexto: 'tira' }).w))
  })
  caso('la caja: logo 10:1 ya no queda en una columna de ~100px (13px de alto): mide como en la portada, a todo el ancho', () => {
    reg.reiniciarLogosMarca()
    reg.anotarProporcion('/l/w.png', 10)
    const { w, h } = medirLogo({ proporcion: 10, escala: 1, contexto: 'tira' })
    assert.ok(h >= 30 && w >= 250, `${w}x${h}`)
    const html = caja([M(1, '/l/w.png'), M(2, '/l/b.png'), M(3, '/l/c.png')])
    assert.equal((html.match(/<img/g) || []).length, 1, 'sólo el logo principal; los vecinos son el nombre')
    assert.match(html, /grid-cols-\[1fr_auto_1fr\]/)
  })
  caso('REG-003 marquesina: logo que dio 404 → se muestra el NOMBRE, no la imagen', () => {
    reg.reiniciarLogosMarca()
    const marcas = [M(1, '/l/ok.png'), M(2, '/l/404.png')]
    assert.match(marquesina(marcas), /<img[^>]*src="\/l\/404\.png"/, 'antes del error se pide el logo')
    reg.anotarLogoRoto('/l/404.png')
    const html = marquesina(marcas)
    assert.doesNotMatch(html, /src="\/l\/404\.png"/)
    assert.match(html, /<span[^>]*>Marca 2<\/span>/)
    assert.match(html, /src="\/l\/ok\.png"/, 'el logo sano sigue')
  })
  caso('REG-003 caja: logo roto → sin imagen rota ni hueco de logo; el nombre sigue escrito', () => {
    reg.reiniciarLogosMarca()
    reg.anotarLogoRoto('/l/404.png')
    const html = caja([M(1, '/l/404.png')])
    assert.doesNotMatch(html, /<img/)
    assert.match(html, />Marca 1</)
  })
  caso('marca sin logo: la marquesina muestra el nombre', () => {
    reg.reiniciarLogosMarca()
    assert.match(marquesina([{ name: 'Sin logo', logo: null, link: null, escala: 1 }]), /<span[^>]*>Sin logo<\/span>/)
  })
  caso('listas vacías: ni la caja ni la marquesina dibujan nada', () => {
    assert.equal(caja([]), '')
    assert.equal(marquesina([]), '')
  })
  caso('57 marcas: la caja usa contador con texto para lector de pantalla (posición y nombre) en región aria-live', () => {
    reg.reiniciarLogosMarca()
    const marcas = Array.from({ length: 57 }, (_, i) => M(i + 1, `/l/${i}.png`))
    const html = caja(marcas)
    assert.match(html, /<p[^>]*aria-live="polite"[^>]*>/)
    assert.match(html, /Marca 1 de 57: Marca 1/)
    assert.doesNotMatch(html, /aria-current/)
  })
  caso('3 marcas: puntos de 24×24 con el punto adentro y vecinos "Ver marca: X"', () => {
    reg.reiniciarLogosMarca()
    const html = caja([M(1, '/l/1.png'), M(2, '/l/2.png'), M(3, '/l/3.png')])
    assert.match(html, /aria-label="Ver marca: Marca 3"/)
    assert.match(html, /aria-label="Ver marca: Marca 2"/)
    assert.equal((html.match(/h-6 w-6/g) || []).length, 3)
    assert.doesNotMatch(html, /Visitar sitio: Marca [23]"/)
  })
} finally {
  await vite.close()
}

console.log(`\n${ok} casos OK`)
