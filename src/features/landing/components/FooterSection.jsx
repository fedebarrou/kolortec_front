import { Link } from 'react-router-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFullBleed } from '../../../shared/hooks/useFullBleed'
import ImageLightbox from '../../../shared/components/ImageLightbox'
import IgTile from '../../../shared/components/IgTile'
import { useReelTiles } from '../../../shared/hooks/useReelTiles'
import { buildMarqueeLoop, marqueeDuration } from '../../../shared/utils/marquee'
import { useMarqueeFill } from '../../../shared/hooks/useMarqueeFill'
import InsigniaVerificado from '../../../shared/components/InsigniaVerificado'
import { useRedesSociales } from '../../../shared/hooks/useRedesSociales'
import { useTelefonosCuenta } from '../../../shared/hooks/useTelefonosCuenta'
import { formatearTelefono, linkWhatsapp } from '../../../shared/services/telefonosCuenta'
import { fotosDeLaTira } from '../../../shared/utils/tiraDelPie'
import { useLanguage } from '../../../shared/i18n/LanguageProvider'
import { useAuth } from '../../../shared/auth/AuthContext'
import { useLoginDialog } from '../../../shared/auth/LoginDialogContext'
import { getFooterData, getCategorias, getDatosResponsable, getTelefonosCuenta } from '../../../shared/services/contentService'
// Enlaces que salen de la API: sólo http(s), mailto:, tel: o rutas propias (nunca javascript:).
import { safeHref } from '../_hero-renderer/cssSafe'

// Si algún dato no llega, el pie se muestra igual pasado este tiempo, con lo que haya.
const ESPERA_MAXIMA_MS = 3000

