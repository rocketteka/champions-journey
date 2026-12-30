import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { javascript } from '@codemirror/lang-javascript'
import { python } from '@codemirror/lang-python'
import {
  HighlightStyle,
  bracketMatching,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { Annotation, Compartment, EditorState } from '@codemirror/state'
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view'
import { javascriptLanguage } from '@codemirror/lang-javascript'
import { pythonLanguage } from '@codemirror/lang-python'
import { highlightTree, tagHighlighter, tags, type Tag } from '@lezer/highlight'

/**
 * Редактор кода на CodeMirror 6: подсветка синтаксиса, номера строк,
 * парные скобки, автоотступ, поиск, отмена.
 *
 * Тема своя, а не готовая: цвета взяты из палитры приложения, чтобы редактор
 * не выглядел вставленным из другого продукта. Держим её тёмной и
 * контрастной — дети часто работают на дешёвых матрицах.
 */

const BG = '#191c22'
const TEXT = '#e6e9ef'
const MUTED = '#8b93a3'
const LINE = '#2b303a'

const theme = EditorView.theme(
  {
    '&': { backgroundColor: BG, color: TEXT, height: '100%', fontSize: '13px' },
    '.cm-content': {
      caretColor: '#ffb020',
      fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
      padding: '12px 0',
    },
    '.cm-scroller': { fontFamily: 'inherit', lineHeight: '1.7' },
    '.cm-gutters': { backgroundColor: BG, color: '#4a5262', border: 'none' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: MUTED },
    '.cm-activeLine': { backgroundColor: '#1e222a' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#ffb020', borderLeftWidth: '2px' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: '#31405c',
    },
    '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
      backgroundColor: '#31405c',
      outline: `1px solid ${LINE}`,
    },
    '.cm-selectionMatch': { backgroundColor: '#2a3140' },
    '.cm-panels': { backgroundColor: '#1c1f26', color: TEXT },
    '.cm-searchMatch': { backgroundColor: '#4a3a12', outline: '1px solid #ffb020' },
  },
  { dark: true },
)

/**
 * Цвета по смыслу, а не по вкусу: ключевые слова холодные, вызовы и данные
 * тёплые. Литералы и строки заметно ярче фона, потому что именно их ребёнок
 * правит чаще всего.
 *
 * Один список на два применения: подсветка в редакторе и подсветка коротких
 * примеров в справке. Иначе справка и код разъедутся по цветам, и вставленная
 * из справки строка будет выглядеть чужой.
 */
const TOKEN_STYLES: Array<{ tags: Tag[]; color: string; fontStyle?: string }> = [
  { tags: [tags.keyword, tags.moduleKeyword, tags.controlKeyword], color: '#c792ea' },
  { tags: [tags.definitionKeyword, tags.modifier], color: '#82aaff' },
  { tags: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#82aaff' },
  { tags: [tags.propertyName], color: '#7fdbca' },
  { tags: [tags.variableName, tags.attributeName], color: TEXT },
  { tags: [tags.string, tags.special(tags.string)], color: '#c3e88d' },
  { tags: [tags.number, tags.bool, tags.null, tags.atom], color: '#f78c6c' },
  { tags: [tags.comment, tags.lineComment, tags.blockComment], color: '#5b6472', fontStyle: 'italic' },
  { tags: [tags.operator, tags.punctuation, tags.separator, tags.bracket], color: '#89ddff' },
  { tags: [tags.className, tags.typeName], color: '#ffcb6b' },
  { tags: [tags.invalid], color: '#ff5c5c' },
]

const highlight = HighlightStyle.define(
  TOKEN_STYLES.map((s) => ({ tag: s.tags, color: s.color, ...(s.fontStyle ? { fontStyle: s.fontStyle } : {}) })),
)

/** Метка «этот текст подставили мы, а не ребёнок». */
const fromBlocks = Annotation.define<boolean>()

export type CodeLang = 'js' | 'python'

const langOf = (lang: CodeLang) => (lang === 'python' ? python() : javascript())

export class CodeEditor {
  private view: EditorView
  private language = new Compartment()
  private editable = new Compartment()

  constructor(parent: HTMLElement, opts: { lang: CodeLang; onChange: () => void }) {
    this.view = new EditorView({
      parent,
      state: EditorState.create({
        doc: '',
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          history(),
          drawSelection(),
          rectangularSelection(),
          indentOnInput(),
          bracketMatching(),
          highlightSelectionMatches(),
          indentUnit.of('    '),
          keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
          this.language.of(langOf(opts.lang)),
          this.editable.of([]),
          theme,
          syntaxHighlighting(highlight),
          EditorView.lineWrapping,
          // Отличаем правку человеком от нашей же подстановки из блоков.
          EditorView.updateListener.of((update) => {
            if (update.docChanged && update.transactions.some((t) => !t.annotation(fromBlocks))) {
              opts.onChange()
            }
          }),
        ],
      }),
    })
  }

  get value(): string {
    return this.view.state.doc.toString()
  }

  /** Подставить текст, не считая это правкой пользователя. */
  setValue(text: string): void {
    this.view.dispatch({
      changes: { from: 0, to: this.view.state.doc.length, insert: text },
      annotations: fromBlocks.of(true),
    })
  }

  setLanguage(lang: CodeLang): void {
    this.view.dispatch({ effects: this.language.reconfigure(langOf(lang)) })
  }

  setReadOnly(readOnly: boolean): void {
    this.view.dispatch({
      effects: this.editable.reconfigure(readOnly ? [EditorView.editable.of(false), EditorState.readOnly.of(true)] : []),
    })
  }

  /** Вставить вызов из справки на место курсора. */
  insert(text: string): void {
    if (this.view.state.readOnly) return
    const { from, to } = this.view.state.selection.main
    this.view.dispatch({
      changes: { from, to, insert: text },
      selection: { anchor: from + text.length },
    })
    this.view.focus()
  }

  focus(): void {
    this.view.focus()
  }
}

// ---------------------------------------------------------------- справка

/**
 * Подсветка коротких примеров вне редактора: список вызовов в справке.
 * Тот же парсер и те же цвета, что в редакторе, поэтому вставленная из
 * справки строка выглядит ровно так же, как уже написанный код.
 */
const snippetHighlighter = tagHighlighter(
  TOKEN_STYLES.map((s, index) => ({ tag: s.tags, class: `tok${index}` })),
)

let cssInjected = false
function injectSnippetCss(): void {
  if (cssInjected) return
  cssInjected = true
  const style = document.createElement('style')
  style.textContent = TOKEN_STYLES.map(
    (s, index) => `.tok${index}{color:${s.color}${s.fontStyle ? `;font-style:${s.fontStyle}` : ''}}`,
  ).join('')
  document.head.append(style)
}

/** Разобранный и раскрашенный кусочек кода, готовый вставить в DOM. */
export function highlightSnippet(code: string, lang: CodeLang): DocumentFragment {
  injectSnippetCss()
  const parser = lang === 'python' ? pythonLanguage.parser : javascriptLanguage.parser
  const fragment = document.createDocumentFragment()
  let pos = 0
  highlightTree(parser.parse(code), snippetHighlighter, (from, to, classes) => {
    if (from > pos) fragment.append(code.slice(pos, from))
    const span = document.createElement('span')
    span.className = classes
    span.textContent = code.slice(from, to)
    fragment.append(span)
    pos = to
  })
  if (pos < code.length) fragment.append(code.slice(pos))
  return fragment
}
