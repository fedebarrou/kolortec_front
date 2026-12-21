import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { trackEvent } from '../../../shared/services/tracking'
import { loadCategories } from '../../../data/categories.js'
import { getProductBlogs, getProductMedia, getSiteConfig, loadProductDetail } from '../../../shared/services/contentService'
import {
  abrirArchivo,
  familiaDoc,
  getSesionCacheada,
  guardarIntento,
  propsDeDescarga,
  requiereLogin,
  leerIntento,
  olvidarIntento,
} from '../../../shared/services/downloadService'
import ImageLightbox from '../../../shared/components/ImageLightbox'
import { useTelefonosCuenta } from '../../../shared/hooks/useTelefonosCuenta'
import { linkWhatsapp, telefonoDeTipo } from '../../../shared/services/telefonosCuenta'
import LoginRequiredDialog from '../../../shared/components/LoginRequiredDialog'
import ProductCard from '../../catalog/components/ProductCard'
import CatalogUnavailablePage from '../../catalog/components/CatalogUnavailablePage'
import ProductBlogs from '../components/ProductBlogs'
import ProductMedia from '../components/ProductMedia'
import ProductReviews from '../components/ProductReviews'
import ReferenceMaterial from '../components/ReferenceMaterial'
import InnovacionesGrilla from '../components/InnovacionesGrilla'
import { usaGrilla } from '../../../shared/utils/innovaciones-grilla'
import { NOMBRE_LIVESHOW } from '../helpers/mediaHelpers'
import { buildMarqueeLoop, marqueeDuration } from '../../../shared/utils/marquee'
import { useMarqueeFill } from '../../../shared/hooks/useMarqueeFill'
import { useRevealSections } from '../../../shared/hooks/useRevealSections'
import { useLanguage } from '../../../shared/i18n/LanguageProvider'
import Seo from '../../../shared/seo/Seo'
import { vienesDeSuCategoria } from '../helpers/origenFicha.js'
import StockBarra from '../../../shared/components/StockBarra'
import { SITE } from '../../../shared/seo/Seo'
import { productJsonLd, breadcrumbJsonLd } from '../../../shared/seo/jsonLd'
import { tituloSeoProducto } from '../../../shared/seo/titulo-producto'
import { autoTranslateText, getAutoTranslatedTextTarget } from '../../../shared/services/dynamicTranslationService'
// Enlaces que salen de la API: sólo http(s), mailto:, tel: o rutas propias (nunca javascript:).
import { safeHref } from '../../landing/_hero-renderer/cssSafe'

function formatPrice(value, moneda) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return 'Consultar precio'
  return `${moneda || 'USD'} ${n.toLocaleString('es-AR')}`
}

/**
 * Una lista de documentos descargables (manuales o librerías).
 *
 * Dos cosas que antes no estaban:
 *  - El botón lleva AL ARCHIVO. Antes abría el diálogo de login y ahí moría el
 *    viaje: `item.url` no se usaba en ninguna parte de la ficha. Lo que se
 *    puede bajar sin identificarse va en un <a> real (copiable, abrible en
 *    pestaña nueva, visible para un crawler); lo que pide sesión sigue siendo
 *    un <button>, ahora con candado en vez de flecha, para que se vea ANTES de
 *    clickear que va a pedir algo.
 *  - Estado vacío. El panel de librerías quedaba en 2px de alto: un rectángulo
 *    invisible que no decía nada.
 */
function ListaDescargas({ items, downloadCta, onGated, vacio }) {
  if (!items || items.length === 0) {
    return (
      <div className="border border-dashed border-[#2a2a2a] px-5 py-8 text-center">
        <p className="m-0 text-[0.9rem] leading-[1.5] text-[#aeb2ba]">{vacio}</p>
      </div>
    )
  }

  const claseCta = 'inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#383838] px-3 py-2 text-[12px] font-bold uppercase tracking-[0.08em] text-[#f2f2f2] transition hover:border-primary hover:bg-primary hover:text-[#090909]'

  return (
    <div className="border-y border-[#2a2a2a] divide-y divide-[#2a2a2a]">
      {items.map((item) => {
        const conLogin = requiereLogin(item)
        const icono = (
          <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">
            {conLogin ? 'lock' : 'download'}
          </span>
        )
        return (
          <article key={item.url || item.label} className="kt-reveal-item flex items-center justify-between gap-4 py-3.5">
            {/* `min-w-0`: el nombre del archivo es lo único elástico del renglón
                (el botón es shrink-0). Sin esto un nombre largo empuja al CTA
                fuera de la caja en vez de partirse, y eso se nota en 390. */}
            <div className="grid min-w-0 gap-1">
              <span className="text-[0.95rem] font-bold text-[#f2f2f2]">{item.label}</span>
              <strong className="text-[0.82rem] font-semibold text-[#aeb2ba]">
                {[item.size, item.type].filter(Boolean).join(' · ') || '—'}
              </strong>
            </div>
            {conLogin ? (
              <button type="button" onClick={() => onGated(item)} className={claseCta}>
                {icono}
                {downloadCta}
              </button>
            ) : (
              <a {...propsDeDescarga(item)} className={claseCta}>
                {icono}
                {downloadCta}
              </a>
            )}
          </article>
        )
      })}
    </div>
  )
}

// Tope de espera de «volver» a la lista de categorías si todavía no llegó.
const CATEGORIAS_ESPERA_MS = 1500

