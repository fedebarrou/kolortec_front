import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../../../shared/i18n/LanguageProvider'
import { enviarConsultaPublica } from '../../../shared/services/contentService'
import Seo from '../../../shared/seo/Seo'
import { useMarcasAsociadas } from '../../../shared/hooks/useMarcasAsociadas'
import PartnersStrip from '../../landing/components/PartnersStrip'

/**
 * Sumate a Kolortec — una sola pantalla para las dos formas de sumarse.
 *
 * Antes eran dos paginas casi identicas (/distribuidores y /rentals), las dos
 * huerfanas —ni el header ni el footer linkeaban a ellas— y las dos con un
 * submit que solo hacia setSubmitted(true): la postulacion se perdia.
 *
 * Ahora: se elige el tipo arriba, el formulario es uno solo, y el envio va al
 * endpoint publico de contacto que ya guarda la consulta y avisa al tenant.
 */
// Las etiquetas viajan como CLAVE + fallback y no como texto: TIPOS vive fuera
// del componente, donde no hay acceso a t(). Antes eran literales y quedaban en
// castellano aunque el sitio estuviera en ingles.
const TIPOS = [
  { id: 'web-distribuidor', clave: 'join.tipos.distribuidor', fallback: 'Distribuidor' },
  { id: 'web-rental', clave: 'join.tipos.rental', fallback: 'Rental' },
]

