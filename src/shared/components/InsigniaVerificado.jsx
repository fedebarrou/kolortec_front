import { useLanguage } from '../i18n/LanguageProvider'

/**
 * Insignia «verificado ✓» de un número de WhatsApp de la cuenta.
 * El texto está escrito (no sólo el ícono): un lector de pantalla lo anuncia y
 * un traductor automático lo traduce. Estilo en `.kt-insignia-verificado`.
 */
function InsigniaVerificado({ className = '' }) {
  const { t } = useLanguage()
  return (
    <span
      className={`kt-insignia-verificado ${className}`.trim()}
      title={t('verified.title', 'Número de WhatsApp verificado')}
    >
      <span className="material-symbols-outlined" aria-hidden="true">check</span>
      {t('verified.label', 'verificado')}
    </span>
  )
}

export default InsigniaVerificado
