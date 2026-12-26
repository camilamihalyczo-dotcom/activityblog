import { useEffect, useState } from 'react'
import { CheckCircle2, FileText, Snail, Video, Volume2, XCircle } from 'lucide-react'
import { getSkin } from '../lib/skin.js'
import { parseYouTubeId } from '../lib/youtube.js'
import { recordSubmission, useStudentName } from '../lib/submissions.js'
import CollapsibleExercise from './CollapsibleExercise.jsx'
import ExerciseSubmit from './ExerciseSubmit.jsx'
import QuestionHint from './QuestionHint.jsx'
import { withCode } from '../lib/exerciseCode.js'
import { ReadAloudButton, allEmojiOptions, readAloudText } from './KidsQuestionTools.jsx'
import { canSpeak, parseScript, speakScript, stopSpeaking } from '../lib/speech.js'

// Cuestionario y Listening comparten la misma mecánica (preguntas de
// opción múltiple, `answer` = índice de la opción correcta). Un solo
// componente para Adultos e Infancias; el estilo sale de src/lib/skin.js.
// `submission` = dónde vive ({ scope: 'adultos', levelSlug, trackSlug,
// temarioSlug } o { scope: 'infancias', groupSlug }).

// Preguntas de respuesta abierta (`type: 'text'`, solo Listening por
// ahora): el alumno escribe y no se autocorrigen — van a "Respuestas de
// los alumnos" para que las revise la profe, como en Reading.
const isOpen = (q) => q.type === 'text'
const hasText = (v) => typeof v === 'string' && v.trim() !== ''

const validQuestions = (questions) =>
  (questions || []).filter((q) =>
    q && (isOpen(q) ? hasText(q.q) : (q.options || []).some((o) => String(o || '').trim()))
  )

// `exam`: modo examen — después de enviar no se marca cuál era la correcta.
function QuestionList({ questions, answers, onAnswer, submitted, s, kids, nested, exam = false }) {
  const reveal = submitted && !exam
  return (
    <div className={`flex flex-col ${nested ? 'gap-6' : 'gap-5'}`}>
      {questions.map((q, qi) => (
        <div key={q.id || qi} className={nested ? `${s.card} p-6` : ''}>
          <p className={`${s.small} mb-2`}>Pregunta {qi + 1}</p>
          {q.image_url && (
            <img loading="lazy" decoding="async" src={q.image_url} alt="" className={`w-full max-h-56 object-cover ${s.img} mb-4`} />
          )}
          {kids ? (
            <div className="flex items-start gap-3 mb-2">
              <ReadAloudButton text={readAloudText(q.q, isOpen(q) ? [] : q.options)} />
              <p className={`${s.text} font-semibold whitespace-pre-line pt-1.5`}>{q.q}</p>
            </div>
          ) : (
            <p className={`${s.text} font-semibold mb-2 whitespace-pre-line`}>{q.q}</p>
          )}
          <QuestionHint hint={q.hint} kids={kids} />
          {isOpen(q) ? (
            <textarea
              rows={3}
              value={answers[q.id] || ''}
              onChange={(e) => onAnswer(q.id, e.target.value)}
              disabled={submitted}
              placeholder="Escribí tu respuesta acá..."
              aria-label={`Respuesta a la pregunta ${qi + 1}`}
              className={`w-full px-3 py-2 border-2 text-sm ${s.input} ${s.inputIdle} transition-colors resize-y disabled:opacity-70`}
            />
          ) : kids && allEmojiOptions(q.options) ? (
          // Opciones con emojis: fichas grandes, fáciles de tocar.
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3" data-testid="emoji-options">
            {(q.options || []).map((opt, oi) => {
              if (!String(opt || '').trim()) return null
              const chosen = answers[q.id] === oi
              const correct = reveal && oi === q.answer
              const wrong = reveal && chosen && oi !== q.answer
              return (
                <button
                  key={oi}
                  disabled={submitted}
                  onClick={() => onAnswer(q.id, oi)}
                  aria-pressed={chosen}
                  aria-label={`Opción ${oi + 1}: ${opt}`}
                  className={`relative aspect-square flex items-center justify-center border-2 ${s.option} text-5xl sm:text-6xl leading-none transition-transform
                    ${correct ? s.ok : wrong ? s.bad : chosen && (!submitted || exam) ? `${s.chosen} scale-105` : s.idle}
                  `}
                >
                  <span aria-hidden="true">{opt}</span>
                  {correct && <CheckCircle2 size={22} className={`${s.okIcon} absolute top-2 right-2`} />}
                  {wrong && <XCircle size={22} className={`${s.badIcon} absolute top-2 right-2`} />}
                </button>
              )
            })}
          </div>
          ) : (
          <div className="flex flex-col gap-2">
            {(q.options || []).map((opt, oi) => {
              if (!String(opt || '').trim()) return null
              const chosen = answers[q.id] === oi
              const correct = reveal && oi === q.answer
              const wrong = reveal && chosen && oi !== q.answer
              return (
                <button
                  key={oi}
                  disabled={submitted}
                  onClick={() => onAnswer(q.id, oi)}
                  aria-pressed={chosen}
                  className={`text-left px-4 py-3 border-2 ${s.option} text-sm transition-colors flex items-center justify-between gap-2
                    ${correct ? s.ok : wrong ? s.bad : chosen && (!submitted || exam) ? s.chosen : s.idle}
                  `}
                >
                  <span>{opt}</span>
                  {correct && <CheckCircle2 size={18} className={`${s.okIcon} shrink-0`} />}
                  {wrong && <XCircle size={18} className={`${s.badIcon} shrink-0`} />}
                </button>
              )
            })}
          </div>
          )}
        </div>
      ))}
    </div>
  )
}

