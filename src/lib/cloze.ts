// Sequential Reveal con calificación por concepto (lógica pura, sin SDK).
//
// Cada concepto es un cloze nativo de RemNote, con su propia tarjeta y su propia
// programación. En una sesión se ven todos los conceptos dentro del párrafo, pero
// solo se preguntan (en orden) los que tocan; el resto queda visible como contexto.

export type RateKey = 'again' | 'hard' | 'good' | 'easy';
export const RATE_ORDER: RateKey[] = ['again', 'hard', 'good', 'easy'];

export interface Run {
  text: string;
  cId?: string;
  b?: boolean;
  it?: boolean;
  u?: boolean;
}

export interface ParsedCloze {
  runs: Run[];
  /** Ids de cloze en orden de primera aparición (izquierda a derecha, arriba hacia abajo). */
  order: string[];
  /** Texto de cada cloze (fragmentos unidos). */
  answers: Record<string, string>;
}

/** Lee el rich text de RemNote. `toPlain` convierte elementos no textuales (referencias, LaTeX…). */
export function parseRichCloze(rich: unknown[], toPlain: (el: unknown) => string = () => ''): ParsedCloze {
  const runs: Run[] = [];
  const order: string[] = [];
  const answers: Record<string, string> = {};
  for (const el of rich || []) {
    let run: Run;
    if (typeof el === 'string') run = { text: el };
    else if (el && typeof el === 'object') {
      const o = el as Record<string, unknown>;
      const text = o.i === 'm' && typeof o.text === 'string' ? o.text : toPlain(el);
      run = { text, cId: typeof o.cId === 'string' && o.cId ? o.cId : undefined, b: !!o.b, it: !!o.l, u: !!o.u };
    } else continue;
    if (!run.text) continue;
    if (run.cId) {
      if (!(run.cId in answers)) {
        order.push(run.cId);
        answers[run.cId] = '';
      }
      answers[run.cId] += run.text;
    }
    runs.push(run);
  }
  for (const k of order) answers[k] = answers[k].trim();
  return { runs, order, answers };
}

/** Convierte "La {{célula}} es…" en rich text de RemNote con clozes nativos. */
export function markedTextToRich(text: string, newId: () => string): unknown[] {
  const out: unknown[] = [];
  const re = /\{\{([\s\S]*?)\}\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const answer = m[1].split('::')[0].trim();
    if (answer) out.push({ i: 'm', text: answer, cId: newId() });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export interface CardInfo {
  /** Momento del próximo repaso (ms). undefined = tarjeta nueva. */
  nextRepetitionTime?: number;
  /** Si tiene repasos previos. */
  reviewed?: boolean;
}

/**
 * Qué conceptos se preguntan: los vencidos, los nuevos y siempre el de la tarjeta actual.
 * Si nada está vencido (p. ej. "Practicar aquí"), se preguntan todos.
 */
export function selectAsked(
  order: string[],
  cards: Record<string, CardInfo | undefined>,
  currentCId: string | undefined,
  now: number
): string[] {
  const asked = order.filter((id) => {
    if (id === currentCId) return true;
    const c = cards[id];
    if (!c) return false; // sin tarjeta (p. ej. cloze recién creado aún sin generar)
    if (!c.reviewed || c.nextRepetitionTime === undefined) return true; // nueva
    return c.nextRepetitionTime <= now;
  });
  return asked.length ? asked : [...order];
}

export interface SessionState {
  asked: string[];
  /** Índice dentro de `asked` del concepto actual. */
  pos: number;
  /** 'ask': oculto; 'rate': revelado, esperando calificación; 'rest': se reveló todo y falta calificar el resto. */
  phase: 'ask' | 'rate' | 'rest';
  ratings: Record<string, RateKey>;
  /** Sin calificación (práctica libre): revelar pasa directo al siguiente. */
  grading: boolean;
}

export function startSession(asked: string[], grading: boolean): SessionState {
  return { asked, pos: 0, phase: 'ask', ratings: {}, grading };
}

export function isFinished(s: SessionState): boolean {
  if (s.asked.length === 0) return true;
  if (!s.grading) return s.pos >= s.asked.length;
  return s.asked.every((id) => s.ratings[id]);
}

export function currentId(s: SessionState): string | undefined {
  return s.pos < s.asked.length ? s.asked[s.pos] : undefined;
}

/** Espacio/Enter: revela el actual. Sin calificación, avanza directamente. */
export function reveal(s: SessionState): SessionState {
  if (isFinished(s) || s.phase !== 'ask') return s;
  if (!s.grading) return { ...s, pos: s.pos + 1 };
  return { ...s, phase: 'rate' };
}

/** Califica el concepto recién revelado y pasa al siguiente. */
export function rate(s: SessionState, k: RateKey): SessionState {
  if (!s.grading) return s;
  if (s.phase === 'rest') {
    const ratings = { ...s.ratings };
    for (const id of s.asked) if (!ratings[id]) ratings[id] = k;
    return { ...s, ratings, pos: s.asked.length, phase: 'ask' };
  }
  if (s.phase !== 'rate') return s;
  const id = s.asked[s.pos];
  return { ...s, ratings: { ...s.ratings, [id]: k }, pos: s.pos + 1, phase: 'ask' };
}

/** Mostrar todo: revela lo que falta; si hay calificación, queda pendiente calificar el resto juntos. */
export function showAll(s: SessionState): SessionState {
  if (isFinished(s)) return s;
  if (!s.grading) return { ...s, pos: s.asked.length };
  return { ...s, phase: 'rest' };
}

export function resetSession(s: SessionState): SessionState {
  return startSession(s.asked, s.grading);
}

export type ClozeView = 'context' | 'rated' | 'pending' | 'current' | 'hidden' | 'revealed';

/** Cómo se ve cada concepto en este momento. */
export function clozeView(s: SessionState, id: string): ClozeView {
  const i = s.asked.indexOf(id);
  if (i < 0) return 'context'; // no toca: visible como contexto
  if (s.grading && s.ratings[id]) return 'rated';
  if (s.phase === 'rest') return 'pending';
  if (i < s.pos) return 'revealed';
  if (i === s.pos) return s.phase === 'rate' ? 'pending' : 'current';
  return 'hidden';
}

/** Puntaje para la tarjeta que está en la cola: la suya si se preguntó; si no, la peor de la sesión. */
export function scoreForCurrent(s: SessionState, currentCId: string | undefined): RateKey {
  if (currentCId && s.ratings[currentCId]) return s.ratings[currentCId];
  let worst: RateKey = 'easy';
  for (const k of Object.values(s.ratings)) if (RATE_ORDER.indexOf(k) < RATE_ORDER.indexOf(worst)) worst = k;
  return worst;
}