function JoinPage() {
  const { t } = useLanguage()
  const [form, setForm] = useState({ nombre: '', apellido: '', telefono: '', email: '', mensaje: '' })
  const [submitted, setSubmitted] = useState(false)
  const [tipo, setTipo] = useState(TIPOS[0].id)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState(null)
  // Marcas asociadas REALES de la cuenta (las mismas de la portada). Vacío mientras carga / sin marcas / API caída → no se dibuja el bloque.
  const { marcas } = useMarcasAsociadas()

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])

  const esRental = tipo === 'web-rental'
  const eyebrow = t('join.eyebrow', 'Sumate a Kolortec')
  const title = t('join.title', 'Sumate al equipo')
  const subtitle = esRental
    ? t('join.subtitleRental', 'Contanos tu proyecto y lo iluminamos juntos. Nuestro equipo se pone en contacto en las próximas 48 horas hábiles.')
    : t('join.subtitleDistribuidor', 'Completá el formulario y nuestro equipo comercial se va a poner en contacto en las próximas 48 horas hábiles.')

  const labels = {
    nombre: t('distributors.fields.nombre', 'Nombre'),
    apellido: t('distributors.fields.apellido', 'Apellido'),
    telefono: t('distributors.fields.telefono', 'Telefono'),
    email: t('distributors.fields.email', 'Email'),
    mensaje: esRental
      ? t('join.fields.mensajeRental', 'Contanos sobre tu proyecto')
      : t('join.fields.mensajeDistribuidor', 'Contanos sobre tu negocio'),
  }
  const submitCta = t('distributors.submit', 'Enviar postulacion')
  const submittedTitle = t('distributors.submittedTitle', 'Recibimos tu postulacion')
  const submittedBody = t(
    'distributors.submittedBody',
    'Gracias por tu interes en sumarte. Vamos a estar contactandote pronto al email y telefono que dejaste.',
  )
  const backCta = t('distributors.back', 'Volver al inicio')

  const handleChange = (key) => (event) => {
    setForm((prev) => ({ ...prev, [key]: event.target.value }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (enviando) return
    setEnviando(true)
    setError(null)
    try {
      // El back espera un solo `nombre`; el formulario pide nombre y apellido.
      await enviarConsultaPublica({
        nombre: `${form.nombre} ${form.apellido}`.trim(),
        email: form.email.trim() || undefined,
        telefono: form.telefono.trim() || undefined,
        mensaje: form.mensaje.trim() || undefined,
        origen: tipo,
      })
      setSubmitted(true)
    } catch (err) {
      // No se traga el error: si la postulacion no llego, el usuario tiene que
      // saberlo. Antes esta pantalla mostraba "recibimos tu postulacion" sin
      // haber mandado nada.
      setError(err?.message || t('join.error', 'No pudimos enviar tu solicitud. Probá de nuevo en un momento.'))
    } finally {
      setEnviando(false)
    }
  }

  const inputClass =
    'w-full rounded-[10px] border border-[#2a2a2a] bg-[#0f0f10] px-4 py-3 text-[0.95rem] text-[#f2f2f2] placeholder:text-[#7a7e87] outline-none transition focus:border-primary'
  const labelClass = 'mb-1.5 block text-[0.75rem] font-extrabold uppercase tracking-[0.14em] text-[#cfd4dc]'

  return (
    <section className="flex min-h-screen flex-col bg-[#050505] px-6 pt-[clamp(56px,8vw,96px)] lg:px-40">
      <Seo
        title={t('seo.joinTitle', 'Sumate a Kolortec · Distribuidores y Rental')}
        description={t('seo.joinDesc', 'Sumate a Kolortec como distribuidor o presentá tu proyecto de rental. Línea propia con respaldo, márgenes y soporte local.')}
        path="/sumate"
      />
      <div className="kt-reveal mx-auto mb-8 grid w-full max-w-[760px] justify-items-center gap-3 text-center">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="block h-[2px] w-8 bg-primary" />
          <span className="text-[0.75rem] font-black uppercase tracking-[0.22em] text-primary">{eyebrow}</span>
          {/* Rayita espejo: con una sola, el texto queda corrido del eje del título centrado. */}
          <span aria-hidden="true" className="block h-[2px] w-8 bg-primary" />
        </div>
        <h1 className="title-font m-0 inline-flex items-baseline gap-[0.08em] text-[clamp(2.4rem,6vw,4.6rem)] leading-[1.02]">
          {title}
          <span className="text-primary">.</span>
        </h1>
        <p className="m-0 max-w-[68ch] text-[#b7bbc4] leading-[1.55]">{subtitle}</p>
      </div>

      {/* Todo al centro: título, formulario y, debajo, la misma tira de marcas de la portada (PartnersStrip). */}
      <div className="mx-auto w-full max-w-[760px]">
      {submitted ? (
        <article className="kt-reveal mx-auto w-full max-w-[640px] rounded-[12px] border border-[rgba(244,223,51,0.4)] bg-[#0f0f10] p-8">
          <div className="mb-4 flex items-center gap-3">
            <span aria-hidden="true" className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-primary text-black">
              <svg viewBox="0 0 24 24" className="h-5 w-5 stroke-current fill-none [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2.6]">
                <path d="M5 12.5l4 4 10-10" />
              </svg>
            </span>
            <h2 className="title-font m-0 text-[1.55rem] leading-[1.05]">{submittedTitle}</h2>
          </div>
          <p className="m-0 mb-5 text-[#b7bbc4]">{submittedBody}</p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-[8px] border-2 border-white/30 bg-transparent px-5 py-3 text-[0.78rem] font-extrabold uppercase tracking-[0.12em] text-white transition hover:border-white hover:bg-white hover:text-[#090909]"
          >
            {backCta}
          </Link>
        </article>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="kt-reveal grid gap-5 rounded-[12px] border border-[#2a2a2a] bg-[#0a0a0a] p-6 md:p-8"
        >
          {/* Lo primero que se elige: en qué te querés sumar. Cambia el copy del
              formulario y viaja con el envío como `origen`. */}
          <div>
            <span className={labelClass}>{t('join.tipoLabel', '¿Cómo querés sumarte?')}</span>
            <div role="tablist" aria-label={t('join.tipoLabel', '¿Cómo querés sumarte?')} className="grid grid-cols-2 gap-2">
              {TIPOS.map((op) => {
                const activo = op.id === tipo
                return (
                  <button
                    key={op.id}
                    type="button"
                    role="tab"
                    aria-selected={activo}
                    onClick={() => setTipo(op.id)}
                    className={`rounded-[10px] border px-4 py-3 text-[0.78rem] font-extrabold uppercase tracking-[0.12em] transition ${
                      activo
                        ? 'border-primary bg-primary text-[#090909]'
                        : 'border-[#2a2a2a] bg-[#0f0f10] text-[#b7bbc4] hover:border-white/40 hover:text-white'
                    }`}
                  >
                    {t(op.clave, op.fallback)}
                  </button>
                )
              })}
            </div>
          </div>
                    {/* Los `maxLength` espejan lo que valida el back (nombre 160,
              telefono 40, email 191, mensaje 2000). Sin ellos, un distribuidor
              que pegaba una presentación larga perdía la postulación con un
              error ininteligible. 79 y no 80 en nombre y apellido porque los dos
              viajan concatenados con un espacio contra ese tope de 160:
              79 + 1 + 79 = 159, entra siempre. */}
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label htmlFor="sumate-nombre" className={labelClass}>{labels.nombre}</label>
              <input
                id="sumate-nombre"
                type="text"
                required
                maxLength={79}
                value={form.nombre}
                onChange={handleChange('nombre')}
                className={inputClass}
                autoComplete="given-name"
              />
            </div>
            <div>
              <label htmlFor="sumate-apellido" className={labelClass}>{labels.apellido}</label>
              <input
                id="sumate-apellido"
                type="text"
                required
                maxLength={79}
                value={form.apellido}
                onChange={handleChange('apellido')}
                className={inputClass}
                autoComplete="family-name"
              />
            </div>
            <div>
              <label htmlFor="sumate-telefono" className={labelClass}>{labels.telefono}</label>
              <input
                id="sumate-telefono"
                type="tel"
                required
                maxLength={40}
                value={form.telefono}
                onChange={handleChange('telefono')}
                className={inputClass}
                autoComplete="tel"
              />
            </div>
            <div>
              <label htmlFor="sumate-email" className={labelClass}>{labels.email}</label>
              <input
                id="sumate-email"
                type="email"
                required
                maxLength={191}
                value={form.email}
                onChange={handleChange('email')}
                className={inputClass}
                autoComplete="email"
              />
            </div>
          </div>

          <div>
            <label htmlFor="sumate-mensaje" className={labelClass}>{labels.mensaje}</label>
            <textarea
              id="sumate-mensaje"
              rows={5}
              maxLength={2000}
              value={form.mensaje}
              onChange={handleChange('mensaje')}
              className={`${inputClass} resize-none`}
            />
          </div>

          {error ? (
            <p role="alert" className="m-0 rounded-[8px] border border-[rgba(255,120,110,0.45)] bg-[rgba(255,120,110,0.08)] px-4 py-3 text-[0.85rem] text-[#ff8a7d]">
              {error}
            </p>
          ) : null}

          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-end">
            <button
              type="submit"
              disabled={enviando}
              className="inline-flex items-center justify-center gap-2 rounded-[8px] bg-primary px-7 py-3.5 text-sm font-extrabold uppercase tracking-[0.12em] text-[#090909] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
            >
              <span>{enviando ? t('join.enviando', 'Enviando…') : submitCta}</span>
              <svg viewBox="0 0 24 24" className="h-4 w-4 stroke-current fill-none [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2.4]">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </div>
        </form>
      )}

      </div>

      {/* PartnersStrip trae su propio margen lateral y su propio aire de abajo (los de la portada): esta sección no
          los suma de nuevo. Sin marcas la tira no dibuja nada y el aire de abajo lo pone la sección. */}
      {marcas.length > 0 ? (
        <div className="kt-reveal -mx-6 mt-auto pt-16 lg:-mx-40">
          <PartnersStrip logos={marcas} />
        </div>
      ) : (
        <div aria-hidden="true" className="pb-[clamp(56px,8vw,96px)]" />
      )}
    </section>
  )
}

export default JoinPage
