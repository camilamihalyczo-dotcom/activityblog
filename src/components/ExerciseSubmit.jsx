import NameField from './NameField.jsx'

// Pie común de los ejercicios autocorregidos: nombre + "Corregir" antes de
// enviar, y el puntaje + "Intentar de nuevo" después. `hint` es el texto
// chico que explica por qué el botón está deshabilitado. `note` es un
// aviso opcional debajo del puntaje (ej: preguntas abiertas para revisar);
// con `total` 0 (todo para revisar) se muestra solo la nota.
// `exam`: modo examen — botón "Enviar respuestas", sin puntaje ni "Intentar de nuevo".
export default function ExerciseSubmit({ s, c, kids, studentName, setStudentName, disabled, hint, onSubmit, submitted, score, total, unit = 'correctas', note, onRetry, exam = false }) {
  if (!submitted) {
    return (
      <div className="mt-8">
        <NameField value={studentName} onChange={setStudentName} kids={kids} c={c} />
        <button
          onClick={onSubmit}
          disabled={disabled}
          className={`w-full py-3 ${s.primary} transition-colors disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          {exam ? 'Enviar respuestas' : 'Corregir'}
        </button>
        {disabled && hint && <p className={`${s.muted} text-xs mt-2`}>{hint}</p>}
      </div>
    )
  }
  if (exam) {
    return (
      <div className={`mt-8 ${s.resultBox} p-6 text-center`} data-testid="exam-sent">
        <p className={s.resultTitle}>¡Respuestas enviadas!</p>
        <p className={`${s.muted} text-sm mt-2`}>Tu profe las va a corregir.</p>
      </div>
    )
  }
  return (
    <div className={`mt-8 ${s.resultBox} p-6 text-center`}>
      {total > 0 && (
        <p className={s.resultTitle}>
          {score} / {total} {unit}
        </p>
      )}
      {note && <p className={total > 0 ? `${s.muted} text-sm mt-2` : s.resultTitle}>{note}</p>}
      <button onClick={onRetry} className={`mt-4 ${s.link}`}>
        Intentar de nuevo
      </button>
    </div>
  )
}
