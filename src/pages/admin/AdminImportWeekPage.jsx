import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Download, FileJson, Upload, XCircle } from 'lucide-react'
import { fetchTracks } from '../../lib/tracks.js'
import { fetchGroups } from '../../lib/groups.js'
import {
  KIDS_CLASS_TEMPLATE,
  WEEK_TEMPLATE,
  buildMultiPlan,
  buildWeekPlan,
  importMany,
  importWeek,
  inspectExisting,
  inspectMany,
  isMultiClass,
  parseWeek,
} from '../../lib/weekImport.js'
import { clearCache } from '../../lib/cache.js'

// Importar una semana completa de un curso desde un JSON (ver
// src/lib/weekImport.js para el formato). Flujo: pegar o subir el archivo →
// vista previa con errores → si la semana ya tiene contenido, elegir si se
// pisa o se suma → importar.

const box = 'texture-card rounded-2xl p-5 sm:p-6'
const mono = 'font-mono text-[11px] uppercase tracking-widest text-ink/60'

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function itemSummary(a) {
  const n = a.items.length
  switch (a.key) {
    case 'flashcards':
      return `${n} tarjeta${n === 1 ? '' : 's'}`
    case 'quiz':
      return a.items.map((q) => plural(q.questions.length, 'pregunta')).join(' + ')
    case 'sentenceBuilder':
    case 'fillBlanks':
      return `${plural(a.items[0].sentences.length, 'oración', 'oraciones')}${a.key === 'fillBlanks' && a.items[0].wordBank ? ' · con banco de palabras' : ''}`
    case 'listening':
      return a.items
        .map((l) => `${plural(l.questions.length, 'pregunta')} · ${l.audioUrl ? 'audio' : l.youtubeId || l.videoUrl ? 'video' : 'guion con voz'}`)
        .join(' / ')
    case 'readingWriting':
      return a.items.map((it) => (it.type === 'reading' ? `Reading (${plural(it.questions.length, 'pregunta')})` : 'Writing')).join(' + ')
    case 'pronunciation':
      return plural(a.items[0].pairs.length, 'pareja')
    case 'voiceLab':
      return `${n} oracion${n === 1 ? '' : 'es'}`
    default:
      return `${n}`
  }
}

