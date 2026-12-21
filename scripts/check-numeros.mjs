/**
 * check-numeros.mjs — Kolortec muestra los números de SU cuenta, nunca uno fijo (21-dic-2026).
 * Prueba src/shared/services/telefonosCuenta.js (lo que leen el flotante, el pie, la tarjeta de
 * contacto y la ficha) y que el código no vuelva a traer un número escrito a mano.
 *   sin números (back viejo / API caída) → [] · empresa.telefonos manda sobre lo viejo ·
 *   ventas/soporte caen al de contacto · sin contacto, el enlace no existe.
 * SÓLO números verificados: uno sin verificar (o mal tipeado por la cuenta) se descarta.
 * Uso: node scripts/check-numeros.mjs
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatearTelefono, linkWhatsapp, normalizarTelefonos, telefonoDeTipo, telefonoPrincipal } from '../src/shared/services/telefonosCuenta.js'

let ok = 0
const caso = (nombre, fn) => { fn(); ok += 1; console.log(`  ✔ ${nombre}`) }
const tipos = (lista) => lista.map((t) => `${t.tipo}:${t.numero}`).join(' ')

for (const sin of [undefined, null, {}, { empresa: null }, { empresa: {} }, { empresa: { telefonos: [] } }, { whatsapp: { ventas: { phone: null, status: 'none' } } }, 'x']) {
  caso(`sin números utilizables (${JSON.stringify(sin)}) → []`, () => {
    assert.deepEqual(normalizarTelefonos(sin), [])
  })
}
caso('back viejo: empresa.telefono suelto, sin telefono_verificado → no es WhatsApp', () => {
  assert.deepEqual(normalizarTelefonos({ empresa: { telefono: '+54 11 4000-1111' } }), [])
})
caso('empresa.telefonos: ordena ventas, soporte, contacto; deja sólo dígitos; descarta los no verificados', () => {
  const lista = normalizarTelefonos({
    empresa: {
      telefonos: [
        { tipo: 'contacto', numero: '5491100000001', verificado: true },
        { tipo: 'soporte', numero: '+54 9 11 0000-0002', verificado: true },
        { tipo: 'ventas', numero: '5491100000003', verificado: true },
        { tipo: 'ventas', numero: '5491100000099', verificado: false },
        { tipo: 'soporte', numero: '5491100000098', verificado: 'si' },
        { tipo: 'contacto', numero: '5491100000097' },
      ],
    },
  })
  assert.equal(tipos(lista), 'ventas:5491100000003 soporte:5491100000002 contacto:5491100000001')
})
caso('tipo desconocido, número corto o repetido → se descartan', () => {
  const lista = normalizarTelefonos({
    empresa: {
      telefonos: [
        { tipo: 'otro', numero: '5491100000001', verificado: true },
        { tipo: 'ventas', numero: '123', verificado: true },
        { tipo: 'ventas', numero: '5491100000002', verificado: true },
        { tipo: 'ventas', numero: '5491100000002', verificado: true },
        null,
      ],
    },
  })
  assert.equal(tipos(lista), 'ventas:5491100000002')
})
caso('empresa.telefonos (aunque vacío) manda sobre whatsapp.* y empresa.telefono', () => {
  const cfg = { empresa: { telefonos: [], telefono: '5491100000009', telefono_verificado: true }, whatsapp: { ventas: { phone: '5491100000008' } } }
  assert.deepEqual(normalizarTelefonos(cfg), [])
})
caso('back intermedio: whatsapp.{canal}.phone (sólo lo manda verificado) → verificado', () => {
  const lista = normalizarTelefonos({ whatsapp: { ventas: { phone: '5491100000004', status: 'verified' }, soporte: { phone: null }, contacto: { phone: '5491100000005' } } })
  assert.equal(tipos(lista), 'ventas:5491100000004 contacto:5491100000005')
})
caso('empresa.telefono + telefono_verificado (contrato nuevo, sin lista) → contacto', () => {
  assert.equal(tipos(normalizarTelefonos({ empresa: { telefono: '5491100000006', telefono_verificado: false } })), '')
  assert.equal(tipos(normalizarTelefonos({ empresa: { telefono: '5491100000006', telefono_verificado: true } })), 'contacto:5491100000006')
  assert.equal(tipos(normalizarTelefonos({ empresa: { telefono: null, telefono_verificado: false } })), '')
})
caso('telefonoDeTipo: el propio tipo; si falta, contacto; si no hay contacto, null', () => {
  const lista = normalizarTelefonos({ empresa: { telefonos: [{ tipo: 'ventas', numero: '5491100000001', verificado: true }, { tipo: 'contacto', numero: '5491100000002', verificado: true }] } })
  assert.equal(telefonoDeTipo(lista, 'ventas').numero, '5491100000001')
  assert.equal(telefonoDeTipo(lista, 'soporte').numero, '5491100000002')
  const soloVentas = normalizarTelefonos({ empresa: { telefonos: [{ tipo: 'ventas', numero: '5491100000001', verificado: true }] } })
  assert.equal(telefonoDeTipo(soloVentas, 'soporte'), null)
  assert.equal(telefonoDeTipo([], 'ventas'), null)
})
caso('telefonoPrincipal: contacto, si no el primero, si no null', () => {
  const lista = normalizarTelefonos({ empresa: { telefonos: [{ tipo: 'soporte', numero: '5491100000002', verificado: true }, { tipo: 'ventas', numero: '5491100000001', verificado: true }] } })
  assert.equal(telefonoPrincipal(lista).tipo, 'ventas')
  assert.equal(telefonoPrincipal([]), null)
})
caso('formatearTelefono / linkWhatsapp', () => {
  assert.equal(formatearTelefono('5491155550000'), '+54 9 11 5555-0000')
  assert.equal(formatearTelefono('34600111222'), '+34600111222')
  assert.equal(linkWhatsapp('5491155550000'), 'https://wa.me/5491155550000')
  assert.equal(linkWhatsapp('5491155550000', 'Hola Kolortec!'), 'https://wa.me/5491155550000?text=Hola%20Kolortec!')
})

caso('ningún número de WhatsApp escrito a mano en src/ (wa.me/<dígitos> ni 549…)', () => {
  const raiz = fileURLToPath(new URL('../src', import.meta.url))
  const malos = []
  const recorrer = (dir) => {
    for (const nombre of readdirSync(dir)) {
      const ruta = join(dir, nombre)
      if (statSync(ruta).isDirectory()) { recorrer(ruta); continue }
      if (!/\.(jsx?|css|html)$/.test(nombre)) continue
      const lineas = readFileSync(ruta, 'utf8').split('\n')
      lineas.forEach((l, i) => { if (/wa\.me\/\d|\b549\d{9,}\b/.test(l)) malos.push(`${ruta}:${i + 1}`) })
    }
  }
  recorrer(raiz)
  assert.deepEqual(malos, [], `números fijos:\n${malos.join('\n')}`)
})

console.log(`\ncheck-numeros: ${ok} casos OK`)