function FooterSection() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const { abrirLogin } = useLoginDialog()
  // Data-driven: partners (marcas) + galería salen de la cuenta en tiendita. Vacío → se ocultan
  // (antes usaba defaultLandingContent.footer → mostraba partners/imágenes hardcodeados siempre).
  // La TIRA DE MARCAS ya NO vive acá: se mudó a la home, justo debajo de "Querés
  // formar parte" (ver LandingPage). getFooterData() se sigue usando por la
  // galería; sus clientLogos ya no se leen en este componente.
  const [footerData, setFooterData] = useState({ gallery: [], clientLogos: [] })
  const [responsable, setResponsable] = useState({})
  // Columna "Productos" del footer = categorías reales de la cuenta (tiendita). Vacío → "Ver productos".
  const [categorias, setCategorias] = useState([])
  // El pie depende de cuatro pedidos que llegan en momentos distintos. Antes se dibujaba con relleno
  // («Ver productos», sin contacto, sin fotos) y cambiaba de contenido y de alto tres veces a la vista.
  // Ahora se arma oculto y se muestra una sola vez, cuando están todos (o pasó ESPERA_MAXIMA_MS).
  const [listo, setListo] = useState(false)
  useEffect(() => {
    let mounted = true
    const pedir = (promesa, aplicar) => promesa.then((dato) => { if (mounted) aplicar(dato) }).catch(() => {})
    const mostrar = () => { if (mounted) setListo(true) }
    Promise.all([
      pedir(getFooterData(), (d) => { if (d) setFooterData(d) }),
      // Los números los dibujan los hooks de más abajo; acá sólo se espera la misma promesa cacheada
      // para que el pie no aparezca sin WhatsApp y lo agregue después.
      pedir(getTelefonosCuenta(), () => {}),
      pedir(getDatosResponsable(), (d) => { if (d) setResponsable(d) }),
      pedir(getCategorias(), (c) => { if (Array.isArray(c)) setCategorias(c) }),
    ]).then(mostrar)
    const tope = setTimeout(mostrar, ESPERA_MAXIMA_MS)
    return () => { mounted = false; clearTimeout(tope) }
  }, [])
  // Fotos que fallaron al cargar: se sacan de la galería entera, no sólo la
  // copia que falló. Con loading=lazy las otras copias del loop fallaban recién
  // al entrar en pantalla y la tira pegaba un salto en el medio (joan REG-005).
  const [rotas, setRotas] = useState(() => new Set())
  // Cada entrada es la url de una foto o { src, video } (un reel con su .mp4):
  // la galería del pie reproduce los reels igual que la tira de Instagram.
  const galeriaSana = useMemo(() => fotosDeLaTira(footerData.gallery, rotas), [footerData.gallery, rotas])
  const { items: galleryImages, activo, setActivo, desactivar, marcarVencido } = useReelTiles(galeriaSana)
  // Carrusel que gira (pedido del cliente: la galería del pie se mantiene como
  // estaba). El track se repite hasta llenar la pantalla (par de veces, por el
  // -50% del keyframe): con 3 o 4 fotos duplicar una sola vez dejaba media
  // tira vacía girando.
  const [marqueeRef, repeats] = useMarqueeFill(galleryImages.length, 14)
  const loopImages = useMemo(() => buildMarqueeLoop(galleryImages, repeats), [galleryImages, repeats])
  const galleryDuration = marqueeDuration(galleryImages.length, 8, 40)
  const [lightboxIndex, setLightboxIndex] = useState(-1)
  // A sangre, como el resto de las secciones: en pantallas más anchas que el
  // lienzo de 1920 el fondo gris quedaba como una caja con bandas negras.
  const footerRef = useRef(null)
  useFullBleed(footerRef)
  const telefonos = useTelefonosCuenta()
  const redes = useRedesSociales()
  // `to` sale del slug de la categoría: las seis iban TODAS a /products, tirando
  // el dato a la basura. /products/:categorySlug existe y anda.
  const productItems = categorias.length > 0
    ? categorias.slice(0, 6).map((c) => ({
        key: c.slug,
        label: String(c.nombre || '').toLowerCase(),
        to: c.slug ? `/products/${c.slug}` : '/products',
      }))
    : [{ key: 'all', label: t('a11y.allProducts', 'Ver productos'), to: '/products' }]
  const libraryLinks = t('footer.libraryLinks', ['Manuales', 'Librerias'])
  // «Guía de Mantenimiento» va al blog (/soporte/guias). Antes iba a /garantias,
  // una segunda página de guías que el cliente vio como «otro blog» (20-nov). Es
  // exactamente lo que esta columna promete: material de soporte.
  const supportItems = [
    ...libraryLinks.map((label) => ({ key: `lib-${label}`, label, to: '/descargas' })),
    { key: 'guias', label: t('pageTitle.warranty', 'Guía de Mantenimiento'), to: '/soporte/guias' },
    // Liveshow (pedido del cliente, 11-oct): todavía sin página — se arma más
    // adelante una de "liveroom". Sin `to` se muestra como texto, no como un
    // link que no lleva a ningún lado. Cuando exista, ponerle el `to`.
    { key: 'liveshow', label: t('footer.liveshow', 'Liveshow') },
  ]
  // El copyright decía "© 2010" fijo desde siempre. Ahora el año es un marcador
  // en la traducción ({year}, en los dos idiomas) y se sustituye acá: el string
  // traducido sigue siendo dueño de TODO el texto —incluido dónde va el año— en
  // vez de que el componente le meta mano con una expresión regular, que era el
  // parche anterior y se rompía apenas cambiara el formato.
  const copyright = String(
    t('footer.copyright', '© {year} KOLORTEC LIGHTING SYSTEMS. TODOS LOS DERECHOS RESERVADOS.'),
  ).replace('{year}', String(new Date().getFullYear()))

  const renderTitle = (label) => (
    <h4 className="kt-footer-title title-font">
      {label}
      <span className="text-primary">.</span>
    </h4>
  )

  // Contacto visible en el pie: los WhatsApp de la CUENTA (todos verificados, cada uno con su
  // insignia) + email y teléfono de la empresa. Salen del
  // mismo web-config que ya pide el sitio (no cuesta requests). Lo que no esté
  // cargado no se muestra: no hay número de respaldo.
  const etiquetaTipo = {
    ventas: t('whatsappFab.sales', 'Ventas'),
    soporte: t('whatsappFab.support', 'Soporte'),
    contacto: t('whatsappFab.contact', 'Contacto'),
  }
  const digitosDelTelefono = String(responsable.telefono ?? '').replace(/\D/g, '')
  const telefonoYaEsWhatsapp = telefonos.some((tel) => tel.numero === digitosDelTelefono)
  const contactos = [
    ...telefonos.map((tel) => ({
      key: `wa-${tel.tipo}-${tel.numero}`,
      label: `WhatsApp ${etiquetaTipo[tel.tipo]}`,
      value: formatearTelefono(tel.numero),
      href: linkWhatsapp(tel.numero),
      verificado: true,
    })),
    // Sólo un email "limpio": uno cargado como a@b.com?bcc=… le agregaría copias
    // ocultas al correo del visitante (sekh SEC-001).
    emailValido(responsable.email) ? { key: 'mail', label: 'Email', value: responsable.email, href: `mailto:${responsable.email}` } : null,
    // Si el teléfono de la empresa ya salió arriba como WhatsApp, no se repite.
    responsable.telefono && !telefonoYaEsWhatsapp
      ? { key: 'tel', label: t('footer.phone', 'Teléfono'), value: responsable.telefono, href: `tel:${digitosDelTelefono}` }
      : null,
  ].filter(Boolean)

  return (
    <footer ref={footerRef} className="kt-footer" aria-busy={!listo} style={listo ? undefined : { visibility: 'hidden' }}>
      {galleryImages.length > 0 ? (
        <div className="kt-footer-gal">
          <div ref={marqueeRef} className="kt-marquee" data-reproduciendo={activo !== null ? 'true' : undefined} style={{ '--kt-marquee-duration': galleryDuration }}>
            <div className="kt-marquee-track">
              {loopImages.map((item, index) => (
                <IgTile
                  key={`${item.src}-${index}`}
                  item={item}
                  className="kt-marquee-item-footer"
                  activo={activo === index}
                  pausado={lightboxIndex >= 0}
                  onActivar={() => setActivo(index)}
                  onDesactivar={() => desactivar(index)}
                  alt={t('a11y.footerAlt', 'Kolortec en acción')}
                  ariaLabel={`${t('footer.openImage', 'Abrir imagen')} ${(index % galleryImages.length) + 1}`}
                  onOpen={() => setLightboxIndex(index % galleryImages.length)}
                  onVideoVencido={marcarVencido}
                  onImgError={() => setRotas((prev) => (prev.has(item.src) ? prev : new Set(prev).add(item.src)))}
                />
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <div className="kt-footer-cols">
        <div className="kt-footer-brand">
          {/* El logo ORIGINAL (mismo asset que el header): la altura del asterisco y la
              tipografía ya vienen ajustadas en el archivo. No recrearlo con texto + SVG. */}
          <img
            className="kt-footer-logo"
            src="/assets/Grupo-Kolortec-1024x150.jpeg"
            alt={t('a11y.logo', 'Logo de Kolortec')}
            width="1024"
            height="150"
            loading="lazy"
            decoding="async"
          />
          <p>{sinTraducirLiveShow(t('footer.about', 'Professional lighting for live shows. In-house manufacturing, local technical support and spare parts in stock'))}</p>
        </div>

        {contactos.length > 0 ? (
          <div className="kt-footer-contacto">
            {renderTitle(t('footer.contactTitle', 'Contacto'))}
            <ul>
              {contactos.map((c) => (
                <li key={c.key}>
                  <strong>{c.label}</strong>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <a
                      href={safeHref(c.href)}
                      target={c.href.startsWith('http') ? '_blank' : undefined}
                      rel={c.href.startsWith('http') ? 'noreferrer' : undefined}
                    >
                      {c.value}
                    </a>
                    {c.verificado ? <InsigniaVerificado /> : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div>
          {renderTitle(t('footer.productsTitle', 'Productos'))}
          <ul>
            {productItems.map((it) => (
              <li key={`footer-cat-${it.key}`}>
                <Link className="capitalize" to={it.to}>{it.label}</Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          {renderTitle(t('footer.libraryTitle', 'Soporte'))}
          <ul>
            {supportItems.map((it) => (
              <li key={`footer-support-${it.key}`}>
                {it.to ? <Link to={it.to}>{it.label}</Link> : <span translate={it.key === 'liveshow' ? 'no' : undefined}>{it.label}</span>}
              </li>
            ))}
          </ul>
        </div>

        <div>
          {renderTitle(t('footer.updatesTitle', 'Follow Us'))}
          <ul>
            {redes.map((social) => (
              <li key={`footer-social-${social.key}`}>
                <a className="kt-footer-social" href={social.href} target="_blank" rel="noreferrer">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={social.path} />
                  </svg>
                  <span>{social.label}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Los dos legales estuvieron un tiempo fuera de acá: existían como
          `href="#"` y no llevaban a ningún lado. Ya tienen página propia
          (/privacidad y /terminos): el pie es donde se los busca y desde donde
          los indexa un crawler. */}
      <div className="kt-footer-legal">
        <p>{copyright}</p>
        <nav aria-label={t('footer.legalNav', 'Legales')}>
          {user ? <Link to="/mis-datos">{t('header.myData', 'Mis datos')}</Link> : <Link to="/login" onClick={(e) => { e.preventDefault(); abrirLogin() }}>{t('header.loginAria', 'Iniciar sesión')}</Link>}
          <Link to="/contacto">{t('pageTitle.contact', 'Contacto')}</Link>
          <Link to="/privacidad">{t('footer.privacy', 'Privacidad')}</Link>
          <Link to="/terminos">{t('footer.terms', 'Términos')}</Link>
        </nav>
      </div>

      <ImageLightbox
        images={galleryImages}
        initialIndex={lightboxIndex < 0 ? 0 : lightboxIndex}
        isOpen={lightboxIndex >= 0}
        onClose={() => setLightboxIndex(-1)}
        label={t('footer.galleryLabel', 'Footer gallery')}
      />
    </footer>
  )
}

// «Live show» no se traduce nunca (pedido de Fedev, 13-nov-2026). En translations.js ya va
// igual en los dos idiomas; esto lo marca translate="no" para que tampoco lo cambie el
// traductor automático del navegador.
function sinTraducirLiveShow(texto) {
  return String(texto).split(/(live\s*shows?)/i).map((parte, i) => (
    i % 2 ? <span key={i} translate="no">{parte}</span> : parte
  ))
}

// Lista blanca, no lista negra: con `%` un email como a@b.com%3Fbcc%3Dx@y.com
// volvía a meter parámetros al decodificarse el mailto (sekh SEC-001).
function emailValido(email) {
  return typeof email === 'string' && /^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(email)
}

export default FooterSection