function ProductDetailPage() {
  // Números de la CUENTA: sin ninguno cargado, la consulta por WhatsApp no aparece.
  const telefonos = useTelefonosCuenta()
  const { t, lang } = useLanguage()
  const navigate = useNavigate()
  const location = useLocation()

  const { slug } = useParams()
  // Data-driven: cargamos el producto REAL desde la API de tiendita por su id/slug.
  const [product, setProduct] = useState(null)
  // false = la API de productos no contestó (500, red, un 200 que no es lista). Con `product === null` y `disponible` true el producto
  // de verdad no existe: «Producto no encontrado» (la misma página que categoría y línea). Con false: «No pudimos mostrar» + Reintentar.
  const [disponible, setDisponible] = useState(true)
  // «Volver» de la ficha: SIEMPRE lleva a la categoría del producto (`/products/<category>`, o
  // `/products` si no tiene), entres por donde entres (landing, destacados, buscador, catálogo,
  // otra ficha, link directo). Decisión de Fedev, 21-oct: «estamos en un cabezal móvil, quiero
  // que al volver vaya a Cabezales móviles».
  // Una sola excepción de MECÁNICA, no de destino: si la página anterior es justo ESA categoría
  // (CategoryPage marca `state.desde === 'categoria'` y su slug, helpers/origenFicha.js) y hay una
  // entrada anterior de la app (`history.state.idx > 0`), se hace `navigate(-1)`: así conserva el
  // ?etiqueta= elegido y el scroll. En cualquier otro caso se navega a la categoría.
  // El botón atrás del NAVEGADOR no pasa por acá: sigue siendo el historial.
  // Las categorías que EXISTEN (/public/categorias). Un producto cuya categoría no está ahí (borrada, o nunca publicada) no
  // puede mandar a una página «Categoría no encontrada»: «volver» va a /products. Se cargan al entrar (la referencia guarda
  // { estado: 'cargando' | 'ok' | 'caida', slugs }): con la API caída no se puede afirmar que una categoría no exista, así que
  // «volver» sigue yendo a la del producto (su página dice «no pudimos cargar»).
  // Si tocan la flecha ANTES de que lleguen, se espera la lista con un tope corto (CATEGORIAS_ESPERA_MS) y, si no llegó a
  // tiempo, se sigue con la categoría del producto: sin la espera, un producto huérfano mandaba a /products/<inexistente>.
  const categoriasRef = useRef({ estado: 'cargando', slugs: null, promesa: null })
  // slug → nombre de la categoría, para el título SEO y las migas (el producto sólo trae el slug). Es estado y no
  // referencia porque el <title> tiene que volver a pintarse cuando llega la lista.
  const [nombresCategoria, setNombresCategoria] = useState(null)
  useEffect(() => {
    let mounted = true
    categoriasRef.current.promesa = loadCategories().then(({ list, available }) => {
      if (!mounted) return
      categoriasRef.current = { ...categoriasRef.current, estado: available ? 'ok' : 'caida', slugs: available ? new Set(list.map((c) => c.slug)) : null }
      if (available) setNombresCategoria(new Map(list.map((c) => [c.slug, c.name || ''])))
    })
    return () => { mounted = false }
  }, [])
  // «Volver» en curso (sólo mientras ESPERA la lista de categorías): la guarda impide el doble toque (dos navegaciones, idx 0 → 2) y
  // deshabilita las dos flechas (la de escritorio y la de `nav.sticky` de celular) con `aria-busy`. `turno` cancela la
  // espera si el usuario se fue antes de que resolviera (cambió la ruta —el pathname, no el hash— o se desmontó la ficha): sin esto el navigate corría igual
  // después del await y lo mandaba a una categoría que ya no era la suya.
  const [volviendo, setVolviendo] = useState(false)
  const volviendoRef = useRef(false)
  const turno = useRef(0)
  useEffect(() => () => {
    turno.current += 1
    volviendoRef.current = false
    setVolviendo(false)
  }, [location.pathname]) // la ruta, no location.key: el spy de secciones reemplaza el hash de la ficha y eso no es irse
  const volver = async () => {
    if (volviendoRef.current) return
    const declarada = product?.category ? String(product.category) : ''
    if (declarada && categoriasRef.current.estado === 'cargando') {
      const mio = turno.current
      volviendoRef.current = true
      setVolviendo(true)
      await Promise.race([categoriasRef.current.promesa, new Promise((resolve) => setTimeout(resolve, CATEGORIAS_ESPERA_MS))])
      if (turno.current !== mio) return
      volviendoRef.current = false
      setVolviendo(false)
    }
    const { slugs } = categoriasRef.current
    const cat = declarada && slugs && !slugs.has(declarada) ? '' : declarada
    const idx = typeof window !== 'undefined' ? window.history.state?.idx : 0
    if (typeof idx === 'number' && idx > 0 && vienesDeSuCategoria(location.state, cat)) {
      navigate(-1)
      return
    }
    navigate(cat ? `/products/${encodeURIComponent(cat)}` : '/products')
  }
  // Clave (slug + reintento) de la última carga terminada: "cargando" se DERIVA
  // de si coincide con la clave actual, en vez de prender un flag desde el efecto.
  const [loadedKey, setLoadedKey] = useState(null)
  const [showPrices, setShowPrices] = useState(true)
  const [showReviews, setShowReviews] = useState(true)
  // Contador de reintentos: el adapter no distingue "no existe" de "no contesta"
  // (fetchWithFallback se traga el error y devuelve null en los dos casos), así
  // que la pantalla vacía ofrece REINTENTAR en vez de afirmar que el producto
  // no existe. Cambiar el contador vuelve a disparar el efecto.
  const [reintento, setReintento] = useState(0)
  const fetchKey = `${slug}|${reintento}`
  const loading = loadedKey !== fetchKey
  useEffect(() => {
    let mounted = true
    loadProductDetail(slug).then(({ product: p, available }) => {
      if (!mounted) return
      setProduct(p)
      setDisponible(available)
      setLoadedKey(`${slug}|${reintento}`)
    })
    return () => { mounted = false }
  }, [slug, reintento])
  useEffect(() => {
    let mounted = true
    getSiteConfig().then((c) => {
      if (!mounted) return
      setShowPrices(c.showPrices)
      setShowReviews(c.showReviews)
    })
    return () => { mounted = false }
  }, [])
  // Notas del blog asociadas a ESTE producto (relación ya cargada en tiendita).
  // Va por el id interno, que es lo que filtra /public/blog?producto_id=.
  //
  // Se guarda { id, posts } y no una lista suelta: navegando de un producto a otro,
  // una lista suelta seguiría mostrando las notas del ANTERIOR hasta que resuelva el
  // fetch nuevo. Con el id adentro, el render descarta lo que no es de este producto
  // sin necesidad de vaciar el estado en el cuerpo del efecto.
  const [blogsByProduct, setBlogsByProduct] = useState({ id: null, posts: [] })
  useEffect(() => {
    const productId = product?.id
    if (!productId) return undefined
    let mounted = true
    getProductBlogs(productId).then((posts) => {
      if (mounted) setBlogsByProduct({ id: productId, posts })
    })
    return () => { mounted = false }
  }, [product?.id])
  const productBlogs = blogsByProduct.id && blogsByProduct.id === product?.id ? blogsByProduct.posts : []
  // «Liveshow» (antes «En obra»): fotos y videos de trabajos reales asociados al producto
  // (/public/galeria?producto_id=). Mismo patrón que las notas: el id va adentro del
  // estado para descartar lo que no es de este producto; sin media → [] y no hay
  // sección ni lengüeta.
  const [mediaByProduct, setMediaByProduct] = useState({ id: null, items: [] })
  useEffect(() => {
    const productId = product?.id
    if (!productId) return undefined
    let mounted = true
    getProductMedia(productId).then((items) => {
      if (mounted) setMediaByProduct({ id: productId, items })
    })
    return () => { mounted = false }
  }, [product?.id])
  const productMedia = mediaByProduct.id && mediaByProduct.id === product?.id ? mediaByProduct.items : []
  // Relacionados: el carrusel se repite hasta tapar el ancho de pantalla (ver
  // useMarqueeFill). Con 10 productos y un monitor ancho, duplicar el set dejaba
  // media pista más angosta que el viewport y se veía el hueco girando.
  const relatedCount = product?.related?.length ?? 0
  const [relatedFillRef, relatedRepeats] = useMarqueeFill(relatedCount, 12)
  const detailBodyRef = useRevealSections()
  const heroImageRef = useRef(null)
  const lensRef = useRef(null)
  // Sección a la que estamos yendo por un click de tab (el spy se calla hasta
  // que el scroll suave termina). Se limpia solo, ver goToSection.
  const destinoTabRef = useRef(null)
  const destinoTimerRef = useRef(null)
  useEffect(() => () => { if (destinoTimerRef.current) clearTimeout(destinoTimerRef.current) }, [])

  // Lupa cuadrada: magnifica solo la zona de la imagen bajo el cursor.
  const LENS_SIZE = 240
  const LENS_ZOOM = 2.5

  const handleHeroMouseMove = (event) => {
    const fig = heroImageRef.current
    const lens = lensRef.current
    if (!fig || !lens) return
    // Sobre las flechas no hay lupa: taparía el botón que se está por tocar.
    if (event.target.closest?.('.kt-detail-arrow')) {
      lens.style.opacity = '0'
      return
    }
    const img = fig.querySelector('img')
    if (!img) return
    const rect = fig.getBoundingClientRect()
    const half = LENS_SIZE / 2
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const left = Math.max(0, Math.min(rect.width - LENS_SIZE, x - half))
    const top = Math.max(0, Math.min(rect.height - LENS_SIZE, y - half))
    // El fondo se muestrea desde el cursor REAL (no desde la posición clampeada de la lupa):
    // así en los bordes la ventana llega hasta el borde de la imagen zoomeada.
    // La foto va con object-fit:contain: lo DIBUJADO puede ser más chico que la
    // caja del <img> (bandas a los costados en una foto muy vertical). La lupa
    // muestrea sobre lo dibujado, no sobre la caja, o se corre del cursor.
    const ir = img.getBoundingClientRect()
    const nw = img.naturalWidth || ir.width
    const nh = img.naturalHeight || ir.height
    const escala = Math.min(ir.width / nw, ir.height / nh)
    const dw = nw * escala
    const dh = nh * escala
    const ox = ir.left - rect.left + (ir.width - dw) / 2
    const oy = ir.top - rect.top + (ir.height - dh) / 2
    const bgX = Math.max(0, Math.min(dw * LENS_ZOOM - LENS_SIZE, (x - ox) * LENS_ZOOM - half))
    const bgY = Math.max(0, Math.min(dh * LENS_ZOOM - LENS_SIZE, (y - oy) * LENS_ZOOM - half))
    lens.style.backgroundImage = `url("${img.currentSrc || img.src}")`
    lens.style.backgroundSize = `${dw * LENS_ZOOM}px ${dh * LENS_ZOOM}px`
    lens.style.backgroundPosition = `${-bgX}px ${-bgY}px`
    lens.style.left = `${left}px`
    lens.style.top = `${top}px`
    lens.style.opacity = '1'
  }

  const handleHeroMouseLeave = () => {
    const lens = lensRef.current
    if (lens) lens.style.opacity = '0'
  }

  const relatedMarqueeCallbackRef = (node) => {
    if (!node) return
    if (node.__ktInfiniteCleanup) return
    const onScroll = () => {
      const half = node.scrollWidth / 2
      if (half <= 0) return
      if (node.scrollLeft >= half) {
        node.scrollLeft -= half
      } else if (node.scrollLeft <= 0) {
        node.scrollLeft += half
      }
    }
    node.addEventListener('scroll', onScroll, { passive: true })
    node.__ktInfiniteCleanup = () => node.removeEventListener('scroll', onScroll)
  }
  const [selectedVariantId] = useState(product?.variants?.[0]?.id ?? '')

  // Presentación (kit / pack / caja vs suelto). `presentaciones` viene vacío salvo
  // que el producto tenga más de una: sin lengüetas la ficha es la de siempre (el
  // precio y el mensaje de consulta salen de `product`). La elegida arranca en la
  // primera (la variante principal, la del precio de siempre); si el id guardado
  // ya no existe —otro producto— cae a la primera.
  const [presentacionId, setPresentacionId] = useState(null)
  const presentaciones = product?.presentaciones ?? []
  const presentacionElegida = presentaciones.find((o) => o.id === presentacionId) ?? presentaciones[0] ?? null
  const soloKit = presentaciones.length === 0 && !!product?.presentacion?.texto
  const etiquetaPresentacion = (o) => o.label ?? t('productDetail.loose', 'Suelto')
  // Consulta por WhatsApp de ESTE producto (con su presentación): la usan el CTA de la
  // barra de secciones y el botón «Consultar por este equipo» del visor de «Liveshow».
  const telefonoConsulta = telefonoDeTipo(telefonos, 'ventas')
  const consultaHref = product && telefonoConsulta
    ? linkWhatsapp(telefonoConsulta.numero, `Hola, estoy interesado en ${product.name}${presentacionElegida ? ` (${presentacionElegida.label ?? 'Suelto'})` : soloKit ? ` (${product.presentacion.texto})` : ''}`)
    : ''
  const precioMostrado = presentacionElegida ? presentacionElegida.price : product?.price
  const monedaMostrada = presentacionElegida ? presentacionElegida.moneda : product?.moneda
  // Flechas del radiogroup: mueve la selección y el foco a la lengüeta vecina.
  const moverPresentacion = (event) => {
    const paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!paso || presentaciones.length < 2) return
    event.preventDefault()
    const i = presentaciones.findIndex((o) => o.id === presentacionElegida?.id)
    const sig = presentaciones[(i + paso + presentaciones.length) % presentaciones.length]
    setPresentacionId(sig.id)
    const grupo = event.currentTarget
    requestAnimationFrame(() => grupo.querySelector('[aria-checked="true"]')?.focus())
  }

  // La galería se calcula ACÁ ARRIBA, antes que `tabs`: el tab "Imágenes" sólo
  // tiene sentido si existe la tira de miniaturas, y para saberlo hay que tener
  // la galería armada. Antes el tab dependía de `product.gallery.length > 0`
  // (una sola foto ya lo mostraba) y apuntaba a un ancla que ni existía.
  const selectedVariant = useMemo(
    () => product?.variants?.find((variant) => variant.id === selectedVariantId) ?? product?.variants?.[0],
    [product, selectedVariantId],
  )

  const galleryImages = useMemo(() => {
    const baseGallery = (product?.gallery ?? []).filter(Boolean)
    const primaryCandidate = selectedVariant?.image || product?.heroImage

    if (primaryCandidate && !baseGallery.includes(primaryCandidate)) {
      return [primaryCandidate, ...baseGallery]
    }

    return baseGallery.length > 0 ? baseGallery : [primaryCandidate].filter(Boolean)
  }, [product, selectedVariant])

  const [activeTab, setActiveTab] = useState('about')
  const [isVideoOpen, setIsVideoOpen] = useState(true)
  const [currentVideoIndex, setCurrentVideoIndex] = useState(0)
  const [isDownloadsOpen, setIsDownloadsOpen] = useState(true)
  const [isAccessoriesOpen, setIsAccessoriesOpen] = useState(true)
  const [activeDownloadPanel, setActiveDownloadPanel] = useState('manuals')
  const [galleryLightboxIndex, setGalleryLightboxIndex] = useState(-1)
  const [downloadIntent, setDownloadIntent] = useState(null)
  // Archivo pedido antes de mandar al usuario a loguearse (ver downloadService).
  const [descargaPendiente, setDescargaPendiente] = useState(null)
  // Alto REAL del navbar del sitio: es el `top` de la barra sticky de móvil.
  // Medido y no hardcodeado porque el navbar cambia de alto con el idioma y el
  // ancho, y una barra 4px corrida se lee como un error de maquetado.
  const [navTop, setNavTop] = useState(68)
  // Dónde se clava el recuadro de detalle de las innovaciones (compu): debajo del navbar del sitio MÁS la barra de
  // secciones de la ficha (la que esté visible: la de escritorio o la de móvil, la otra mide 0), más 12px de aire.
  const [stickyTop, setStickyTop] = useState(132)
  // Traducción de la descripción corta: el texto inmediato (normalizado, o '' si no
  // hay) se DERIVA en el render; el estado sólo guarda el resultado asíncrono del
  // traductor, atado a la clave (idioma + texto) para el que se pidió.
  const shortDescriptionTarget = useMemo(() => {
    const source = product?.shortDescription ?? ''
    if (!source) return null
    const { normalized, sourceLang } = getAutoTranslatedTextTarget(source, lang)
    return normalized ? { normalized, sourceLang } : null
  }, [product?.shortDescription, lang])
  const [asyncShortDescription, setAsyncShortDescription] = useState(null)
  const shortDescriptionKey = shortDescriptionTarget ? `${lang}|${shortDescriptionTarget.normalized}` : ''
  const translatedShortDescription = !shortDescriptionTarget
    ? ''
    : asyncShortDescription?.key === shortDescriptionKey
      ? asyncShortDescription.text
      : shortDescriptionTarget.normalized
  const tabs = useMemo(() => {
    const list = [{ id: 'about', label: t('productDetail.tabs.about', 'About') }]
    // > 1 y no > 0: con una sola foto no hay tira de miniaturas, o sea que
    // #gallery no existe en el DOM y el tab llevaba a la nada.
    if (galleryImages.length > 1) list.push({ id: 'gallery', label: t('productDetail.tabs.gallery', 'Fotos') })
    if ((product?.videos?.length ?? 0) > 0) list.push({ id: 'video', label: t('productDetail.tabs.video', 'Video') })
    if ((product?.downloads?.length ?? 0) > 0) list.push({ id: 'downloads', label: t('productDetail.tabs.downloads', 'Descargas') })
    if ((product?.accessories?.length ?? 0) > 0) list.push({ id: 'accessories', label: t('productDetail.tabs.accessories', 'Accesorios') })
    if ((product?.technicalSpecs?.length ?? 0) > 0) list.push({ id: 'technical-specs', label: t('productDetail.tabs.technicalSpecs', 'Especificaciones') })
    // Última, en el mismo orden que la página (la sección va debajo de «También te puede interesar»).
    // `nuevo`: la lengüeta se pinta con el color de marca (mockup C).
    if (productMedia.length > 0) list.push({ id: 'media', label: NOMBRE_LIVESHOW, sinTraducir: true, nuevo: true })
    return list
  }, [t, product, galleryImages.length, productMedia.length])

  // Se MIDE la altura real de las dos barras en vez de hardcodear 74/88 + 40/44.
  // Los números fijos ya no coincidían con nada: en 1440 el lienzo tiene
  // zoom 0.75, así que la barra de tabs que en CSS dice 52px mide 40 en
  // pantalla, y en móvil la barra de la ficha directamente no existía. Un
  // offset equivocado es justamente lo que dejaba al spy peleando por décimas.
  const getStickyOffset = () => {
    // SUMA de todos los matches, no el primero: `[data-kt-detail-nav]` lo llevan
    // la barra de escritorio y la de móvil, y en el DOM la de escritorio va
    // primera. Con querySelector, en el celu medíamos la barra OCULTA (0px) y la
    // sección quedaba metida debajo de la que sí se ve.
    const alto = (sel) => Array.from(document.querySelectorAll(sel))
      .reduce((acc, el) => acc + el.getBoundingClientRect().height, 0)
    return alto('.site-header') + alto('[data-kt-detail-nav]') + 8
  }

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [slug])

  useEffect(() => {
    const medir = () => {
      const h = document.querySelector('.site-header')?.getBoundingClientRect().height
      if (h) setNavTop(Math.round(h))
      const barras = Array.from(document.querySelectorAll('[data-kt-detail-nav]')).reduce((a, el) => a + el.getBoundingClientRect().height, 0)
      if (h) setStickyTop(Math.round(h + barras + 12))
    }
    medir()
    window.addEventListener('resize', medir)
    // La barra de secciones de la ficha no existe mientras carga el producto, y las barras cambian de alto con las
    // fuentes y el idioma: se vuelve a medir cuando aparece (`loading`) y cuando cambia el tamaño de cualquiera.
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(medir)
    document.querySelectorAll('.site-header, [data-kt-detail-nav]').forEach((el) => ro?.observe(el))
    return () => {
      window.removeEventListener('resize', medir)
      ro?.disconnect()
    }
  }, [loading])

  // Vuelta del login: si quedó un archivo pedido para ESTA ficha y ahora hay
  // sesión, se lo ofrecemos en un aviso arriba de Descargas. No se dispara solo
  // porque una bajada sin gesto del usuario la bloquea el navegador.
  useEffect(() => {
    const intento = leerIntento(`/producto/${slug || ''}`)
    if (!intento) return undefined
    let vivo = true
    getSesionCacheada().then((sesion) => {
      if (vivo && sesion) setDescargaPendiente(intento)
    })
    return () => { vivo = false }
  }, [slug])

  // Track product_view — fire-and-forget, never blocks render.
  useEffect(() => {
    if (!slug) return
    trackEvent({
      event_type: 'product_view',
      path: `/producto/${slug}`,
      product_id: slug,
    })
  }, [slug])

  useEffect(() => {
    if (!shortDescriptionTarget) return undefined
    const { normalized, sourceLang } = shortDescriptionTarget
    if (sourceLang === lang) return undefined

    let cancelled = false
    autoTranslateText({ text: normalized, from: sourceLang, to: lang }).then((translated) => {
      if (!cancelled) {
        setAsyncShortDescription({ key: `${lang}|${normalized}`, text: translated || normalized })
      }
    })

    return () => {
      cancelled = true
    }
  }, [lang, shortDescriptionTarget])

  useEffect(() => {
    const onScroll = () => {
      // Mientras corre un scroll pedido por un click de tab, el tab lo manda el
      // click y no el spy: durante la animación suave el spy iba marcando todas
      // las secciones intermedias y terminaba peleando con el destino.
      if (destinoTabRef.current) return

      const offset = getStickyOffset()
      let current = tabs[0]?.id ?? 'about'

      // TOLERANCIA, y no `<= 0` pelado. El lienzo con zoom deja el layout en
      // coordenadas fraccionarias (medido: top 140.25 contra offset 140), así
      // que al aterrizar justo sobre una sección la resta daba +0.25 y ganaba
      // la ANTERIOR: clickeabas "Descargas" y se encendía "Video". 3px cubre el
      // redondeo del scroll y sigue siendo mucho menos que cualquier sección.
      const TOLERANCIA = 3
      tabs.forEach((tab) => {
        const section = document.getElementById(tab.id)
        if (section && section.getBoundingClientRect().top - offset <= TOLERANCIA) {
          current = tab.id
        }
      })

      setActiveTab(current)
    }

    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })

    return () => {
      window.removeEventListener('scroll', onScroll)
    }
  }, [tabs])

  // Reveal de las secciones de la ficha (.kt-detail-anim). El hook engancha cada sección en
  // cuanto se monta —«Video», «Liveshow», «Notas relacionadas» llegan con SU propio fetch, después
  // del primer render—, así que ya no hay deps a mano que olvidar (VIS-001).

  // El filtro viejo era /software|firmware/i SOBRE EL LABEL, y los documentos
  // que carga el tenant se llaman "Ficha técnica…" y "Carta DMX…": no matcheaba
  // NUNCA. El panel de Librerías medía 2px de alto en todos los productos.
  // familiaDoc() clasifica por extensión primero (csv/gdtf/ies/zip… = librería)
  // y usa el mismo criterio que la página /descargas.
  const softwareDownloads = useMemo(
    () => (product?.downloads ?? []).filter((item) => familiaDoc(item) === 'libreria'),
    [product],
  )
  const manualDownloads = useMemo(
    () => (product?.downloads ?? []).filter((item) => familiaDoc(item) !== 'libreria'),
    [product],
  )

  const technicalSpecColumns = useMemo(() => {
    const specs = product?.technicalSpecs ?? []
    const mid = Math.ceil(specs.length / 2)
    return [specs.slice(0, mid), specs.slice(mid)]
  }, [product])

  // Marquee de accesorios: repetimos la lista hasta llenar el ancho (al menos
  // ~8 items por mitad) y duplicamos en dos mitades identicas, asi el loop a
  // -50% es continuo y nunca queda espacio en blanco entre el ultimo y el primero.
  const marqueeAccessories = useMemo(() => {
    const base = product?.accessories ?? []
    if (base.length === 0) return []
    const repeats = Math.max(1, Math.ceil(8 / base.length))
    const half = Array.from({ length: repeats }, () => base).flat()
    return [...half, ...half]
  }, [product?.accessories])

  const [activeImageIndex, setActiveImageIndex] = useState(0)
  const previewStripRef = useRef(null)

  // Al cambiar de producto o la cantidad de fotos se vuelve a la primera (ajuste
  // de estado en el render, sin pasar por un efecto).
  const galleryKey = `${slug}|${galleryImages.length}`
  const [prevGalleryKey, setPrevGalleryKey] = useState(galleryKey)
  if (prevGalleryKey !== galleryKey) {
    setPrevGalleryKey(galleryKey)
    setActiveImageIndex(0)
    setCurrentVideoIndex(0)
  }

  // Proporción del visor de fotos (ancho / alto): la de la PRIMERA foto que carga de este producto, y se mantiene
  // al pasar de foto. Antes el visor medía lo que medía la foto del momento, así que con fotos de proporciones
  // distintas las flechas y las miniaturas saltaban en cada paso (pedido de Fedev, 14-nov-2026). Las demás fotos
  // entran enteras adentro (object-fit: contain). Va con su clave: al cambiar de producto se vuelve a medir.
  const [proporcionVisor, setProporcionVisor] = useState({ key: null, valor: 0 })
  const proporcionFoto = proporcionVisor.key === galleryKey ? proporcionVisor.valor : 0
  const alCargarFoto = (event) => {
    const img = event.currentTarget
    img.dataset.cargada = '1'
    if (!proporcionFoto && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setProporcionVisor({ key: galleryKey, valor: img.naturalWidth / img.naturalHeight })
    }
  }

  // Centra la miniatura en la tira sin mover el scroll de la PÁGINA
  // (scrollIntoView movía las dos cosas).
  const centrarMiniatura = (index) => {
    const strip = previewStripRef.current
    const btn = strip?.children?.[index]
    if (!strip || !btn) return
    strip.scrollTo({
      left: btn.offsetLeft - (strip.clientWidth - btn.offsetWidth) / 2,
      behavior: 'smooth',
    })
  }

  const elegirImagen = (index) => {
    setActiveImageIndex(index)
    centrarMiniatura(index)
  }

  // Flechas de la foto principal (pedido del cliente, oct-2026). Dan la vuelta:
  // desde la última, «siguiente» vuelve a la portada.
  const pasarImagen = (paso) => {
    const total = galleryImages.length
    if (total < 2) return
    elegirImagen((activeImageIndex + paso + total) % total)
  }

  const goToSection = (id) => {
    const node = document.getElementById(id)
    if (!node) return
    const top = node.getBoundingClientRect().top + window.scrollY - getStickyOffset()
    // El spy queda mudo hasta que el scroll suave frena. Sin esto el propio
    // viaje encendía y apagaba cada tab intermedio.
    destinoTabRef.current = id
    window.scrollTo({ top, behavior: 'smooth' })
    if (destinoTimerRef.current) clearTimeout(destinoTimerRef.current)
    destinoTimerRef.current = setTimeout(() => { destinoTabRef.current = null }, 900)
  }

  // Sólo para los archivos con gate (firmware, instaladores, librerías de
  // carga): si ya hay sesión se baja derecho —el diálogo se le mostraba hasta a
  // quien ya estaba logueado, porque nadie miraba nunca la sesión—, y si no,
  // se ANOTA qué archivo era antes de mandarlo al login.
  const pedirDescarga = (item) => {
    getSesionCacheada().then((sesion) => {
      if (sesion) {
        olvidarIntento() // ya hay sesión y se lo lleva: no hay nada pendiente que ofrecer después
        abrirArchivo(item)
        return
      }
      guardarIntento(item, `/producto/${slug || ''}`)
      setDownloadIntent(item)
    })
  }

  if (loading) {
    return (
      <section className="flex min-h-screen items-center justify-center bg-[color:var(--bg)] px-6">
        <p className="animate-pulse text-[color:var(--muted)]">Cargando producto…</p>
      </section>
    )
  }

  // La lista llegó y el producto no está: un 404 REAL. Sólo acá se afirma «no encontrado».
  if (!product && disponible) {
    return <CatalogUnavailablePage path={`/producto/${slug || ''}`} variant="product-not-found" />
  }

  if (!product) {
    // La API no contestó: NO afirmamos "no existe" (decirle a alguien que su producto no existe porque se le cayó el wifi es
    // mentirle). Se nombran las dos causas posibles y se ofrece la acción de cada una.
    return (
      <section className="min-h-screen bg-[color:var(--bg)] px-6 py-[42px] lg:px-40">
        <Seo
          title={t('seo.productUnavailable', 'Producto no disponible · Kolortec')}
          description={t('seo.productUnavailableDesc', 'No pudimos cargar este producto en este momento. Volvé a intentar en unos minutos.')}
          path={`/producto/${slug || ''}`}
          noindex
        />
        <div>
          {/* Misma escala de h1 que «Producto no encontrado» (CatalogUnavailablePage): en la ficha no hay dos tamaños de título de error. */}
          <h1 className="title-font m-0 mb-2 text-[clamp(2.4rem,6vw,4.6rem)] leading-[1.02]">
            {t('productDetail.unavailableTitle', 'No pudimos mostrar este producto')}
          </h1>
          <p className="mb-6 max-w-[62ch] text-[color:var(--muted)]">
            {t('productDetail.unavailableSubtitle', 'Puede que ya no esté publicado, o que la conexión se haya cortado justo ahora. Probá de nuevo; si sigue igual, mirá el catálogo completo.')}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setReintento((n) => n + 1)}
              className="inline-flex items-center gap-2 rounded-[8px] bg-primary px-5 py-3 text-[0.75rem] font-extrabold uppercase tracking-[0.12em] text-[#0b0b0b] transition hover:-translate-y-0.5"
            >
              <span className="material-symbols-outlined text-[17px] leading-none" aria-hidden="true">refresh</span>
              {t('productDetail.retry', 'Reintentar')}
            </button>
            <Link
              className="inline-flex items-center rounded-[8px] border-2 border-white px-5 py-3 text-[0.75rem] font-extrabold uppercase tracking-[0.12em] text-white transition hover:bg-white hover:text-[#090909]"
              to="/products"
            >
              {t('productDetail.backToShop', 'Volver a tienda')}
            </Link>
          </div>
        </div>
      </section>
    )
  }

  const productPath = `/producto/${product.slug}`
  const productUrl = `${SITE}${productPath}`
  const ogImageAbs = product.ogImage && !product.ogImage.startsWith('http')
    ? `${SITE}${product.ogImage.startsWith('/') ? '' : '/'}${product.ogImage}`
    : product.ogImage
  const productLd = productJsonLd({
    name: product.name,
    description: product.seoDescription,
    image: ogImageAbs,
    sku: product.sku || product.slug,
    category: product.category,
    url: productUrl,
  })
  // Nombre de la categoría (si la lista ya llegó y la categoría existe): entra en el <title> y en las migas.
  const categoriaNombre = (product.category && nombresCategoria?.get(String(product.category))) || ''
  const breadcrumbLd = breadcrumbJsonLd([
    { name: 'Inicio', url: `${SITE}/` },
    { name: 'Productos', url: `${SITE}/products` },
    ...(categoriaNombre ? [{ name: categoriaNombre, url: `${SITE}/products/${product.category}` }] : []),
    { name: product.name, url: productUrl },
  ])

  return (
    <section className="kt-detail-page" style={{ '--kt-detail-top': `${stickyTop}px` }}>
      <Seo
        title={tituloSeoProducto(product.name, categoriaNombre)}
        description={product.seoDescription}
        path={productPath}
        image={product.ogImage}
        type="product"
        jsonLd={[productLd, breadcrumbLd]}
      />
      <main className="kt-detail-main">
        {/* `data-kt-detail-nav` lo miran getStickyOffset() y el spy: es "la barra
            de secciones que está visible ahora", sea esta o la de móvil. */}
        <header className="kt-detail-fixed-header" data-kt-detail-nav>
          <nav className="kt-detail-tabs" aria-label={t('a11y.sections', 'Secciones del producto')}>
            <div className="kt-detail-tabs-name">
              <button type="button" className="kt-detail-back" onClick={volver} disabled={volviendo} aria-busy={volviendo} aria-label={t('a11y.back', 'Volver')} title={t('a11y.back', 'Volver')}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15 5l-7 7 7 7" />
                </svg>
              </button>
              <strong className="title-font text-[13px] md:text-[14px] leading-none tracking-[0.14em]" translate="no">{product.name}</strong>
            </div>
            {/* Dos ajustes para que subir los rótulos de 11 a 12px no cueste ancho:
                - `gap` de 22 a 14px hasta xl, que devuelve los ~40px que suma la
                  tipografía. De 1280 para arriba sobra lugar y vuelve el respiro.
                - `safe center`: la tira es `justify-content:center` con
                  `overflow-x:auto` y la barra de scroll escondida. Centrado +
                  desbordado = el excedente se reparte a los DOS lados y el de la
                  izquierda queda fuera del alcance del scroll (scrollLeft no puede
                  ser negativo): en 1024 el primer rótulo estaba recortado y no
                  había forma de traerlo. Con `safe` centra sólo mientras entra y
                  se pega al inicio cuando no. */}
            <div className="kt-detail-tabs-links gap-[14px] xl:gap-[22px] [justify-content:safe_center]">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`text-[12px] ${activeTab === tab.id ? 'is-active' : ''}${tab.nuevo ? ' [&:not(.is-active)]:text-primary' : ''}`}
                  aria-current={activeTab === tab.id ? 'true' : undefined}
                  onClick={() => {
                    setActiveTab(tab.id)
                    goToSection(tab.id)
                  }}
                >
                  {tab.sinTraducir ? <span translate="no">{tab.label}</span> : tab.label}
                </button>
              ))}
            </div>
            {consultaHref ? (
              <a
                className="hidden lg:inline-flex self-stretch h-full items-center bg-primary text-black font-extrabold uppercase tracking-[0.08em] text-[12px] px-3 border border-primary rounded-none m-0 hover:brightness-105 transition"
                /* El número sale de la CUENTA (telefonosCuenta.js); sin número el botón no se dibuja. */
                href={consultaHref}
                target="_blank"
                rel="noreferrer"
              >
                {t('productDetail.inquiry', 'Inquiry')}
              </a>
            ) : null}
          </nav>
        </header>

        {/* Barra de secciones para CELULAR.
            La barra de escritorio la apaga `index.css` con
            `@media (max-width:640px){ .kt-detail-fixed-header{display:none} }`,
            que no es de este archivo. Resultado: en 390px una ficha de ~7100px
            de alto no tenía ni tabs ni "Volver" — ninguna forma de saltar a
            Descargas ni de salir al catálogo salvo scrollear todo y usar el
            botón del navegador.
            Va `sticky` bajo el header del sitio (que es sticky top-0) y se
            apaga a partir de 641px con `min-[641px]:hidden`, o sea justo donde
            la otra barra vuelve a aparecer: nunca hay dos, nunca hay ninguna. */}
        <nav
          data-kt-detail-nav
          aria-label={t('a11y.sections', 'Secciones del producto')}
          style={{ top: `${navTop}px` }}
          className="sticky z-30 flex items-center gap-2 border-b border-white/10 bg-[#1a1a1ae0] px-4 backdrop-blur-[8px] min-[641px]:hidden"
        >
          <button
            type="button"
            onClick={volver}
            disabled={volviendo}
            aria-busy={volviendo}
            aria-label={t('a11y.back', 'Volver')}
            title={t('a11y.back', 'Volver')}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/20 text-white/75 transition active:scale-95 disabled:cursor-progress disabled:opacity-50"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[15px] w-[15px] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2.2]">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-3.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map((tab) => (
              <button
                key={`m-${tab.id}`}
                type="button"
                aria-current={activeTab === tab.id ? 'true' : undefined}
                onClick={() => {
                  setActiveTab(tab.id)
                  goToSection(tab.id)
                }}
                className={`h-11 shrink-0 whitespace-nowrap border-b-2 text-[12px] font-bold uppercase tracking-[0.1em] transition ${
                  activeTab === tab.id ? 'border-primary text-[#f4f7fb]' : `border-transparent ${tab.nuevo ? 'text-primary' : 'text-[#c6ccd7]'}`
                }`}
              >
                {tab.sinTraducir ? <span translate="no">{tab.label}</span> : tab.label}
              </button>
            ))}
          </div>
        </nav>

        <div ref={detailBodyRef} className="kt-detail-body">
          <div className="kt-container">
            <section className="kt-detail-hero kt-detail-anim" id="about">
              <figure
                ref={heroImageRef}
                className="kt-detail-image kt-detail-hero-zoom"
                onMouseMove={handleHeroMouseMove}
                onMouseLeave={handleHeroMouseLeave}
              >
                {/* Envoltorio con el alto de la FOTO: la <figure> se estira al alto
                    de la columna derecha (grid stretch) y las flechas, centradas
                    contra ella, quedaban ~100px por debajo del medio de la imagen.
                    Con `data-fija` el envoltorio ya tiene la proporción de la primera foto y no cambia
                    al pasar de foto: las flechas se quedan donde están (ver proporcionFoto). */}
                <div
                  className="kt-detail-stage relative"
                  data-fija={proporcionFoto ? '1' : undefined}
                  style={proporcionFoto ? { aspectRatio: String(proporcionFoto) } : undefined}
                >
                  <button
                    type="button"
                    className="block h-full w-full cursor-zoom-in border-0 bg-transparent p-0"
                    onClick={() => setGalleryLightboxIndex(activeImageIndex)}
                    aria-label={`Abrir imagen principal de ${product.name}`}
                  >
                    {/* data-cargada: hasta que la foto carga, el CSS le reserva un alto
                        (aspect-ratio) para que la ficha no salte al aparecer (joan REG-001). */}
                    <img
                      key={galleryImages[activeImageIndex] || product.heroImage}
                      src={galleryImages[activeImageIndex] || product.heroImage}
                      alt={product.name}
                      onLoad={alCargarFoto}
                    />
                  </button>
                  {galleryImages.length > 1 ? (
                    <>
                      <button type="button" className="kt-marquee-arrow kt-marquee-arrow-prev kt-detail-arrow" onClick={() => pasarImagen(-1)} aria-label={t('productDetail.prevImage', 'Imagen anterior')}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
                      </button>
                      <button type="button" className="kt-marquee-arrow kt-marquee-arrow-next kt-detail-arrow" onClick={() => pasarImagen(1)} aria-label={t('productDetail.nextImage', 'Imagen siguiente')}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
                      </button>
                    </>
                  ) : null}
                </div>
                <span ref={lensRef} className="kt-zoom-lens" aria-hidden="true" />
              </figure>

              <div className="kt-detail-summary">
                <h1 className="title-font kt-detail-name text-[clamp(2.8rem,6vw,4.9rem)] leading-[0.95]" translate="no">{product.name}</h1>
                {translatedShortDescription ? <p className="kt-detail-intro">{translatedShortDescription}</p> : null}
                {showPrices || soloKit ? (
                  <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2" aria-live={presentaciones.length > 0 ? 'polite' : undefined}>
                    {/* «Consultar precio» de una presentación sin precio (el suelto de un
                        kit) va más chico y en gris —mockup kolortec-producto/a.html, `.sin`—
                        pero SÓLO con lengüetas: sin ellas la ficha es la de siempre. */}
                    {showPrices ? (
                      <strong
                        className={`title-font leading-none ${
                          presentaciones.length > 0 && !(Number(precioMostrado) > 0)
                            ? 'text-[clamp(1.4rem,2.2vw,1.9rem)] text-[color:var(--soft)]'
                            : 'text-[clamp(1.8rem,3vw,2.6rem)] text-primary'
                        }`}
                      >
                        {formatPrice(precioMostrado, monedaMostrada)}
                      </strong>
                    ) : null}
                    {/* Producto con UN solo kit (sin lengüetas): la ficha lo dice con la
                        misma etiqueta que la tarjeta del catálogo, junto al precio. */}
                    {soloKit ? (
                      <span
                        data-kt-presentacion
                        className="border border-[color:var(--line2)] px-2 py-1 text-[12px] font-black uppercase tracking-[0.06em]"
                        style={{ backgroundColor: 'rgba(10,10,10,0.82)', color: 'var(--ink)' }}
                      >
                        {product.presentacion.texto}
                      </span>
                    ) : null}
                  </div>
                ) : null}
                {presentaciones.length > 0 ? (
                  <>
                    <div id="kt-presentacion-label" className="kt-pres-label">
                      {t('productDetail.presentation', 'Presentación')}
                    </div>
                    <div
                      className="kt-pres-tabs"
                      role="radiogroup"
                      aria-labelledby="kt-presentacion-label"
                      onKeyDown={moverPresentacion}
                    >
                      {presentaciones.map((o) => {
                        const activa = o.id === presentacionElegida?.id
                        return (
                          <button
                            key={o.id}
                            type="button"
                            role="radio"
                            aria-checked={activa}
                            tabIndex={activa ? 0 : -1}
                            className="kt-pres-tab title-font"
                            onClick={() => setPresentacionId(o.id)}
                          >
                            {etiquetaPresentacion(o)}
                          </button>
                        )
                      })}
                    </div>
                  </>
                ) : null}
                {/* Nivel de stock (ajuste stock.indicador), pegado al precio y a las presentaciones: con lengüetas, el de la
                    presentación ELEGIDA; sin ellas, el del producto. null → no dibuja nada. */}
                <StockBarra nivel={presentacionElegida ? presentacionElegida.stockNivel : product.stockNivel} className="mt-4" />
                {/* Contenido principal reservado para INNOVACIONES (la ficha técnica va en su tab).
                    Si no hay innovaciones cargadas, no se muestra nada acá. */}
                {usaGrilla(product.innovations.length) ? (
                  <div className="mt-8 grid gap-4 border-t border-[#2a2a2a] pt-6">
                    {/* Siempre recuadro de detalle en grande + grilla, también con una sola innovación (pedido de
                        Fedev, 14-nov-2026). Antes, hasta 4 iban en una lista. Sin `.slice`: se muestran todas. */}
                    <InnovacionesGrilla items={product.innovations} arriba={stickyTop} />
                  </div>
                ) : null}

                {/* Las miniaturas van al PIE DE LA COLUMNA DERECHA, debajo del
                    nombre, el precio y las innovaciones. Estuvieron apoyadas sobre
                    el borde inferior de la foto, y ahí le comían el remate justo a
                    la imagen que están para cambiar. Acá cierran la ficha de datos
                    y dejan la foto entera. */}
                {/* La tira lleva TODAS las imágenes, la portada incluida. Antes
                    era `galleryImages.slice(1)`: 6 fotos y 5 miniaturas, y una
                    vez que cambiabas de foto no había forma de volver a la
                    portada salvo abriendo el lightbox.
                    Acá vive también el ancla #gallery: el tab "Imágenes"
                    apuntaba a la MISMA coordenada que "Acerca de" (el id estaba
                    en la <figure>, anidada dentro de #about), así que los dos
                    tabs llevaban al mismo lugar y "Acerca de" no se podía
                    marcar nunca. */}
                {galleryImages.length > 1 ? (
                  <div id="gallery" className="kt-detail-preview-rail kt-reveal-item">
                    <div ref={previewStripRef} className="kt-detail-preview-strip">
                      {galleryImages.map((img, index) => (
                        <button
                          key={`${img}-${index}`}
                          type="button"
                          className={`kt-detail-preview-btn ${activeImageIndex === index ? 'is-active' : ''}`}
                          onClick={() => elegirImagen(index)}
                          aria-label={`Ver imagen ${index + 1} de ${product.name}`}
                          aria-current={activeImageIndex === index ? 'true' : undefined}
                        >
                          <img src={img} alt={`${product.name} vista ${index + 1}`} loading="lazy" />
                        </button>
                      ))}
                    </div>
                    {/* Un punto = UNA IMAGEN, no una página de scroll. Antes eran
                        5 puntos para ~2,4 páginas reales: tocar el último
                        encendía el 2º y no cambiaba la foto grande, porque el
                        mismo control mezclaba índice de imagen con posición de
                        scroll. Ahora el punto hace lo único que se espera:
                        cambiar la foto (y traer su miniatura a la vista). */}
                    {/* Clave NUEVA a propósito: `a11y.gallery` dice "Paginación de
                        la galería" y esto ya no pagina, elige imagen. */}
                    <div className="mt-2.5 flex flex-wrap justify-center gap-2 md:hidden" role="group" aria-label={t('a11y.galleryImages', 'Imágenes del producto')}>
                      {galleryImages.map((_, index) => (
                        <button
                          key={`gallery-dot-${index}`}
                          type="button"
                          className={`h-2.5 w-2.5 rounded-full transition ${index === activeImageIndex ? 'bg-primary' : 'bg-white/35'}`}
                          onClick={() => elegirImagen(index)}
                          aria-label={`Ver imagen ${index + 1}`}
                          aria-current={index === activeImageIndex ? 'true' : undefined}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

            </section>

            {product.videos.length > 0 ? (
            <>
            <div className="kt-graphene-separator" aria-hidden="true" />

            <section className="kt-detail-video-shell kt-detail-anim" id="video">
              <button
                type="button"
                className="kt-detail-video-head"
                aria-expanded={isVideoOpen}
                onClick={() => setIsVideoOpen((prev) => !prev)}
              >
                <h3 className="kt-detail-video-title text-[clamp(2.1rem,3.3vw,3.1rem)] leading-[1.05]">
                  {t('productDetail.sections.video', 'Product Video')}
                  <span className="kt-title-dot">.</span>
                </h3>
                <span className={`kt-detail-video-chevron ${isVideoOpen ? 'is-open' : ''}`} aria-hidden="true">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
                    <path fill="#1e1e1e" d="M8 9.586l6.293-6.293a1 1 0 011.414 1.414l-7 7a1 1 0 01-1.414 0l-7-7a1 1 0 111.414-1.414L8 9.586z" />
                  </svg>
                </span>
              </button>

              {isVideoOpen && (() => {
                const videos = product.videos ?? []
                if (videos.length === 0) return null
                const safeIndex = Math.min(currentVideoIndex, videos.length - 1)
                const currentVideo = videos[safeIndex]
                const hasMultiple = videos.length > 1
                const goPrev = (event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  setCurrentVideoIndex((prev) => (prev - 1 + videos.length) % videos.length)
                }
                const goNext = (event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  setCurrentVideoIndex((prev) => (prev + 1) % videos.length)
                }
                return (
                  <div className="kt-detail-video-content mt-8">
                    <div className="kt-detail-video-list">
                      <div className="relative">
                        <a
                          key={currentVideo.title}
                          className="kt-detail-video-feature"
                          href={safeHref(currentVideo.url)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <img src={currentVideo.thumbnail} alt={currentVideo.title} loading="lazy" />
                          <div className="kt-detail-video-play">
                            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
                              <path fill="#fff" d="M5.54 2.16l14 9a1 1 0 010 1.683l-14 9A1 1 0 014 21.002v-18a1 1 0 011.54-.842z" />
                            </svg>
                          </div>
                        </a>
                        {hasMultiple && (
                          <>
                            <button
                              type="button"
                              onClick={goPrev}
                              aria-label={t('a11y.prevVideo', 'Video anterior')}
                              className="absolute left-2 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-sm transition hover:border-primary hover:bg-primary hover:text-black sm:left-4 sm:h-12 sm:w-12"
                            >
                              <svg viewBox="0 0 24 24" className="h-5 w-5 stroke-current fill-none [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]">
                                <path d="M15 6l-6 6 6 6" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={goNext}
                              aria-label={t('a11y.nextVideo', 'Video siguiente')}
                              className="absolute right-2 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-sm transition hover:border-primary hover:bg-primary hover:text-black sm:right-4 sm:h-12 sm:w-12"
                            >
                              <svg viewBox="0 0 24 24" className="h-5 w-5 stroke-current fill-none [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]">
                                <path d="M9 6l6 6-6 6" />
                              </svg>
                            </button>
                            <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/55 px-3 py-1 text-[12px] font-bold uppercase tracking-[0.08em] text-white backdrop-blur-sm">
                              {safeIndex + 1} / {videos.length}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })()}
            </section>
            </>
            ) : null}

            {product.downloads.length > 0 ? (
            <>
            <div className="kt-graphene-separator" aria-hidden="true" />

            <section className="kt-detail-downloads-shell kt-detail-anim" id="downloads">
              <button
                type="button"
                className="kt-detail-downloads-head"
                aria-expanded={isDownloadsOpen}
                onClick={() => setIsDownloadsOpen((prev) => !prev)}
              >
                <h3 className="kt-detail-downloads-title text-[clamp(2.1rem,3.3vw,3.1rem)] leading-[1.05]">
                  {t('productDetail.sections.downloads', 'Downloads')}
                  <span className="kt-title-dot">.</span>
                </h3>
                <span className={`kt-detail-downloads-chevron ${isDownloadsOpen ? 'is-open' : ''}`} aria-hidden="true">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
                    <path fill="#1e1e1e" d="M8 9.586l6.293-6.293a1 1 0 011.414 1.414l-7 7a1 1 0 01-1.414 0l-7-7a1 1 0 111.414-1.414L8 9.586z" />
                  </svg>
                </span>
              </button>

              {isDownloadsOpen && (
                <div className="kt-detail-downloads-content mt-8">
                  <p className="kt-detail-downloads-copy">
                    {t('productDetail.downloads.description', 'Find and download all technical and marketing documents related to this product.')}
                  </p>

                  {descargaPendiente ? (
                    <div className="mt-6 flex flex-col items-start gap-3 rounded-[10px] border border-[rgba(244,223,51,0.45)] bg-[rgba(244,223,51,0.07)] p-4 md:flex-row md:items-center md:justify-between md:gap-4">
                      <p className="m-0 text-[0.92rem] leading-[1.45] text-[#e9ebef]">
                        {t('productDetail.downloads.pending', 'Listo, ya podés descargar')}{' '}
                        <strong className="font-bold text-white">{descargaPendiente.label}</strong>.
                      </p>
                      <div className="flex shrink-0 items-center gap-2">
                        <a
                          {...propsDeDescarga(descargaPendiente)}
                          onClick={() => { olvidarIntento(); setDescargaPendiente(null) }}
                          className="inline-flex items-center gap-2 rounded-[8px] bg-primary px-4 py-2.5 text-[0.75rem] font-extrabold uppercase tracking-[0.1em] text-[#0b0b0b] transition hover:-translate-y-0.5"
                        >
                          <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">download</span>
                          {t('productDetail.downloads.downloadCta', 'Descargar')}
                        </a>
                        <button
                          type="button"
                          onClick={() => { olvidarIntento(); setDescargaPendiente(null) }}
                          aria-label={t('loginDialog.close', 'Cerrar')}
                          className="grid h-9 w-9 place-items-center rounded-full text-[#aeb2ba] transition hover:bg-white/10 hover:text-white"
                        >
                          <span className="material-symbols-outlined text-[18px] leading-none">close</span>
                        </button>
                      </div>
                    </div>
                  ) : null}

                  <div className="kt-detail-downloads-cards mt-8">
                    <button
                      type="button"
                      className={`grid justify-items-center gap-2 border px-4 py-6 transition ${
                        activeDownloadPanel === 'software'
                          ? 'border-primary bg-[rgba(244,223,51,0.08)]'
                          : 'border-[#2f2f2f] bg-transparent hover:border-[rgba(244,223,51,0.55)]'
                      } kt-reveal-item`}
                      onClick={() => setActiveDownloadPanel('software')}
                    >
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-primary text-black" aria-hidden="true">
                        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] stroke-current fill-none [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8]">
                          <path d="M20 12a8 8 0 11-2.3-5.6M20 4v5h-5" />
                        </svg>
                      </span>
                      <strong className="title-font text-[1.25rem] leading-[1.05] text-center">{t('productDetail.downloads.softwareUpdates', 'Software Updates')}</strong>
                    </button>
                    <button
                      type="button"
                      className={`grid justify-items-center gap-2 border px-4 py-6 transition ${
                        activeDownloadPanel === 'manuals'
                          ? 'border-primary bg-[rgba(244,223,51,0.08)]'
                          : 'border-[#2f2f2f] bg-transparent hover:border-[rgba(244,223,51,0.55)]'
                      } kt-reveal-item`}
                      onClick={() => setActiveDownloadPanel('manuals')}
                    >
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-primary text-black" aria-hidden="true">
                        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] stroke-current fill-none [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8]">
                          <path d="M6 4h9l3 3v13H6zM9 11h6M9 15h6M9 7h3" />
                        </svg>
                      </span>
                      <strong className="title-font text-[1.25rem] leading-[1.05] text-center">{t('productDetail.downloads.manuals', 'Manuals')}</strong>
                    </button>
                  </div>

                  <div className="kt-detail-downloads-panel">
                    <ListaDescargas
                      items={activeDownloadPanel === 'software' ? softwareDownloads : manualDownloads}
                      downloadCta={t('productDetail.downloads.downloadCta', 'Descargar')}
                      onGated={pedirDescarga}
                      vacio={activeDownloadPanel === 'software'
                        ? t('productDetail.downloads.emptyLibraries', 'Este equipo todavía no tiene librerías ni firmware publicados. Pedilos por soporte y te los mandamos.')
                        : t('productDetail.downloads.emptyManuals', 'Este equipo todavía no tiene manuales publicados. Pedilos por soporte y te los mandamos.')}
                    />
                  </div>

                </div>
              )}
            </section>
            </>
            ) : null}

            {/* Material de referencia: sección PROPIA, no un apéndice del acordeón de
                Descargas. Son links que SALEN del sitio y muchas veces son páginas,
                no archivos: mezclarlos con los documentos descargables hacía que se
                leyeran como un "Descargar" más. Ver ReferenceMaterial.jsx. */}
            {product.materialExterno.length > 0 ? (
              <>
              <div className="kt-graphene-separator" aria-hidden="true" />
              <ReferenceMaterial items={product.materialExterno} />
              </>
            ) : null}

            {product.accessories.length > 0 ? (
            <>
            <div className="kt-graphene-separator" aria-hidden="true" />

            <section className="kt-detail-accessories-shell kt-detail-anim" id="accessories">
              <button
                type="button"
                className="kt-detail-accessories-head"
                aria-expanded={isAccessoriesOpen}
                onClick={() => setIsAccessoriesOpen((prev) => !prev)}
              >
                <h3 className="kt-detail-accessories-title text-[clamp(2.1rem,3.3vw,3.1rem)] leading-[1.05]">
                  {t('productDetail.sections.accessories', 'Accessories')}
                  <span className="kt-title-dot">.</span>
                </h3>
                <span className={`kt-detail-accessories-chevron ${isAccessoriesOpen ? 'is-open' : ''}`} aria-hidden="true">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
                    <path fill="#1e1e1e" d="M8 9.586l6.293-6.293a1 1 0 011.414 1.414l-7 7a1 1 0 01-1.414 0l-7-7a1 1 0 111.414-1.414L8 9.586z" />
                  </svg>
                </span>
              </button>

              {isAccessoriesOpen && (
                <div ref={relatedMarqueeCallbackRef} className="kt-marquee kt-marquee-cards mt-8" style={{ '--kt-marquee-duration': '38s' }}>
                  <div className="kt-marquee-track">
                    {marqueeAccessories.map((item, index) => (
                      <div
                        key={`acc-${item.name}-${index}`}
                        className="kt-marquee-item kt-marquee-item-product"
                      >
                        <ProductCard
                          item={{
                            name: item.name,
                            category: item.category || t('productDetail.tabs.accessories', 'Accesorios'),
                            // Con la galería vacía, `index % 0` es NaN y
                            // `gallery[NaN]` es undefined: la tarjeta quedaba sin
                            // imagen y sin explicación. El accesorio trae la suya
                            // cuando la tiene; si no, cae en la foto del producto.
                            image: item.image
                              || (product.gallery.length > 0 ? product.gallery[index % product.gallery.length] : product.heroImage),
                          }}
                          detailHref={`/producto/${product.slug || slug}`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
            </>
            ) : null}

            {product.technicalSpecs.length > 0 ? (
            <>
            <div className="kt-graphene-separator" aria-hidden="true" />

            <section className="kt-detail-tech-shell kt-detail-anim" id="technical-specs">
              <h3 className="kt-detail-tech-title text-[clamp(2.1rem,3.3vw,3.1rem)] leading-[1.05]">
                {t('productDetail.sections.technicalSpecs', 'Technical Specification')}
                <span className="kt-title-dot">.</span>
              </h3>
              <div className="kt-detail-tech-columns mt-8">
                {technicalSpecColumns.map((column, columnIndex) => (
                  <div key={`tech-col-${columnIndex}`} className="kt-tech-list">
                    {column.map(([label, value]) => (
                      <article key={label} className="kt-tech-row">
                        <span>{label}</span>
                        <strong>{value}</strong>
                      </article>
                    ))}
                  </div>
                ))}
              </div>
            </section>
            </>
            ) : null}

            {product.related && product.related.length > 0 ? (
              <>
              <div className="kt-graphene-separator" aria-hidden="true" />
              {/* Mismo caparazón que Descargas / Especificación técnica: el gutter
                  lateral lo pone .kt-container, una sola vez. Antes esta sección
                  agregaba SU PROPIO `px-6 lg:px-40` encima del contenedor, así que
                  el carrusel arrancaba 10rem más adentro que todo el resto de la
                  ficha y se leía como un bloque ajeno. */}
              <section className="kt-detail-tech-shell kt-detail-shell-short kt-detail-anim" id="related">
                <h3 className="kt-detail-tech-title text-[clamp(2.1rem,3.3vw,3.1rem)] leading-[1.05]">
                  {t('productDetail.related', 'También te puede interesar')}
                  <span className="kt-title-dot">.</span>
                </h3>
                {/* Carrusel, no grilla fija de 4: mismo tratamiento que Destacados
                    (pausa + agrandado al hover, velocidad constante en px/s). */}
                <div
                  ref={relatedFillRef}
                  className="kt-marquee kt-marquee-cards mt-8"
                  style={{ '--kt-marquee-duration': marqueeDuration(product.related.length, 11, 54) }}
                >
                  <div className="kt-marquee-track">
                    {buildMarqueeLoop(product.related, relatedRepeats).map((item, index) => (
                      <div
                        key={`related-${item.slug || item.id || item.name}-${index}`}
                        className="kt-marquee-item kt-marquee-item-product"
                        aria-hidden={index >= product.related.length ? 'true' : undefined}
                      >
                        <ProductCard item={item} focusable={index < product.related.length} />
                      </div>
                    ))}
                  </div>
                </div>
              </section>
              </>
            ) : null}

            {/* «Liveshow» (antes «En obra»): debajo de «También te puede interesar» (pedido de Fedev, 14-nov-2026;
                antes iba pegada a «Video del producto»). Sin media no se dibuja nada. */}
            {productMedia.length > 0 ? (
              <>
              <div className="kt-graphene-separator" aria-hidden="true" />
              <ProductMedia items={productMedia} productName={product.name} consultaHref={consultaHref} />
              </>
            ) : null}

            {/* Orden del cierre pedido por el cliente: relacionados → Liveshow → notas →
                comentarios. Va de lo más comercial (otros equipos) a lo más
                editorial (cómo se usa) y termina en la voz de otros clientes. */}
            {productBlogs.length > 0 ? (
              <>
              <div className="kt-graphene-separator" aria-hidden="true" />
              <ProductBlogs posts={productBlogs} />
              </>
            ) : null}

            {/* Comentarios: sólo clientes registrados comentan, y lo publicado es lo
                aprobado desde el admin de tiendita. La cuenta los puede apagar
                entera desde el admin (web_config.show_reviews). */}
            {showReviews ? (
              <>
              <div className="kt-graphene-separator" aria-hidden="true" />
              <ProductReviews productId={product.id} />
              </>
            ) : null}
          </div>
        </div>
      </main>

      <ImageLightbox
        images={galleryImages}
        initialIndex={galleryLightboxIndex < 0 ? 0 : galleryLightboxIndex}
        isOpen={galleryLightboxIndex >= 0}
        onClose={() => setGalleryLightboxIndex(-1)}
        label={product.name}
      />

      <LoginRequiredDialog
        isOpen={Boolean(downloadIntent)}
        onClose={() => setDownloadIntent(null)}
        fileName={downloadIntent?.label}
      />
    </section>
  )
}

export default ProductDetailPage
