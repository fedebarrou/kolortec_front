import { useEffect, useRef } from 'react'
import { useLanguage } from '../i18n/LanguageProvider'
import { useLoginDialog } from '../auth/LoginDialogContext'

/**
 * LoginRequiredDialog — el ingreso que aparece cuando una DESCARGA pide sesión.
 *
 * No dibuja nada: le pide al ÚNICO diálogo del sitio (LoginDialogProvider) que se abra con el
 * título y el texto que explican por qué. Antes montaba un diálogo propio, y con el del
 * encabezado o el del pie podían quedar dos abiertos a la vez (joan REG-001).
 *
 * Con Google la persona vuelve a esta misma página y el aviso de descarga se dispara solo
 * (la intención queda guardada aparte: downloadService). Con el código al mail no se sale
 * de la página: el diálogo se cierra con la sesión iniciada y el botón de descarga ya anda.
 */
function LoginRequiredDialog({ isOpen, onClose, fileName }) {
  const { t } = useLanguage()
  const { abrirLogin } = useLoginDialog()
  // La última versión de onClose y de los textos, sin que cambiarlos reabra el diálogo.
  const actual = useRef({ onClose, t })
  useEffect(() => {
    actual.current = { onClose, t }
  })

  useEffect(() => {
    if (!isOpen) return
    const tr = actual.current.t
    abrirLogin({
      titulo: tr('loginDialog.title', 'Iniciá sesión para descargar'),
      texto: fileName
        ? <>{tr('loginDialog.bodyWithFile', 'Necesitamos confirmar tu cuenta antes de descargar')} <span className="font-bold text-white">{fileName}</span>.</>
        : tr('loginDialog.body', 'Necesitamos confirmar tu cuenta para acceder a esta descarga.'),
      alCerrar: () => actual.current.onClose?.(),
    })
  }, [isOpen, fileName, abrirLogin])

  return null
}

export default LoginRequiredDialog
