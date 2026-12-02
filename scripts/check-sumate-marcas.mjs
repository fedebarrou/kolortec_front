/**
 * check-sumate-marcas.mjs — /sumate muestra las marcas asociadas REALES de la cuenta, nunca marcas escritas en el código
 * (el cliente veía «marcas fantasma» —Sonora Pro Lighting, Prostage, Espectro Brasil, Andes Lighting Co.— que no cargó y no podía sacar).
 *
 * Tres partes:
 *  1. Fuente (texto): JoinPage.jsx NO puede tener una lista de marcas escrita (PARTNERS, `domain:`, `accent:`, example.com,
 *     nombres de los fantasmas), toma las marcas del hook que lee /public/marcas y las dibuja con la MISMA tira de la portada
 *     (PartnersStrip), con la misma regla de «Nombre de la marca» (name_position). Dic-2026: se fue la caja con carrusel.
 *  2. Lógica pura (marcas-asociadas.js): vacío / basura → [], sin nombre se descarta, orden intacto, link sólo http(s) y
 *     SIN usuario/clave (SEC-801), dominio sin www.
 *  3. EJECUTADO: se carga PartnersStrip.jsx con Vite (SSR) y se renderiza de verdad —sin mockear nada del componente—:
 *     · logo roto (onError → registro compartido) → se muestra el NOMBRE, no la imagen rota (REG-003);
 *     · nombre a la derecha / abajo / oculto según name_position;
 *     · tamaño del logo = medirLogo() con la `escala` de la marca (VIS-002).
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
const hook = leer('../src/shared/hooks/useMarcasAsociadas.js')
const servicio = leer('../src/shared/services/contentService.js')
const tira = leer('../src/features/landing/components/PartnersStrip.jsx')
const traducciones = leer('../src/shared/i18n/translations.js')

// Se miran SIN comentarios: los comentarios pueden nombrar el bug; el código no.
const sinComentarios = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')

console.log('1. fuente')
{
  const codigo = sinComentarios(join)
  caso('JoinPage.jsx: sin lista PARTNERS escrita', () => assert.doesNotMatch(codigo, /\bPARTNERS\b/))
  caso('JoinPage.jsx: sin example.com', () => assert.doesNotMatch(codigo, /example\.com/i))
  caso('JoinPage.jsx: sin los nombres de los distribuidores falsos', () =>
    assert.doesNotMatch(codigo, /Sonora\s*Pro|ProStage|Prostage|Espectro\s*Brasil|Andes\s*Lighting/i))
  caso('JoinPage.jsx: sin objetos de marca escritos (domain/region/accent/mark)', () =>
    assert.doesNotMatch(codigo, /\b(domain|region|accent)\s*:\s*['"`]/))
  caso('JoinPage.jsx: sin restos de la vista previa ni de la caja con carrusel', () => {
    assert.doesNotMatch(join, /VistaPrevia|TEMPORAL|JoinPartners|useSearchParams/)
    assert.throws(() => leer('../src/features/join/components/JoinPartners.jsx'))
  })
}
caso('JoinPage toma las marcas del hook y las dibuja con la tira de la portada, centrado', () => {
  assert.match(join, /useMarcasAsociadas\(\)/)
  assert.match(join, /<PartnersStrip logos=\{marcas\} \/>/)
  assert.match(join, /marcas\.length > 0 \?/, 'sin marcas no queda el envoltorio vacío de la tira')
  assert.doesNotMatch(join, /py-\[clamp/, 'el aire de abajo lo pone la tira: no se suma dos veces')
  assert.match(join, /mx-auto w-full max-w-\[760px\]/)
})
caso('la tira usa el registro compartido de logos, enlaceSeguro y anota el logo roto', () => {
  assert.match(tira, /from '..\/..\/..\/shared\/hooks\/useLogoMarca'/)
  assert.doesNotMatch(sinComentarios(tira), /new Map\(\)/)
  assert.match(tira, /enlaceSeguro\(logo\.link\)/)
  assert.doesNotMatch(sinComentarios(tira), /href=\{logo\.link\}/)
  assert.match(tira, /onError=\{\(\) => anotarLogoRoto\(src\)\}/)
  assert.match(tira, /rel="noreferrer noopener"/)
  assert.match(tira, /landing\.partners\.aria/)
})
caso('teclado: la tira se frena con el foco adentro, el foco se ve y el item enfocado se trae a la vista', () => {
  const css = leer('../src/index.css')
  assert.match(css, /\.kt-marquee:has\(:focus-visible\) \.kt-marquee-track \{\s*animation-play-state: paused;/)
  assert.doesNotMatch(css, /\.kt-marquee:focus-within \.kt-marquee-track/, 'el foco de un click con mouse no frena la tira')
  assert.match(css, /\.kt-marquee-item-clientlogo:focus-visible \{\s*outline: 2px solid var\(--primary\);/)
  assert.match(tira, /onFocus=\{alEnfocar\} onBlur=\{alDesenfocar\}/)
  assert.match(tira, /matches\(':focus-visible'\)/)
})
caso('el hook lee /public/marcas por el servicio compartido (sin fetch propio)', () => {
  assert.match(hook, /getMarcasAsociadas/)
  assert.doesNotMatch(hook, /fetch\(/)
  assert.match(servicio, /export async function getMarcasAsociadas[\s\S]*?\/public\/marcas/)
})
caso('getMarcasAsociadas lleva name_position del web-config, por la ruta compartida (con token de vista previa)', () => {
  const fn = servicio.match(/export async function getMarcasAsociadas[\s\S]*?\n}\r?\n/)?.[0] || ''
  assert.match(fn, /fetchWithFallback\(webConfigPath\(\), null\)/)
  assert.match(fn, /normalizarNamePosition\(webConfig\?\.section_card_styles\?\.marcas\?\.name_position\)/)
})
caso('i18n: sin claves huérfanas de la caja (partnersVer/Visitar/Marca/De, networkEyebrow/Blurb/Title, visitSite)', () => {
  assert.doesNotMatch(traducciones, /networkEyebrow|networkBlurb|partnersVer|partnersVisitar|partnersMarca|partnersDe/)
  const bloquesDistributors = traducciones.match(/\n {4}distributors: \{[\s\S]*?\n {4}rentals: \{/g) || []
  assert.equal(bloquesDistributors.length, 2, 'hay un bloque distributors por idioma')
  for (const b of bloquesDistributors) assert.doesNotMatch(b, /networkTitle|visitSite/)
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

console.log('3. ejecutado (PartnersStrip.jsx renderizado con Vite SSR)')
const vite = await createServer({
  configFile: false,
  plugins: [react()],
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
})
try {
  const { default: PartnersStrip } = await vite.ssrLoadModule('/src/features/landing/components/PartnersStrip.jsx')
  const reg = await vite.ssrLoadModule('/src/shared/hooks/useLogoMarca.js')
  const tiraHtml = (logos) => renderToStaticMarkup(createElement(PartnersStrip, { logos }))
  const imgDe = (html, src) => {
    const m = html.match(new RegExp(`<img[^>]*src="${src.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}"[^>]*>`))
    assert.ok(m, `no se encontró <img src="${src}">`)
    return m[0]
  }
  const medida = (img) => ({ w: img.match(/width:(\d+|auto)/)?.[1], h: img.match(/height:(\d+|auto)/)?.[1] })
  const M = (n, logo, extra = {}) => ({ name: `Marca ${n}`, logo, link: null, escala: 1, ...extra })

  caso('lista vacía: la tira no dibuja nada', () => {
    assert.equal(tiraHtml([]), '')
  })
  caso('sin name_position: nombre a la derecha del logo (como siempre)', () => {
    reg.reiniciarLogosMarca()
    const html = tiraHtml([M(1, '/l/a.png')])
    assert.match(html, /<span>Marca 1<\/span>/)
    assert.doesNotMatch(html, /clientlogo--abajo/)
  })
  caso("name_position 'no': sólo el logo, el nombre pasa al alt", () => {
    reg.reiniciarLogosMarca()
    const html = tiraHtml([M(1, '/l/a.png', { namePosition: 'no' })])
    assert.doesNotMatch(html, /<span>Marca 1<\/span>/)
    assert.match(imgDe(html, '/l/a.png'), /alt="Marca 1"/)
  })
  caso("name_position 'abajo': nombre visible en columna", () => {
    reg.reiniciarLogosMarca()
    const html = tiraHtml([M(1, '/l/a.png', { namePosition: 'abajo' })])
    assert.match(html, /clientlogo--abajo/)
    assert.match(html, /<span>Marca 1<\/span>/)
  })
  caso("REG-003: logo que dio 404 → se muestra el NOMBRE, no la imagen (aun con name_position 'no')", () => {
    reg.reiniciarLogosMarca()
    const marcas = [M(1, '/l/ok.png', { namePosition: 'no' }), M(2, '/l/404.png', { namePosition: 'no' })]
    assert.match(tiraHtml(marcas), /<img[^>]*src="\/l\/404\.png"/, 'antes del error se pide el logo')
    reg.anotarLogoRoto('/l/404.png')
    const html = tiraHtml(marcas)
    assert.doesNotMatch(html, /src="\/l\/404\.png"/)
    assert.match(html, /<span>Marca 2<\/span>/)
    assert.match(html, /src="\/l\/ok\.png"/, 'el logo sano sigue')
  })
  caso('marca sin logo: muestra el nombre', () => {
    reg.reiniciarLogosMarca()
    assert.match(tiraHtml([{ name: 'Sin logo', logo: null, link: null, escala: 1, namePosition: 'no' }]), /<span>Sin logo<\/span>/)
  })
  for (const [nombre, r] of [['10:1', 10], ['1:2', 0.5], ['cuadrado 1:1', 1]]) {
    for (const escala of [1, 1.4, 0.7]) {
      caso(`logo ${nombre} escala ${escala}: se mide con medirLogo() contexto tira`, () => {
        reg.reiniciarLogosMarca()
        reg.anotarProporcion('/l/p.png', r)
        const esperado = medirLogo({ proporcion: r, escala, contexto: 'tira' })
        const got = medida(imgDe(tiraHtml([M(1, '/l/p.png', { escala })]), '/l/p.png'))
        assert.equal(got.w, String(esperado.w))
        assert.equal(got.h, String(esperado.h))
      })
    }
  }
  caso('las copias de un link salen del orden de Tab y no se leen (aria-hidden + tabindex -1); el original no', () => {
    reg.reiniciarLogosMarca()
    const html = tiraHtml([M(1, '/l/a.png', { link: 'https://a.com' })])
    const links = html.match(/<a [^>]*>/g) || []
    assert.ok(links.length >= 2, `links: ${links.length}`)
    assert.doesNotMatch(links[0], /aria-hidden|tabindex/)
    for (const l of links.slice(1)) { assert.match(l, /aria-hidden="true"/); assert.match(l, /tabindex="-1"/) }
  })
  caso('link con usuario y clave (SEC-801): el item no es un link', () => {
    reg.reiniciarLogosMarca()
    const html = tiraHtml([M(1, '/l/a.png', { link: 'https://u:c@sitio.com/' })])
    assert.doesNotMatch(html, /<a /)
  })
} finally {
  await vite.close()
}

console.log(`\n${ok} casos OK`)
