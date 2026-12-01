/**
 * check-login.mjs — el inicio de sesión de clientes.
 *
 *  1) UNIDAD   — src/shared/utils/loginRoute.js: a dónde se vuelve después de entrar (sólo paths del
 *                propio sitio), qué se le dice a quien vuelve de Google con un error, y la limpieza
 *                del mail y del código.
 *  2) FUENTES  — el sitio RENUEVA la sesión (antes moría a los 15 minutos); el ingreso es UN diálogo
 *                para todo el sitio con Google y código al mail; /login queda de respaldo y muestra
 *                el error de Google.
 *  3) MUTACIÓN — se rompe una COPIA del helper (acepta cualquier destino: el open redirect) y la
 *                unidad tiene que ponerse roja.
 *
 *   node scripts/check-login.mjs
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as real from '../src/shared/utils/loginRoute.js'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const leer = (rel) => readFileSync(resolve(raiz, rel), 'utf8').replace(/\r\n/g, '\n')

function unidad(mod) {
  // Destinos del propio sitio: pasan tal cual.
  for (const ok of ['/', '/producto/123', '/descargas?tipo=manual', '/soporte/guias/una-nota#parte']) {
    assert.equal(mod.destinoSeguro(ok), ok, `destino propio: ${ok}`)
  }
  // Todo lo que apunta afuera (o no es un path) cae en la home.
  for (const malo of [
    'https://sitio-falso.com', '//sitio-falso.com', '/\\sitio-falso.com', 'sitio-falso.com', 'javascript:alert(1)',
    '', null, undefined, 42, '/login', '/login?volver=/login', '/ruta\ncon-salto',
  ]) {
    assert.equal(mod.destinoSeguro(malo), '/', `destino rechazado: ${JSON.stringify(malo)}`)
  }
  assert.equal(mod.rutaLogin('/producto/123?x=1'), '/login?volver=%2Fproducto%2F123%3Fx%3D1')
  assert.equal(mod.rutaLogin('/'), '/login', 'desde la home no hace falta recordar nada')
  assert.equal(mod.rutaLogin('https://sitio-falso.com'), '/login')

  assert.equal(mod.errorDeLogin(null), null, 'sin ?error= no hay aviso')
  assert.equal(mod.errorDeLogin(''), null)
  assert.equal(mod.errorDeLogin('email_no_verificado')[0], 'pages.login.errors.emailNoVerificado')
  assert.equal(mod.errorDeLogin('auth_denied')[0], 'pages.login.errors.denegado')
  assert.equal(mod.errorDeLogin('oauth_state')[0], 'pages.login.errors.vencido')
  assert.equal(mod.errorDeLogin('cualquier-cosa-<script>')[0], 'pages.login.errors.generico', 'un código desconocido nunca se muestra crudo')
  assert.equal(mod.errorDeLogin('constructor')[0], 'pages.login.errors.generico', 'no se confunde con propiedades heredadas')

  assert.equal(mod.normalizarMail('  Ana@Outlook.COM '), 'ana@outlook.com')
  assert.ok(mod.mailValido('ana@outlook.com'))
  for (const malo of ['', 'ana', 'ana@', 'ana@outlook', 'a b@outlook.com', '@outlook.com']) {
    assert.ok(!mod.mailValido(malo), `mail inválido: ${malo}`)
  }
  // Texto con forma de ataque: nada de esto es un mail ni un código.
  for (const malo of [
    "' OR '1'='1", "x@x.com' OR 1=1 --", 'a@b.com\r\nBcc: robo@malo.test', '<script>alert(1)</script>@x.com', '"><img src=x onerror=1>@x.com',
    'a@b.com; DROP TABLE x', 'a@@b.com', 'a@b..com', 'a@.com', `${'a'.repeat(190)}@x.com`,
  ]) {
    assert.ok(!mod.mailValido(malo), `no es un mail: ${JSON.stringify(malo).slice(0, 40)}`)
  }
  for (const bueno of ['ana@outlook.com', 'Juan.Perez+kolortec@empresa.com.ar', 'a_b%c-d@sub.dominio-x.io']) {
    assert.ok(mod.mailValido(bueno), `mail válido: ${bueno}`)
  }
  assert.equal(mod.soloCodigo("1' OR '1'='1"), '111', 'del código sólo quedan dígitos')
  assert.equal(mod.soloCodigo('<b>12</b>3456'), '123456')
  assert.equal(mod.soloCodigo('123 456'), '123456')
  assert.equal(mod.soloCodigo('12a3456789'), '123456')
}

function fuentes() {
  const servicio = leer('src/shared/services/contentService.js')
  assert.match(servicio, /\/public\/auth\/refresh/, 'el sitio pide la renovación de la sesión')
  assert.match(servicio, /if \(renovando\) return renovando/, 'una sola renovación a la vez en la pestaña')
  assert.match(servicio, /locks\.request\('kt-renovar-sesion', tarea\)/, 'y una sola entre pestañas')
  assert.match(servicio, /res\.status === 401 && lsGet\(HAY_SESION_KEY\) === '1' && \(await renovarSesion\(\)\)/, 'ante un 401 con sesión conocida renueva y reintenta; un anónimo no paga un pedido de más')
  for (const ruta of ['/public/me`', '/public/logout`', '/public/resenas`', '${path}`']) {
    const i = servicio.indexOf('conSesion(() => fetch(`${API_BASE_URL}' + ruta)
    assert.ok(i > 0, `pasa por conSesion: ${ruta}`)
  }
  assert.match(leer('src/shared/auth/AuthContext.jsx'), /renovarSesion\(\{ siMasViejaQueMs: 9 \* 60 \* 1000 \}\)[\s\S]*?setInterval\(mantener, 10 \* 60 \* 1000\)[\s\S]*?visibilitychange/, 'con sesión abierta las cookies se mantienen frescas')

  const pagina = leer('src/features/auth/pages/LoginPage.jsx')
  assert.match(pagina, /errorDeLogin\(params\.get\('error'\)\)/, 'la página de respaldo lee el ?error= de Google')
  assert.match(pagina, /destinoSeguro\(params\.get\('volver'\)\)/, 'el destino sale de ?volver=, validado')
  assert.match(pagina, /<LoginForm[\s\S]*?destino=\{destino\}[\s\S]*?errorOauth=\{errorOauth\}/, 'y usa el mismo formulario que el diálogo')

  const form = leer('src/shared/components/LoginForm.jsx')
  assert.match(form, /data-testid="login-error-oauth"/, 'el formulario muestra el error de Google')
  assert.match(form, /getGoogleAuthUrl\(destinoSeguro\(destino\)\)/, 'Google vuelve a donde estaba (validado), no a la home')
  assert.match(form, /requestOtp\(\{ channel: 'email', identifier: normalizarMail\(mail\) \}\)/, 'pide el código al mail')
  assert.match(form, /verifyOtp\(\{ channel: 'email', identifier: normalizarMail\(mail\), code: codigo \}\)/, 'y entra con el código')
  assert.match(form, /autoComplete="one-time-code"/, 'el celular ofrece el código que llegó')
  assert.doesNotMatch(form, /localStorage|sessionStorage|document\.cookie/, 'el formulario no guarda nada de la sesión')
  for (const archivo of ['src/shared/components/LoginForm.jsx', 'src/shared/components/LoginDialog.jsx', 'src/shared/components/LoginRequiredDialog.jsx', 'src/features/auth/pages/LoginPage.jsx', 'src/shared/auth/LoginDialogContext.jsx']) {
    assert.doesNotMatch(leer(archivo), /dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|eval\(|new Function/, `${archivo}: todo texto se muestra escapado (React), nunca como HTML`)
  }
  assert.match(leer('src/shared/services/contentService.js'), /body: JSON\.stringify\(\{ channel, identifier, code \}\)/, 'los datos viajan como JSON en el cuerpo, nunca pegados en la URL')

  // El ingreso es UN diálogo para todo el sitio (decisión de Fedev, 1-dic-2026): nadie navega a /login.
  const dialogo = leer('src/shared/components/LoginDialog.jsx')
  assert.match(dialogo, /role="dialog"[\s\S]*?aria-modal="true"/, 'el diálogo es modal (el flotante de WhatsApp se esconde por aria-modal)')
  assert.match(dialogo, /<LoginForm\s+enDialogo\s+destino=\{destino\}/, 'lleva el formulario completo y vuelve a la misma página')
  assert.match(dialogo, /window\.location\.pathname \+ window\.location\.search/, 'el destino es la página donde se abrió')
  assert.match(leer('src/main.jsx'), /<LoginDialogProvider>[\s\S]*<HeaderSection \/>[\s\S]*<\/LoginDialogProvider>/, 'el diálogo se monta una sola vez, alrededor de todo el sitio')
  for (const archivo of [
    'src/features/landing/components/HeaderSection.jsx', 'src/features/landing/components/FooterSection.jsx',
    'src/features/product/components/ProductReviews.jsx', 'src/shared/components/LoginNudge.jsx', 'src/features/account/pages/MisDatosPage.jsx',
  ]) {
    const fuente = leer(archivo)
    assert.match(fuente, /abrirLogin\(\)/, `${archivo} abre el diálogo`)
    assert.doesNotMatch(fuente, /navigate\(['"`]\/login|getGoogleAuthUrl\(/, `${archivo} no manda a la página ni arma su propio ingreso`)
  }
  // UN solo diálogo montado en todo el sitio (joan REG-001: con dos, el bloqueo del scroll quedaba trabado).
  const montajes = ['src/shared/auth/LoginDialogContext.jsx', 'src/shared/components/LoginRequiredDialog.jsx', 'src/features/landing/components/HeaderSection.jsx',
    'src/features/support/pages/SupportPage.jsx', 'src/features/product/pages/ProductDetailPage.jsx', 'src/features/auth/pages/LoginPage.jsx']
    .filter((archivo) => /<LoginDialog[\s/>]/.test(leer(archivo)))
  assert.deepEqual(montajes, ['src/shared/auth/LoginDialogContext.jsx'], 'el diálogo lo monta sólo el proveedor')
  const requerido = leer('src/shared/components/LoginRequiredDialog.jsx')
  assert.match(requerido, /abrirLogin\(\{[\s\S]*?alCerrar:/, 'la descarga que pide sesión abre el diálogo único y se entera cuando se cierra')
  assert.match(requerido, /return null/, 'y no dibuja un diálogo propio')
  const proveedor = leer('src/shared/auth/LoginDialogContext.jsx')
  assert.match(proveedor, /setEstado\(\(anterior\) => \{[\s\S]*?if \(anterior\?\.alCerrar\) queueMicrotask\(anterior\.alCerrar\)[\s\S]*?return nuevo/, 'reemplazar el contenido avisa al que lo había abierto antes (REG-007)')
  assert.match(proveedor, /alCerrar: typeof o\.alCerrar === 'function' \? unaVez\(o\.alCerrar\)/, 'y cada aviso de cierre corre una sola vez')

  // Modal de verdad (REG-002): el foco no sale con Tab y vuelve a donde estaba al cerrar.
  assert.match(dialogo, /event\.key !== 'Tab'[\s\S]*?event\.preventDefault\(\)[\s\S]*?\.focus\(\)/, 'Tab queda atrapado adentro del diálogo')
  assert.match(dialogo, /const volverA = document\.activeElement[\s\S]*?volverA\.focus\(/, 'al cerrar el foco vuelve al botón que lo abrió')

  // Cerrar a mitad del código no hace pedir otro (REG-003).
  assert.match(form, /codigoPedidoVigente\(\)[\s\S]*?recordarCodigoPedido\([\s\S]*?olvidarCodigoPedido\(\)/, 'el formulario recuerda el pedido de código y lo olvida al entrar')

  // Un corte de red no desloguea (REG-004) y el logout limpia la lectura cacheada de las descargas (REG-006).
  const auth = leer('src/shared/auth/AuthContext.jsx')
  assert.match(auth, /if \(!fresca && vivo && !haySesionAnotada\(\)\) refreshSession\(\)/, 'sólo un 401 del backend da la sesión por terminada')
  assert.match(auth, /await apiLogout\(\)[\s\S]*?olvidarSesionCacheada\(\)[\s\S]*?setUser\(null\)/, 'cerrar sesión borra la lectura cacheada de /me')
  assert.match(auth, /await apiLogout\(\)[\s\S]*?olvidarCodigoPedido\(\)[\s\S]*?setUser\(null\)/, 'y el mail de un pedido de código a medio hacer')

  // La url de un documento sólo puede ser http(s) o una ruta propia.
  const descargas = leer('src/shared/services/downloadService.js')
  assert.match(descargas, /a\.href = urlSegura\(doc\.url\)/, 'el enlace de descarga pasa por urlSegura')
  assert.match(descargas, /href: urlSegura\(doc\?\.url\) \|\| '#'/, 'y los props del <a> también')
}

async function mutacion() {
  const dir = mkdtempSync(join(tmpdir(), 'kt-login-'))
  try {
    const fuente = leer('src/shared/utils/loginRoute.js')
    const rota = fuente.replace("if (!/^\\/(?![/\\\\])/.test(valor)) return '/'", '')
    assert.notEqual(rota, fuente, 'la mutación tiene que aplicar')
    const archivo = join(dir, 'loginRoute.mjs')
    writeFileSync(archivo, rota)
    const mod = await import(pathToFileURL(archivo).href)
    assert.throws(() => unidad(mod), 'aceptar un destino de otro sitio (open redirect) tiene que poner rojo el check')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

unidad(real)
console.log('✔ unidad: destino, errores de Google, mail y código')
fuentes()
console.log('✔ fuentes: renovación de sesión, diálogo único de ingreso, /login de respaldo')
await mutacion()
console.log('✔ mutación: con un destino externo aceptado el check se pone rojo')