// Estado + corrección + guardado comunes a los dos tipos.
function useMultipleChoice({ questions, submission, contentType, label, exam = false }) {
  const [answers, setAnswers] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const [studentName, setStudentName] = useStudentName()
  const graded = questions.filter((q) => !isOpen(q))
  const openCount = questions.length - graded.length
  const score = graded.filter((q) => answers[q.id] === q.answer).length
  const answered = questions.filter((q) => (isOpen(q) ? hasText(answers[q.id]) : answers[q.id] !== undefined)).length
  const allAnswered = answered === questions.length

  const submit = () => {
    setSubmitted(true)
    recordSubmission({
      ...submission,
      contentType,
      label,
      studentName,
      // Si todas son abiertas no hay puntaje: queda "Para revisar".
      score: graded.length ? score : null,
      total: graded.length || null,
      detail: questions.map((q) =>
        isOpen(q)
          ? { id: q.id, question: q.q, answer: answers[q.id].trim(), model_answer: q.modelAnswer || null, manual_review: true }
          : {
              id: q.id,
              question: q.q,
              given: q.options[answers[q.id]] ?? null,
              correct: q.options[q.answer],
              is_correct: answers[q.id] === q.answer,
            }
      ),
    })
  }
  const retry = () => {
    setSubmitted(false)
    setAnswers({})
  }
  const footerProps = {
    studentName,
    setStudentName,
    disabled: !allAnswered || !studentName.trim(),
    hint: !allAnswered
      ? `Respondé todas las preguntas para poder ${exam ? 'enviar' : 'corregir'} (${answered} de ${questions.length}).`
      : `Escribí tu nombre para poder ${exam ? 'enviar' : 'corregir'}.`,
    exam,
    onSubmit: submit,
    submitted,
    score,
    total: graded.length,
    note: openCount
      ? graded.length
        ? openCount === 1
          ? 'Tu respuesta escrita quedó guardada para que la revise tu profe.'
          : 'Tus respuestas escritas quedaron guardadas para que las revise tu profe.'
        : '¡Respuestas enviadas! Tu profe las va a revisar.'
      : null,
    onRetry: retry,
  }
  return { answers, onAnswer: (qid, value) => setAnswers((a) => ({ ...a, [qid]: value })), submitted, footerProps }
}

// ─── Cuestionario ───────────────────────────────────────────────────

export function QuizExercise({ quiz, c, kids = false, submission }) {
  const s = getSkin(c, kids)
  const questions = validQuestions(quiz.questions)
  const exam = quiz.exam === true
  const mc = useMultipleChoice({ questions, submission, contentType: 'quiz', label: withCode(quiz.code, quiz.title), exam })
  if (questions.length === 0) return null

  return (
    <CollapsibleExercise title={quiz.title || 'Cuestionario'} label="Cuestionario" code={quiz.code} className={`${s.card} p-6 sm:p-8 mb-8 ${s.outer}`}>
      <QuestionList questions={questions} answers={mc.answers} onAnswer={mc.onAnswer} submitted={mc.submitted} s={s} kids={kids} nested exam={exam} />
      <ExerciseSubmit s={s} c={c} kids={kids} {...mc.footerProps} />
    </CollapsibleExercise>
  )
}

// ─── Listening ──────────────────────────────────────────────────────

