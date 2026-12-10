import type { Editor,JSONContent } from '@tiptap/core'
import { esc } from './ui'

let editor: Editor | undefined
let generation=0
const tools = [
  ['bold','Negrito','B'],['italic','Itálico','I'],['heading','Subtítulo','H'],
  ['bulletList','Lista com marcadores','•'],['orderedList','Lista numerada','1.'],
] as const

export function editorMarkup(content: string, format?: JSONContent | null) {
  return `<div class="field"><span id="record-content-label">Conteúdo ensinado</span>
    <div class="record-editor" data-record-editor data-document="${esc(JSON.stringify(format ?? content))}">
      <div class="editor-tools" role="group" aria-label="Formatação de texto">${tools.map(([command,label,caption])=>
        `<button type="button" class="btn btn-ghost btn-sm" data-command="${command}" aria-label="${label}" title="${label}" aria-pressed="false">${caption}</button>`).join('')}</div>
      <div data-editor-content></div>
    </div></div>`
}

export function unmountRecordEditor() {
  generation++
  editor?.destroy()
  editor=undefined
}

export async function mountRecordEditor(view: HTMLElement) {
  const root = view.querySelector<HTMLElement>('[data-record-editor]')
  const element = root?.querySelector<HTMLElement>('[data-editor-content]')
  if (!root || !element) return
  const current=generation
  const [{Editor}, {default:StarterKit}] = await Promise.all([import('@tiptap/core'),import('@tiptap/starter-kit')])
  if (current!==generation || !root.isConnected) return
  const saved: JSONContent | string = JSON.parse(root.dataset.document!)
  const content = typeof saved==='string' ? {type:'doc',content:saved.split('\n').map(line=>({
    type:'paragraph',content:line ? [{type:'text',text:line}] : [],
  }))} : saved
  editor=new Editor({
    element,content,
    extensions:[StarterKit.configure({heading:{levels:[3]},link:false,code:false,codeBlock:false,
      horizontalRule:false,blockquote:false,strike:false,underline:false})],
    editorProps:{attributes:{role:'textbox','aria-multiline':'true','aria-labelledby':'record-content-label'}},
    onTransaction:({editor:instance})=>{
      root.querySelectorAll<HTMLButtonElement>('[data-command]').forEach(button=>{
        button.setAttribute('aria-pressed',String(instance.isActive(button.dataset.command!)))
      })
    },
  })
  root.addEventListener('click',event=>{
    const command=(event.target as HTMLElement).closest<HTMLButtonElement>('[data-command]')?.dataset.command
    if (!command) return
    const chain=editor?.chain().focus()
    if (!chain) return
    if (command==='bold') chain.toggleBold().run()
    if (command==='italic') chain.toggleItalic().run()
    if (command==='heading') chain.toggleHeading({level:3}).run()
    if (command==='bulletList') chain.toggleBulletList().run()
    if (command==='orderedList') chain.toggleOrderedList().run()
  })
}

export function formattedRecordValue() {
  const content=editor?.getText().trim() ?? ''
  if (!content) throw new Error('Preencha o conteúdo ensinado.')
  if (content.length>5000) throw new Error('O conteúdo ensinado pode ter até 5.000 caracteres.')
  return {content,content_format:editor!.getJSON()}
}

export function renderRecordContent(text: string, format?: JSONContent | null) {
  if (!format || format.type!=='doc') return esc(text)
  const tags: Record<string,string> = {paragraph:'p',heading:'h3',bulletList:'ul',orderedList:'ol',listItem:'li'}
  function render(node: JSONContent, depth: number): string {
    if (!node || depth>12) return ''
    if (node.type==='text') {
      let value=esc(node.text)
      const marks=Array.isArray(node.marks) ? node.marks : []
      if (marks.some(mark=>mark?.type==='bold')) value='<strong>'+value+'</strong>'
      if (marks.some(mark=>mark?.type==='italic')) value='<em>'+value+'</em>'
      return value
    }
    if (node.type==='hardBreak') return '<br>'
    const children=Array.isArray(node.content) ? node.content.map(child=>render(child,depth+1)).join('') : ''
    const tag=Object.hasOwn(tags,node.type ?? '') ? tags[node.type!] : ''
    return tag ? '<'+tag+'>'+children+'</'+tag+'>' : children
  }
  return render(format,0) || esc(text)
}
