import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../i18n/LanguageProvider'
import { getGoogleAuthUrl, requestOtp, verifyOtp } from '../services/contentService'
import { olvidarSesionCacheada } from '../services/downloadService'
import { destinoSeguro, mailValido, normalizarMail, soloCodigo } from '../utils/loginRoute'
import { codigoPedidoVigente, olvidarCodigoPedido, recordarCodigoPedido } from '../utils/loginMemoria'

function GoogleIcon({ className }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3c-1.6 4.6-6 8-11.3 8a12 12 0 110-24c3 0 5.8 1.1 7.9 3l5.7-5.7C34 5.1 29.3 3 24 3 12.4 3 3 12.4 3 24s9.4 21 21 21 21-9.4 21-21c0-1.4-.1-2.5-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 13 24 13c3 0 5.8 1.1 7.9 3l5.7-5.7C34 5.1 29.3 3 24 3 16.3 3 9.6 7.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 45c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.4-4.5 2.4-7.2 2.4-5.3 0-9.7-3.4-11.3-8l-6.5 5C9.5 40.5 16.2 45 24 45z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 01-4.1 5.6l6.2 5.2C40.9 35.7 45 30.4 45 24c0-1.4-.1-2.5-.4-3.5z" />
    </svg>
  )
}

// El backend deja pedir 2 códigos cada 10 minutos por mail desde la misma red.
// Un minuto de espera entre pedidos evita gastar el segundo por un doble click.
const ESPERA_REENVIO_S = 60

const CAMPO = 'w-full rounded-[10px] border border-[color:var(--line-control)] bg-[var(--panel)] px-4 py-[13px] text-[1rem] font-medium leading-[1.366] text-white placeholder:text-[color:var(--help-ink)] outline-none transition focus:border-primary'
const BOTON = 'inline-flex w-full items-center justify-center rounded-[10px] bg-primary px-5 py-[14px] text-[0.82rem] leading-[1.366] font-black uppercase tracking-[0.1em] text-[color:var(--on-primary)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-55'
const ETIQUETA = 'text-[0.78rem] font-extrabold uppercase tracking-[0.1em] text-[#c3c9d2]'
const AVISO = 'm-0 rounded-[10px] border border-[#5a2a2a] bg-[#1a0d0d] px-3.5 py-3 text-[0.88rem] leading-[1.45] text-[#ffb4b4]'
const ENLACE = 'cursor-pointer border-0 bg-transparent p-0 text-[0.85rem] font-bold text-primary underline underline-offset-4 transition hover:opacity-80 disabled:cursor-not-allowed disabled:text-[#7a7e87] disabled:no-underline'
const LEGAL = 'text-[color:var(--soft)] underline underline-offset-2 transition hover:text-white'

/**
 * LoginForm — las dos puertas a la MISMA cuenta (la cuenta es el mail), en una sola pieza:
 *   · Google: un click. La primera vez crea la cuenta.
 *   · Código al mail: para cualquier casilla (Outlook, Yahoo, la de la empresa).
 * Las dos dejan la misma cookie de sesión; el sitio no guarda ningún token.
 *
 * La usan el diálogo de ingreso (LoginDialog, que es por donde entra todo el mundo) y la
 * página /login (a donde el backend devuelve cuando Google falla).
 *
 * @param {string} destino      a dónde vuelve Google (un path del sitio).
 * @param {(user:object)=>void} onEntro  se llama cuando el código por mail dio sesión.
 * @param {[string,string]|null} errorOauth  [clave, respaldo] del ?error= de Google, si hay.
 * @param {boolean} enDialogo   los legales abren en pestaña nueva (navegar cerraría el diálogo).
 */
