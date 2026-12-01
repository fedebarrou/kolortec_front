import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import Seo from '../../../shared/seo/Seo'
import { useLanguage } from '../../../shared/i18n/LanguageProvider'
import { useAuth } from '../../../shared/auth/AuthContext'
import LoginForm from '../../../shared/components/LoginForm'
import { destinoSeguro, errorDeLogin } from '../../../shared/utils/loginRoute'

/**
 * /login — la página de RESPALDO del ingreso.
 *
 * Por donde entra todo el mundo es el diálogo (LoginDialog): ningún botón del sitio trae acá.
 * Esta página existe por dos casos que un diálogo no cubre:
 *   · cuando el ingreso con Google no termina, el backend devuelve a `/login?error=…`
 *     (OAuthController::callbackPublic) y acá se le explica a la persona qué pasó;
 *   · alguien llega con el link directo.
 * Usa el MISMO formulario que el diálogo (LoginForm), con la foto al costado.
 */
function LoginPage() {
  const { t } = useLanguage()
  const { user, loading, setUser } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const destino = destinoSeguro(params.get('volver'))
  const errorOauth = errorDeLogin(params.get('error'))

  // Ya con sesión (o recién iniciada): a donde iba.
  if (!loading && user) return <Navigate to={destino} replace />

  return (
    <section className="grid bg-[var(--bg)] min-[860px]:min-h-[calc(100vh-68px)] min-[860px]:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]" data-testid="login-page">
      <Seo
        title={t('seo.loginTitle', 'Iniciar sesión · Kolortec')}
        description={t('seo.loginDesc', 'Entrá a tu cuenta Kolortec para descargar manuales, librerías y documentación técnica.')}
        path="/login"
        noindex
      />

      <aside
        className="relative flex flex-col justify-end overflow-hidden bg-black bg-cover bg-center px-5 pb-6 pt-8 min-[860px]:px-14 min-[860px]:py-11"
        style={{ backgroundImage: "url('/assets/cierre-haces-amarillos.jpg')" }}
        data-testid="login-marca"
      >
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.72)_0%,rgba(0,0,0,0.35)_45%,rgba(0,0,0,0.9)_100%)]" aria-hidden="true" />
        <p className="kt-reveal title-font relative m-0 text-[2.9rem] leading-[0.98]! min-[860px]:text-[clamp(3.2rem,6.2vw,6rem)]">
          {t('pages.login.panelTitle1', 'Tu cuenta')}<br />
          {t('pages.login.panelTitle2', 'Kolortec')}<span className="text-primary">.</span>
        </p>
      </aside>

      <div className="grid place-items-start justify-items-center border-t border-[color:var(--line)] px-5 pb-9 pt-[26px] min-[860px]:place-items-center min-[860px]:border-l min-[860px]:border-t-0 min-[860px]:px-8 min-[860px]:py-11">
        <div className="kt-reveal grid w-full max-w-[400px] gap-3.5">
          <div className="mb-2.5">
            <h1 className="m-0 mb-1.5 text-[1.55rem] font-extrabold leading-[1.366]">{t('pages.login.title', 'Iniciar sesión')}</h1>
            <p className="m-0 text-[0.92rem] leading-[1.5] text-[color:var(--help-ink)]">{t('pages.login.stepSub', 'Entrá o creá tu cuenta en un paso.')}</p>
          </div>

          <LoginForm
            destino={destino}
            errorOauth={errorOauth}
            onEntro={(usuario) => { setUser(usuario); navigate(destino, { replace: true }) }}
          />

          <Link to="/" className="mt-2 inline-block text-[0.85rem] font-bold text-primary no-underline">← {t('pages.login.back', 'Volver al inicio')}</Link>
        </div>
      </div>
    </section>
  )
}

export default LoginPage
