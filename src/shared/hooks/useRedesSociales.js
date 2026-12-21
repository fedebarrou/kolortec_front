import { useMemo } from 'react'
import { SOCIAL_LINKS, WHATSAPP_ICON_PATH } from '../components/SocialLinks'
import { linkWhatsapp, telefonoPrincipal } from '../services/telefonosCuenta'
import { useTelefonosCuenta } from './useTelefonosCuenta'

/**
 * Las redes del sitio, con WhatsApp primero SÓLO si la cuenta tiene un número.
 * Lo usan la barra superior y el pie, para que no armen cada uno su propia lista.
 */
export function useRedesSociales() {
  const telefonos = useTelefonosCuenta()
  return useMemo(() => {
    const principal = telefonoPrincipal(telefonos)
    if (!principal) return SOCIAL_LINKS
    return [
      { key: 'whatsapp', label: 'WhatsApp', href: linkWhatsapp(principal.numero), path: WHATSAPP_ICON_PATH },
      ...SOCIAL_LINKS,
    ]
  }, [telefonos])
}