export default function AdminImportWeekPage() {
  const [tracks, setTracks] = useState([])
  const [groups, setGroups] = useState([])
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('')
  const [parseError, setParseError] = useState('')
  const [result, setResult] = useState(null) // { errors, warnings, plan }
  const [existing, setExisting] = useState(null)
  const [mode, setMode] = useState('replace')
  const [importing, setImporting] = useState(false)
  const [done, setDone] = useState(null)
  const [importError, setImportError] = useState('')
  const fileRef = useRef(null)

  useEffect(() => {
    clearCache()
    fetchTracks().then(setTracks).catch(() => {})
    fetchGroups().then(setGroups).catch(() => {})
  }, [])

  const analyze = async (raw) => {
    setDone(null)
    setImportError('')
    setExisting(null)
    setResult(null)
    const parsed = parseWeek(raw)
    if (parsed.error) {
      setParseError(parsed.error)
      return
    }
    setParseError('')
    // Varias clases en un archivo ("classes": [...]).
    if (isMultiClass(parsed.data)) {
      const r = { ...buildMultiPlan(parsed.data, { tracks, groups }), multi: true }
      setResult(r)
      if (!r.errors.length) {
        try {
          const ex = await inspectMany(r.plans)
          setExisting(ex)
          setMode(ex.hasContent ? '' : 'replace')
        } catch {
          setExisting({ temario: null, perClass: [], hasContent: false, failed: true })
        }
      }
      return
    }
    const r = buildWeekPlan(parsed.data, { tracks, groups })
    setResult(r)
    if (!r.errors.length) {
      try {
        const ex = await inspectExisting(r.plan)
        setExisting(ex)
        setMode(ex.hasContent ? '' : 'replace')
      } catch {
        setExisting({ temario: null, filled: {}, hasContent: false, failed: true })
      }
    }
  }

  const onFile = async (file) => {
    if (!file) return
    const raw = await file.text()
    setFileName(file.name)
    setText(raw)
    analyze(raw)
  }

  const doImport = async () => {
    setImporting(true)
    setImportError('')
    try {
      const res = result.multi ? await importMany(result.plans, mode) : await importWeek(result.plan, mode)
      setDone(res)
      // Para que la próxima vista previa vea los temas recién activados.
      fetchGroups().then(setGroups).catch(() => {})
    } catch (err) {
      setImportError(err.message || 'No se pudo importar.')
    } finally {
      setImporting(false)
    }
  }

  const downloadTemplate = (kidsTemplate) => {
    const blob = new Blob([JSON.stringify(kidsTemplate ? KIDS_CLASS_TEMPLATE : WEEK_TEMPLATE, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = kidsTemplate ? 'kids-unidad-ejemplo.json' : 'semana-ejemplo.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const plan = result?.plan
  const kids = plan?.scope === 'infancias'
  // Semana de Adultos que va dentro de un temario/bloque que ya existe.
  const inBlock = Boolean(plan?.fixedTemario)
  const canImport = result && !result.errors.length && existing && !existing.missingTemario && mode && !importing && !done

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <div>
        <Link to="/notas-profe" className="text-brand hover:underline text-sm">← Panel</Link>
        <h1 className="font-display text-3xl font-semibold text-ink mt-2">Importar semana o unidad (JSON)</h1>
        <p className="text-ink/70 mt-1">
          <strong>Adultos:</strong> un archivo por semana (con <code>course</code>, <code>level</code> y <code>week</code>) se carga en el
          temario de esa semana. <strong>English Kids Club:</strong> un archivo por unidad (con <code>group</code> y <code>unit</code>) se
          suma a las actividades del grupo. En los dos casos cada ejercicio lleva su código de clase para lxs alumnxs.
          {' '}Para subir <strong>varias clases en un solo archivo</strong>, usá <code>"classes": [...]</code> (con <code>temario</code> o{' '}
          <code>group</code>).
        </p>
      </div>

      <section className={box}>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 bg-ink text-cream font-semibold px-4 py-2 rounded-lg hover:bg-brand transition-colors"
          >
            <Upload size={16} /> Subir archivo .json
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => {
            onFile(e.target.files?.[0])
            // Para poder volver a elegir el mismo archivo (ej. después de corregirlo).
            e.target.value = ''
          }} />
          {fileName && <span className="inline-flex items-center gap-1 text-sm text-ink/70"><FileJson size={16} /> {fileName}</span>}
          <span className="inline-flex flex-wrap items-center gap-3 ml-auto text-sm">
            <button type="button" onClick={() => downloadTemplate(false)} className="inline-flex items-center gap-1 text-brand hover:underline">
              <Download size={15} /> Ejemplo Adultos
            </button>
            <button type="button" onClick={() => downloadTemplate(true)} className="inline-flex items-center gap-1 text-brand hover:underline">
              <Download size={15} /> Ejemplo Kids
            </button>
          </span>
        </div>
        <label className="block">
          <span className={`${mono} block mb-1`}>O pegá el JSON acá</span>
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setFileName('')
            }}
            rows={8}
            spellCheck={false}
            placeholder='{ "course": "english-for-developers", "level": "b1-b2", "week": 1, ... }'
            className="w-full px-3 py-2 rounded-lg border-2 border-ink/15 bg-paper font-mono text-xs"
          />
        </label>
        <button
          type="button"
          onClick={() => analyze(text)}
          disabled={!text.trim()}
          className="mt-3 bg-brand text-cream font-semibold px-4 py-2 rounded-lg disabled:opacity-40"
        >
          Revisar
        </button>
        {parseError && <p className="text-stamp text-sm mt-3">{parseError}</p>}
      </section>

      {result?.multi && (
        <MultiPreview
          result={result}
          existing={existing}
          mode={mode}
          setMode={setMode}
          importing={importing}
          done={done}
          importError={importError}
          onImport={doImport}
          onReset={() => {
            setText('')
            setFileName('')
            setResult(null)
            setDone(null)
          }}
        />
      )}

      {result && !result.multi && (
        <section className={box} data-testid="import-preview">
          <p className={mono}>Vista previa</p>
          <h2 className="font-display text-2xl font-semibold text-ink mt-1">
            {kids
              ? `Unidad ${Number.isInteger(plan.classNum) ? plan.classNum : '?'} · ${plan.title}`
              : inBlock
                ? `Clase ${Number.isInteger(plan.classNum) ? plan.classNum : '?'} · ${plan.title}`
                : plan.temarioName}
          </h2>
          {plan.description && <p className="text-ink/80 mt-1">{plan.description}</p>}
          {plan.exam && (
            <p className="mt-2 inline-block rounded-full border-2 border-stamp/40 bg-stamp/5 px-3 py-1 text-xs font-semibold text-stamp" data-testid="exam-badge">
              Modo examen · no muestra correcciones ni transcripción; vos corregís en Respuestas de los alumnos
            </p>
          )}
          <p className="text-ink/70 text-sm mt-1">
            {kids ? (
              <>English Kids Club · Grupo {plan.groupName} · se suma a las actividades del grupo</>
            ) : (
              <>
                {plan.trackName} · Nivel {plan.levelName}
                {inBlock ? (
                  <> · se suma al temario “{existing?.temario?.name || plan.temarioSlug}”</>
                ) : (
                  <>
                    {' '}· Clase {Number.isInteger(plan.classNum) ? plan.classNum : '?'}
                    {existing && (existing.temario ? ' · el temario ya existe' : ' · se crea un temario nuevo')}
                  </>
                )}
              </>
            )}
          </p>
          {existing?.missingTemario && (
            <p className="text-stamp text-sm mt-2">
              El temario “{plan.temarioSlug}” no existe en {plan.trackName}. Temarios que hay: {existing.available.join(', ') || '(ninguno)'}.
            </p>
          )}
          {kids && plan.topicsToEnable.length > 0 && !result.errors.length && (
            <p className="text-sm mt-2 text-ink/80">
              Se van a activar en el grupo: <strong>{plan.topicsToEnable.join(', ')}</strong>
            </p>
          )}

          {result.errors.length > 0 && (
            <div className="mt-4 rounded-xl border-2 border-stamp/30 bg-stamp/5 p-4">
              <p className="flex items-center gap-2 font-semibold text-stamp">
                <XCircle size={18} /> {result.errors.length} error{result.errors.length === 1 ? '' : 'es'} — corregilos en el JSON y volvé a revisar
              </p>
              <ul className="mt-2 list-disc pl-5 text-sm text-ink/80 flex flex-col gap-1">
                {result.errors.map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            </div>
          )}
          {result.warnings.length > 0 && (
            <div className="mt-4 rounded-xl border-2 border-gold/40 bg-gold/10 p-4">
              <p className="flex items-center gap-2 font-semibold text-ink">
                <AlertTriangle size={18} /> Avisos (no impiden importar)
              </p>
              <ul className="mt-2 list-disc pl-5 text-sm text-ink/80 flex flex-col gap-1">
                {result.warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            </div>
          )}

          <ul className="mt-5 divide-y-2 divide-dashed divide-ink/10 border-y-2 border-dashed border-ink/10">
            {plan.activities.map((a) => (
              <li key={a.key} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3">
                <span className="font-mono text-xs text-brand w-28 shrink-0">
                  {a.key === 'flashcards' || a.items.length === 1 ? a.items[0].code : `${a.items[0].code.replace(/[a-z]$/, '')}a–${String.fromCharCode(96 + a.items.length)}`}
                </span>
                <span className="font-semibold text-ink">{a.label}</span>
                <span className="text-ink/60 text-sm">{itemSummary(a)}</span>
                {existing?.filled?.[a.contentType] && (
                  <span className="text-[11px] font-mono uppercase text-stamp ml-auto">{kids ? 'esta unidad ya está' : inBlock ? 'esta clase ya está' : 'ya tiene contenido'}</span>
                )}
              </li>
            ))}
            {plan.glossary.length > 0 && (
              <li className="flex flex-wrap items-baseline gap-x-3 py-3">
                <span className="font-mono text-xs text-ink/50 w-28 shrink-0">Glosario</span>
                <span className="font-semibold text-ink">{kids ? 'Glosario del grupo' : 'Glosario del track'}</span>
                <span className="text-ink/60 text-sm">{plan.glossary.length} palabras (no se duplican las que ya están)</span>
              </li>
            )}
          </ul>

          {!result.errors.length && !existing && <p className="text-ink/60 text-sm mt-4">Revisando qué hay cargado…</p>}

          {!result.errors.length && existing?.hasContent && !done && (
            <fieldset className="mt-5 rounded-xl border-2 border-ink/15 p-4">
              <legend className="px-2 font-semibold text-ink">
                {kids
                  ? `La unidad ${plan.classNum} ya está cargada en este grupo. ¿Qué hago?`
                  : inBlock
                    ? `La clase ${plan.classNum} ya está cargada en este temario. ¿Qué hago?`
                    : 'Esta semana ya tiene contenido. ¿Qué hago?'}
              </legend>
              <label className="flex items-start gap-2 text-sm py-1">
                <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} className="mt-1" />
                <span>
                  {kids ? (
                    <>
                      <strong>Reemplazar esa unidad</strong> — se saca lo que estaba cargado como unidad {plan.classNum} y se pone lo del archivo.
                      Las otras unidades no se tocan.
                    </>
                  ) : inBlock ? (
                    <>
                      <strong>Reemplazar esa clase</strong> — se saca lo que estaba cargado como clase {plan.classNum} y se pone lo del archivo.
                      Las otras clases del temario no se tocan.
                    </>
                  ) : (
                    <>
                      <strong>Reemplazar</strong> — las actividades que trae el archivo pisan lo que hay en esa semana (las que no trae, quedan
                      como están).
                    </>
                  )}
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm py-1">
                <input type="radio" name="mode" checked={mode === 'append'} onChange={() => setMode('append')} className="mt-1" />
                <span>
                  <strong>Sumar</strong> — {kids || inBlock ? 'se agrega igual, quedan las dos versiones.' : 'se agregan después de lo que ya hay.'}
                </span>
              </label>
            </fieldset>
          )}
          {existing?.failed && <p className="text-stamp text-sm mt-3">No pude revisar si la semana ya tenía contenido; si importás, se reemplaza.</p>}

          {!done && (
            <button
              type="button"
              onClick={doImport}
              disabled={!canImport}
              className="mt-5 w-full sm:w-auto bg-ink text-cream font-semibold px-6 py-3 rounded-lg hover:bg-brand transition-colors disabled:opacity-40"
            >
              {importing
                ? 'Importando…'
                : result.errors.length
                  ? 'Corregí los errores para importar'
                  : existing?.hasContent && !mode
                    ? 'Elegí reemplazar o sumar'
                    : kids
                      ? 'Importar unidad'
                      : 'Importar semana'}
            </button>
          )}
          {importError && <p className="text-stamp text-sm mt-3">{importError}</p>}

          {done && (
            <div className="mt-5 rounded-xl border-2 border-olive/30 bg-olive/10 p-4" role="status">
              <p className="flex items-center gap-2 font-semibold text-olive">
                <CheckCircle2 size={18} /> {kids ? '¡Unidad importada!' : '¡Semana importada!'}
              </p>
              <ul className="mt-2 text-sm text-ink/80 list-disc pl-5">
                {done.createdTemario && <li>Se creó el temario “{plan.temarioName}”.</li>}
                {done.written.map((w) => (
                  <li key={w.label}>
                    {w.label}: {w.count} {w.count === 1 ? 'ítem' : 'ítems'} {mode === 'append' ? 'sumado' : 'cargado'}{w.count === 1 ? '' : 's'}
                  </li>
                ))}
                {done.enabledTopics?.length > 0 && <li>Se activaron en el grupo: {done.enabledTopics.join(', ')}.</li>}
                {plan.glossary.length > 0 && (
                  <li>
                    Glosario: {plural(done.glossaryAdded, 'palabra nueva', 'palabras nuevas')}{done.glossaryUpdated ? `, ${plural(done.glossaryUpdated, 'actualizada', 'actualizadas')}` : ''}
                  </li>
                )}
              </ul>
              <div className="flex flex-wrap gap-4 mt-3 text-sm">
                <a
                  href={kids ? `/infancias/${plan.groupSlug}` : `/adultos/${plan.level}/${plan.course}/${plan.temarioSlug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand hover:underline font-medium"
                >
                  {kids ? 'Ver el grupo como alumnx →' : 'Ver la semana como alumnx →'}
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setText('')
                    setFileName('')
                    setResult(null)
                    setDone(null)
                  }}
                  className="text-brand hover:underline"
                >
                  {kids ? 'Importar otra unidad' : 'Importar otra semana'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

// Vista previa cuando el archivo trae varias clases ("classes": [...]).
function MultiPreview({ result, existing, mode, setMode, importing, done, importError, onImport, onReset }) {
  const { plans } = result
  const first = plans[0] || {}
  const kids = first.scope === 'infancias'
  const word = kids ? 'Unidad' : 'Clase'
  const words = kids ? 'unidades' : 'clases'
  const canImport = !result.errors.length && existing && !existing.missingTemario && mode && !importing && !done
  const loaded = (existing?.perClass || [])
    .map((ex, i) => (ex.hasContent ? plans[i].classNum : null))
    .filter((n) => n != null)

  return (
    <section className={box} data-testid="import-preview">
      <p className={mono}>Vista previa</p>
      <h2 className="font-display text-2xl font-semibold text-ink mt-1">
        {plural(plans.length, kids ? 'unidad' : 'clase', words)} en un archivo
      </h2>
      <p className="text-ink/70 text-sm mt-1">
        {kids ? (
          <>English Kids Club · Grupo {first.groupName} · se suman a las actividades del grupo</>
        ) : (
          <>
            {first.trackName} · Nivel {first.levelName} · se suman al temario “{existing?.temario?.name || first.temarioSlug}”
          </>
        )}
      </p>
      {existing?.missingTemario && (
        <p className="text-stamp text-sm mt-2">
          El temario “{first.temarioSlug}” no existe en {first.trackName}. Temarios que hay: {existing.available.join(', ') || '(ninguno)'}.
        </p>
      )}

      {result.errors.length > 0 && (
        <div className="mt-4 rounded-xl border-2 border-stamp/30 bg-stamp/5 p-4">
          <p className="flex items-center gap-2 font-semibold text-stamp">
            <XCircle size={18} /> {result.errors.length} error{result.errors.length === 1 ? '' : 'es'} — corregilos en el JSON y volvé a revisar
          </p>
          <ul className="mt-2 list-disc pl-5 text-sm text-ink/80 flex flex-col gap-1">
            {result.errors.map((e, i) => <li key={i}>{e}</li>)}
          </ul>
        </div>
      )}
      {result.warnings.length > 0 && (
        <div className="mt-4 rounded-xl border-2 border-gold/40 bg-gold/10 p-4">
          <p className="flex items-center gap-2 font-semibold text-ink">
            <AlertTriangle size={18} /> Avisos (no impiden importar)
          </p>
          <ul className="mt-2 list-disc pl-5 text-sm text-ink/80 flex flex-col gap-1">
            {result.warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </div>
      )}

      <ul className="mt-5 divide-y-2 divide-dashed divide-ink/10 border-y-2 border-dashed border-ink/10">
        {plans.map((plan, pi) => (
          <li key={pi} className="py-3">
            <p className="font-semibold text-ink">
              {word} {Number.isInteger(plan.classNum) ? plan.classNum : '?'} · {plan.title || '(sin título)'}
              {existing?.perClass?.[pi]?.hasContent && (
                <span className="text-[11px] font-mono uppercase text-stamp ml-3">{kids ? 'esta unidad ya está' : 'esta clase ya está'}</span>
              )}
            </p>
            <ul className="mt-1 flex flex-col gap-1">
              {plan.activities.map((a) => (
                <li key={a.key} className="flex flex-wrap items-baseline gap-x-3 text-sm">
                  <span className="font-mono text-xs text-brand w-28 shrink-0">
                    {a.key === 'flashcards' || a.items.length === 1 ? a.items[0].code : `${a.items[0].code.replace(/[a-z]$/, '')}a–${String.fromCharCode(96 + a.items.length)}`}
                  </span>
                  <span className="text-ink">{a.label}</span>
                  <span className="text-ink/60">{itemSummary(a)}</span>
                </li>
              ))}
              {plan.glossary.length > 0 && <li className="text-sm text-ink/60 pl-[7.75rem]">Glosario: {plan.glossary.length} palabras</li>}
            </ul>
          </li>
        ))}
      </ul>

      {!result.errors.length && !existing && <p className="text-ink/60 text-sm mt-4">Revisando qué hay cargado…</p>}

      {!result.errors.length && existing?.hasContent && !done && (
        <fieldset className="mt-5 rounded-xl border-2 border-ink/15 p-4">
          <legend className="px-2 font-semibold text-ink">
            {loaded.length === 1 ? `La ${word.toLowerCase()} ${loaded[0]} ya está cargada.` : `Las ${words} ${loaded.join(', ')} ya están cargadas.`} ¿Qué hago?
          </legend>
          <label className="flex items-start gap-2 text-sm py-1">
            <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} className="mt-1" />
            <span>
              <strong>Reemplazar</strong> — en cada {word.toLowerCase()}, las actividades que trae el archivo pisan las de ese mismo tipo (ej. las
              flashcards de la {word.toLowerCase()} 19). Lo demás de esa {word.toLowerCase()} y las otras {words} no se tocan.
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm py-1">
            <input type="radio" name="mode" checked={mode === 'append'} onChange={() => setMode('append')} className="mt-1" />
            <span>
              <strong>Sumar</strong> — se agrega igual; si ya había de ese tipo, quedan las dos versiones.
            </span>
          </label>
        </fieldset>
      )}
      {existing?.failed && <p className="text-stamp text-sm mt-3">No pude revisar qué había cargado; si importás, se reemplaza.</p>}

      {!done && (
        <button
          type="button"
          onClick={onImport}
          disabled={!canImport}
          className="mt-5 w-full sm:w-auto bg-ink text-cream font-semibold px-6 py-3 rounded-lg hover:bg-brand transition-colors disabled:opacity-40"
        >
          {importing
            ? 'Importando…'
            : result.errors.length
              ? 'Corregí los errores para importar'
              : existing?.hasContent && !mode
                ? 'Elegí reemplazar o sumar'
                : `Importar ${plural(plans.length, kids ? 'unidad' : 'clase', words)}`}
        </button>
      )}
      {importError && <p className="text-stamp text-sm mt-3">{importError} (las {words} anteriores a la que falló ya quedaron cargadas).</p>}

      {done && (
        <div className="mt-5 rounded-xl border-2 border-olive/30 bg-olive/10 p-4" role="status">
          <p className="flex items-center gap-2 font-semibold text-olive">
            <CheckCircle2 size={18} /> ¡{plural(done.length, kids ? 'unidad importada' : 'clase importada', kids ? 'unidades importadas' : 'clases importadas')}!
          </p>
          <ul className="mt-2 text-sm text-ink/80 list-disc pl-5">
            {done.map((d) => (
              <li key={d.classNum}>
                {word} {d.classNum}: {d.written.map((w) => `${w.label} (${w.count})`).join(' · ')}
                {d.glossaryAdded ? ` · glosario +${d.glossaryAdded}` : ''}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-4 mt-3 text-sm">
            <a
              href={kids ? `/infancias/${first.groupSlug}` : `/adultos/${first.level}/${first.course}/${first.temarioSlug}`}
              target="_blank"
              rel="noreferrer"
              className="text-brand hover:underline font-medium"
            >
              {kids ? 'Ver el grupo como alumnx →' : 'Ver el temario como alumnx →'}
            </a>
            <button type="button" onClick={onReset} className="text-brand hover:underline">
              Importar otro archivo
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