function LoginForm({ destino = '/', onEntro, errorOauth = null, enDialogo = false }) {
  const { t } = useLanguage()
  // En el diálogo, si ya se pidió un código y se cerró a mitad de camino, se retoma ahí: mismo mail,
  // paso del código y la espera del reenvío por donde iba (ver loginMemoria.js).
  const [retomado] = useState(() => (enDialogo ? codigoPedidoVigente() : null))
  const [paso, setPaso] = useState(retomado ? 'codigo' : 'mail') // 'mail' | 'codigo'
  const [mail, setMail] = useState(retomado ? retomado.mail : '')
  const [codigo, setCodigo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState(null) // [clave, respaldo] o { texto } (mensaje del server)
  const [espera, setEspera] = useState(retomado ? Math.max(0, ESPERA_REENVIO_S - retomado.segundosDesdeElEnvio) : 0)
  const campoCodigo = useRef(null)
  const [codigoConFoco, setCodigoConFoco] = useState(false)

  useEffect(() => {
    if (espera <= 0) return undefined
    const reloj = window.setTimeout(() => setEspera((s) => s - 1), 1000)
    return () => window.clearTimeout(reloj)
  }, [espera])

  useEffect(() => {
    if (paso === 'codigo') campoCodigo.current?.focus()
  }, [paso])

  const textoAviso = aviso ? (Array.isArray(aviso) ? t(aviso[0], aviso[1]) : aviso.texto) : null

  const avisoDeFalla = (error, porDefecto) => {
    if (error?.status === 429) return ['pages.login.errors.demasiados', 'Demasiados intentos. Esperá un minuto y probá de nuevo.']
    if (!error?.status) return ['pages.login.errors.red', 'No pudimos conectarnos. Revisá tu conexión y probá de nuevo.']
    return porDefecto
  }

  async function pedirCodigo(evento) {
    evento?.preventDefault()
    if (ocupado) return
    if (!mailValido(mail)) {
      setAviso(['pages.login.emailInvalid', 'Revisá el mail: le falta algo.'])
      return
    }
    setOcupado(true)
    setAviso(null)
    try {
      await requestOtp({ channel: 'email', identifier: normalizarMail(mail) })
      if (enDialogo) recordarCodigoPedido(normalizarMail(mail))
      setCodigo('')
      setPaso('codigo')
      setEspera(ESPERA_REENVIO_S)
    } catch (error) {
      setAviso(avisoDeFalla(error, ['pages.login.errors.generico', 'No pudimos iniciar tu sesión. Probá de nuevo en un momento.']))
    } finally {
      setOcupado(false)
    }
  }

  async function entrar(evento) {
    evento.preventDefault()
    if (ocupado || codigo.length !== 6) return
    setOcupado(true)
    setAviso(null)
    try {
      const data = await verifyOtp({ channel: 'email', identifier: normalizarMail(mail), code: codigo })
      // La descarga protegida guarda su propia lectura de /me: la de antes de entrar ya no vale.
      olvidarSesionCacheada()
      olvidarCodigoPedido()
      onEntro?.(data.user ?? null)
    } catch (error) {
      // 403 = web sin publicar: el backend explica por qué, y ese texto es el que sirve.
      if (error?.status === 403 && error.message) setAviso({ texto: error.message })
      else setAviso(avisoDeFalla(error, ['pages.login.errors.codigo', 'Ese código no es correcto o ya venció.']))
      setCodigo('')
      campoCodigo.current?.focus()
    } finally {
      setOcupado(false)
    }
  }

  const legal = (ruta, texto) => (enDialogo
    ? <a href={ruta} target="_blank" rel="noreferrer" className={LEGAL}>{texto}</a>
    : <Link to={ruta} className={LEGAL}>{texto}</Link>)

  return (
    <div className="grid gap-3.5" data-testid="login-form">
      {/* El ingreso con Google no terminó: el backend devuelve a /login con ?error=. */}
      {errorOauth ? (
        <p role="alert" data-testid="login-error-oauth" className={AVISO}>{t(errorOauth[0], errorOauth[1])}</p>
      ) : null}

      {/* Google — iniciar sesión / registrarse (la primera vez crea la cuenta). Vuelve a donde estaba. */}
      <button
        type="button"
        data-testid="login-google"
        onClick={() => { window.location.href = getGoogleAuthUrl(destinoSeguro(destino)) }}
        className="inline-flex w-full items-center justify-center gap-3 rounded-[10px] border border-[#dadce0] bg-white px-5 py-[13px] text-[0.95rem] font-bold leading-[1.366] text-[#1f1f1f] transition hover:bg-[#f7f7f7]"
      >
        <GoogleIcon className="h-5 w-5" />
        {t('pages.login.google', 'Entrar o registrarte con Google')}
      </button>

      <div className="flex items-center gap-3 text-[0.72rem] font-extrabold uppercase tracking-[0.18em] text-[color:var(--help-ink)]" aria-hidden="true">
        <span className="h-px flex-1 bg-[var(--line)]" />
        {t('pages.login.or', 'o')}
        <span className="h-px flex-1 bg-[var(--line)]" />
      </div>

      {paso === 'mail' ? (
        <form onSubmit={pedirCodigo} noValidate className="grid gap-3.5" data-testid="login-form-mail">
          <label htmlFor="login-mail" className={ETIQUETA}>{t('pages.login.emailLabel', 'Tu mail')}</label>
          <input
            id="login-mail"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck="false"
            maxLength={191}
            value={mail}
            onChange={(e) => { setMail(e.target.value); setAviso(null) }}
            placeholder={t('pages.login.emailPlaceholder', 'vos@mail.com')}
            aria-describedby="login-mail-ayuda"
            className={CAMPO}
          />
          <p id="login-mail-ayuda" className="m-0 text-[0.8rem] leading-[1.45] text-[color:var(--help-ink)]">
            {t('pages.login.emailHelp', 'Te mandamos un código de 6 números. Sirve con cualquier mail: Outlook, Yahoo, el de tu empresa.')}
          </p>
          {textoAviso ? <p role="alert" data-testid="login-aviso" className={AVISO}>{textoAviso}</p> : null}
          <button type="submit" disabled={ocupado} aria-busy={ocupado || undefined} className={BOTON}>
            {ocupado ? t('pages.login.sending', 'Enviando…') : t('pages.login.sendCode', 'Mandarme un código')}
          </button>
        </form>
      ) : (
        <form onSubmit={entrar} noValidate className="grid gap-3.5" data-testid="login-form-codigo">
          <p className="m-0 text-[0.92rem] leading-[1.45] text-[#c3c9d2]">
            {t('pages.login.codeSentTo', 'Te mandamos un código a')}{' '}
            <strong className="break-all text-white">{normalizarMail(mail)}</strong>.{' '}
            {t('pages.login.codeHelp', 'Puede tardar un minuto. Si no llega, mirá en correo no deseado.')}
          </p>
          <label htmlFor="login-codigo" className={ETIQUETA}>{t('pages.login.codeLabel', 'Código de 6 números')}</label>
          {/* Seis casilleros a la vista, UN solo campo de verdad encima (transparente): así el
              celular ofrece el código que llegó, se puede pegar entero y el lector de pantalla
              lee un campo, no seis. */}
          <div className="relative">
            <div className="grid grid-cols-6 gap-2" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <span
                  key={i}
                  data-casillero=""
                  className={`grid aspect-[1/1.15] place-items-center rounded-[10px] border bg-[var(--panel)] text-[1.5rem] font-extrabold text-white transition ${codigoConFoco && i === Math.min(codigo.length, 5) ? 'border-primary shadow-[0_0_0_3px_rgba(244,223,51,0.14)]' : 'border-[color:var(--line-control)]'}`}
                >
                  {codigo[i] ?? ''}
                </span>
              ))}
            </div>
            <input
              id="login-codigo"
              ref={campoCodigo}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={7}
              value={codigo}
              onChange={(e) => { setCodigo(soloCodigo(e.target.value)); setAviso(null) }}
              // El casillero amarillo dice «acá se escribe»: sólo vale mientras el foco está en el campo (ra VIS-002).
              onFocus={() => setCodigoConFoco(true)}
              onBlur={() => setCodigoConFoco(false)}
              className="absolute inset-0 h-full w-full cursor-text rounded-[10px] border-0 bg-transparent text-transparent caret-transparent outline-none"
            />
          </div>
          {textoAviso ? <p role="alert" data-testid="login-aviso" className={AVISO}>{textoAviso}</p> : null}
          <button type="submit" disabled={ocupado || codigo.length !== 6} aria-busy={ocupado || undefined} className={BOTON}>
            {ocupado ? t('pages.login.verifying', 'Comprobando…') : t('pages.login.verify', 'Entrar')}
          </button>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <button type="button" className={ENLACE} disabled={ocupado || espera > 0} onClick={() => pedirCodigo()}>
              {espera > 0
                ? String(t('pages.login.resendIn', 'Podés pedir otro en {s} s')).replace('{s}', String(espera))
                : t('pages.login.resend', 'Mandarme otro código')}
            </button>
            <button type="button" className={ENLACE} disabled={ocupado} onClick={() => { olvidarCodigoPedido(); setPaso('mail'); setCodigo(''); setAviso(null) }}>
              {t('pages.login.changeEmail', 'Usar otro mail')}
            </button>
          </div>
        </form>
      )}

      <p className="m-0 flex items-start gap-2.5 rounded-[10px] border border-[color:var(--line)] bg-[rgba(255,255,255,0.02)] px-3.5 py-3 text-[0.8rem] leading-[1.45] text-[color:var(--help-ink)]" data-testid="login-seguro">
        <span className="material-symbols-outlined mt-px text-[18px] text-primary" aria-hidden="true">lock</span>
        <span>
          <strong className="text-[#c3c9d2]">{t('pages.login.secureTitle', 'Sin contraseña.')}</strong>{' '}
          {t('pages.login.secureText', 'El código sirve una sola vez y vence en 10 minutos. Nunca te lo vamos a pedir por WhatsApp ni por teléfono.')}
        </span>
      </p>

      <p className="m-0 text-center text-[0.75rem] leading-[1.5] text-[#7a7e87]">
        {t('pages.login.legalPre', 'Al continuar aceptás nuestros')}{' '}
        {legal('/terminos', t('pages.login.termsLink', 'Términos y Condiciones'))}{' '}
        {t('pages.login.legalAnd', 'y nuestra')}{' '}
        {legal('/privacidad', t('pages.login.privacyLink', 'Política de Privacidad'))}.
      </p>
    </div>
  )
}

export default LoginForm
