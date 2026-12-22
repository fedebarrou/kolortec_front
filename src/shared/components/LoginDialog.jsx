import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useLanguage } from '../i18n/LanguageProvider'
import { useAuth } from '../auth/AuthContext'
import LoginForm from './LoginForm'
import { sinTokenVistaPrevia } from '../utils/vistaPrevia'

const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * LoginDialog — el ingreso del sitio. Se abre ENCIMA de la página donde está la persona
 * (decisión de Fedev, 1-dic-2026: una página /login aparte «lo recompleja»): no se pierde
 * lo que estaba mirando y, al entrar, sigue ahí mismo.
 *
 * Una foto de la marca a un costado (arriba en celular) y el formulario completo: Google y
 * código al mail (LoginForm).
 *
 * HAY UNO SOLO EN TODO EL SITIO: lo monta LoginDialogProvider y se abre con `abrirLogin()`.
 * Nadie más lo monta — dos a la vez se pisaban el bloqueo del scroll y la página quedaba
 * trabada hasta recargar (joan REG-001). `titulo` y `texto` cuentan POR QUÉ se pide entrar.
 *
 * Es un modal de verdad: el foco no sale del diálogo con Tab (si saliera, con Enter se podía
 * disparar cualquier cosa de la página de atrás) y al cerrar vuelve a donde estaba (REG-002).
 *
 * z-3000 y `aria-modal="true"`: tiene que ganarle a todo lo que flota (nudge 1450, lightbox
 * 1800) y `aria-modal` es además el contrato por el que el flotante de WhatsApp se esconde.
 */
function LoginDialog({ isOpen, onClose, titulo, texto }) {
  const { t } = useLanguage()
  const { setUser } = useAuth()
  const caja = useRef(null)

  useEffect(() => {
    if (!isOpen) return undefined
    const volverA = document.activeElement

    const onKey = (event) => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab' || !caja.current) return
      const lista = [...caja.current.querySelectorAll(ENFOCABLES)].filter((el) => el.offsetParent !== null)
      if (lista.length === 0) return
      const primero = lista[0]
      const ultimo = lista[lista.length - 1]
      const actual = document.activeElement
      const afuera = !caja.current.contains(actual)
      if (event.shiftKey ? (afuera || actual === primero || actual === caja.current) : (afuera || actual === ultimo)) {
        event.preventDefault()
        ;(event.shiftKey ? ultimo : primero).focus()
      }
    }
    document.addEventListener('keydown', onKey)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    caja.current?.focus()

    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = antes
      // El foco vuelve al botón que abrió el diálogo (si sigue en la página: al entrar, el de
      // «iniciar sesión» del encabezado deja de existir).
      if (volverA instanceof HTMLElement && document.contains(volverA)) volverA.focus({ preventScroll: true })
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  // Google vuelve a la MISMA página: la persona retoma donde estaba.
  // (sin el token de vista previa: el destino viaja en la URL de Google).
  const destino = sinTokenVistaPrevia(window.location.pathname + window.location.search)

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-dialog-titulo"
      data-testid="login-dialog"
      className="fixed inset-0 z-[3000] grid place-items-center overflow-y-auto px-3 py-4 sm:px-4 sm:py-6"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('loginDialog.close', 'Cerrar')}
        onClick={onClose}
        className="fixed inset-0 cursor-default bg-black/75 backdrop-blur-[3px]"
      />
      <div
        ref={caja}
        tabIndex={-1}
        data-testid="login-dialog-caja"
        className="relative z-10 grid w-full max-w-[400px] overflow-hidden rounded-[14px] border border-[color:var(--line2)] bg-[var(--control-bg)] shadow-[0_30px_80px_rgba(0,0,0,0.6)] outline-none min-[760px]:max-w-[820px] min-[760px]:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)]"
      >
        <div
          className="relative flex min-h-[112px] items-end overflow-hidden bg-black bg-cover bg-center px-5 pb-4 pt-6 min-[760px]:min-h-0 min-[760px]:px-8 min-[760px]:pb-8"
          style={{ backgroundImage: "url('/assets/cierre-haces-amarillos.jpg')" }}
          data-testid="login-dialog-foto"
        >
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.55)_0%,rgba(0,0,0,0.3)_45%,rgba(0,0,0,0.88)_100%)]" aria-hidden="true" />
          <p className="title-font relative m-0 text-[2rem] leading-[0.98]! min-[760px]:text-[3.1rem]">
            {t('pages.login.panelTitle1', 'Tu cuenta')}{' '}
            <br className="hidden min-[760px]:block" />
            {t('pages.login.panelTitle2', 'Kolortec')}<span className="text-primary">.</span>
          </p>
        </div>

        <div className="relative px-5 pb-6 pt-5 sm:px-7 sm:pb-7 sm:pt-6">
          <button
            type="button"
            onClick={onClose}
            aria-label={t('loginDialog.close', 'Cerrar')}
            data-testid="login-dialog-cerrar"
            className="absolute right-2.5 top-2.5 inline-flex h-9 w-9 items-center justify-center rounded-full text-[color:var(--soft)] transition hover:bg-white/10 hover:text-white"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
          <h2 id="login-dialog-titulo" className="m-0 mb-1.5 pr-9 text-[1.4rem] font-extrabold leading-[1.25]">
            {titulo || t('pages.login.title', 'Iniciar sesión')}
          </h2>
          <p className="m-0 mb-4 text-[0.92rem] leading-[1.5] text-[color:var(--help-ink)]">
            {texto || t('pages.login.stepSub', 'Entrá o creá tu cuenta en un paso.')}
          </p>
          <LoginForm
            enDialogo
            destino={destino}
            onEntro={(user) => { setUser(user); onClose() }}
          />
        </div>
      </div>
    </div>,
    document.body,
  )
}

export default LoginDialog