export function ListeningExercise({ item, c, kids = false, submission }) {
  const s = getSkin(c, kids)
  const [showTranscript, setShowTranscript] = useState(false)
  const questions = validQuestions(item.questions)
  const exam = item.exam === true
  const mc = useMultipleChoice({ questions, submission, contentType: 'listening', label: withCode(item.code, item.title), exam })
  const videoId = parseYouTubeId(item.youtubeId)
  const transcript = String(item.transcript || '').trim()
  const audioUrl = String(item.audioUrl || '').trim()
  const videoUrl = String(item.videoUrl || '').trim()
  // Sin audio ni video: el guion se escucha con la voz del navegador
  // (una voz por personaje), con el mismo botón "Escuchar" del Voice Lab.
  const scriptMode = !videoId && !audioUrl && !videoUrl && Boolean(transcript) && canSpeak()
  const [playing, setPlaying] = useState(null) // null | 'normal' | 'slow'
  const [audioError, setAudioError] = useState('')
  useEffect(() => () => stopSpeaking(), [])

  const playScript = (speed) => {
    if (playing === speed) {
      stopSpeaking()
      setPlaying(null)
      return
    }
    setAudioError('')
    setPlaying(speed)
    speakScript(parseScript(transcript), {
      rate: speed === 'slow' ? 0.65 : 0.9,
      onEnd: () => setPlaying((cur) => (cur === speed ? null : cur)),
      onError: () => {
        setPlaying((cur) => (cur === speed ? null : cur))
        setAudioError('No pudimos reproducir el audio. Revisá el volumen (y en iPhone, que no esté en modo silencio).')
      },
    })
  }
  const playBtn = (active) =>
    `inline-flex items-center gap-2 rounded-full border-2 px-4 py-2 text-sm font-semibold transition-colors ${
      active ? `${kids ? 'border-kidsPurpleDeep bg-kidsPurpleDeep' : 'border-brand bg-brand'} text-white` : `${kids ? 'border-kidsInk/15 font-playful' : 'border-ink/15'} ${s.body}`
    }`

  return (
    <CollapsibleExercise title={item.title || 'Listening'} label="Listening" code={item.code} icon={Video} className={`${s.card} p-6 sm:p-8 mb-8 ${s.outer}`}>
      {item.image_url && (
        <img loading="lazy" decoding="async" src={item.image_url} alt="" className={`w-full max-h-56 object-cover ${s.img} mb-4`} />
      )}

      {videoId && (
        <div className={`aspect-video ${s.img} overflow-hidden ${s.soft} mb-4`}>
          <iframe
            className="w-full h-full"
            src={`https://www.youtube-nocookie.com/embed/${videoId}?rel=0`}
            title={item.title || 'Video'}
            loading="lazy"
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      )}

      {audioUrl && (
        <audio controls preload="none" src={audioUrl} className="w-full mb-4" data-testid="listening-audio">
          Tu navegador no puede reproducir este audio.
        </audio>
      )}

      {!videoId && videoUrl && (
        <video controls preload="metadata" src={videoUrl} className={`w-full ${s.img} mb-4`} data-testid="listening-video" />
      )}

      {scriptMode && (
        <div className="flex flex-wrap items-center gap-2 mb-4" data-testid="listening-script-player">
          <button type="button" onClick={() => playScript('normal')} aria-pressed={playing === 'normal'} className={playBtn(playing === 'normal')}>
            <Volume2 size={18} aria-hidden="true" className={playing === 'normal' ? 'animate-pulse' : ''} />
            {playing === 'normal' ? 'Sonando… (tocá para parar)' : 'Escuchar'}
          </button>
          <button type="button" onClick={() => playScript('slow')} aria-pressed={playing === 'slow'} className={playBtn(playing === 'slow')}>
            <Snail size={18} aria-hidden="true" className={playing === 'slow' ? 'animate-pulse' : ''} />
            {playing === 'slow' ? 'Sonando…' : 'Más lento'}
          </button>
        </div>
      )}
      {audioError && <p className="text-stamp text-sm mb-4">{audioError}</p>}

      {/* En modo examen no se muestra la transcripción. */}
      {transcript && !exam && (
        <>
          <button
            onClick={() => setShowTranscript((v) => !v)}
            aria-expanded={showTranscript}
            className={`flex items-center gap-2 ${s.muted} ${c.hoverText} text-sm font-medium mb-4 transition-colors`}
          >
            <FileText size={16} /> {showTranscript ? 'Ocultar' : 'Ver'} transcripción
          </button>
          {showTranscript && (
            <pre className={`whitespace-pre-wrap font-body text-sm ${s.body} ${s.soft} rounded-lg p-4 mb-6 leading-relaxed`}>{transcript}</pre>
          )}
        </>
      )}

      {questions.length > 0 && (
        <>
          <QuestionList questions={questions} answers={mc.answers} onAnswer={mc.onAnswer} submitted={mc.submitted} s={s} kids={kids} exam={exam} />
          <ExerciseSubmit s={s} c={c} kids={kids} {...mc.footerProps} />
        </>
      )}
    </CollapsibleExercise>
  )
}
