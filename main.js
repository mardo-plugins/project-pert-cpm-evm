import {report} from "./lib/report.js"
import {panel} from "./lib/view.js"

const languages = ["cpm", "pert", "evm"]
const prefix = "project."

function currentBlock(doc) {
  const caret = doc.selection()[0]
  const blocks = doc.codeBlocks().filter(b => languages.includes(b.lang?.toLowerCase()))
  const block = blocks.find(b => b.at[0] <= caret && caret < b.at[1]) ??
    blocks.find(b => b.at[1] === caret) ??
    (blocks.length === 1 ? blocks[0] : null)
  if (!block) throw new Error("Place the caret inside a " + languages.join(", ") + " fence.")
  if (block.at[1] - block.at[0] > 65536) throw new Error("Limit the block to 65,536 UTF-16 characters.")
  const lines = doc.readText({range: block.at}).split(/\r?\n/)
  // Accept body ranges and full fence ranges, including a trailing newline.
  const opener = /^(\x60{3,}|~{3,})/.exec(lines[0].trim())
  if (opener) {
    lines.shift()
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop()
    const last = lines[lines.length - 1]?.trim() ?? ""
    if (last.length >= opener[1].length && last === opener[1][0].repeat(last.length)) lines.pop()
  }
  return {lang: block.lang.toLowerCase(), source: lines.join("\n")}
}

export function onLoad({mardo, doc}) {
  let scene = [], generation = 0, owner = null
  function clear() {
    generation++
    scene = []
    owner = null
  }
  function available(window) {
    return window != null && mardo.editorInfo({editor: doc.id})?.window === window &&
      !mardo.editorInfo({editor: doc.id})?.capped
  }
  function editorChanged() {
    if (owner && (!available(owner.window) || doc.version !== owner.version)) clear()
  }
  function show(window, html) {
    scene = [{id: prefix + "result-" + generation, kind: "html", at: {window, place: "modal"}, html}]
  }
  return {
    on: {
      async command({command, editor, window}) {
        if (editor !== doc.id || (command !== prefix + "report" && command !== prefix + "copy")) return
        if (!available(window)) return editorChanged()
        clear()
        const request = {window, version: doc.version}
        owner = request
        const current = () => owner === request && available(window) && doc.version === request.version
        try {
          const {lang, source} = currentBlock(doc)
          const started = Date.now()
          const output = report(lang, source, () => {
            if (Date.now() - started > 28) throw new Error("Split the network into smaller blocks for optimization.")
          })
          if (!current()) return
          if (command === prefix + "report") show(window, output.html)
          else {
            const ok = await mardo.clipboard({mode: "write", text: output.svg})
            if (current())
              show(window, panel("Project Controls", ok ? "SVG copied to the clipboard." : "Clipboard write declined.", ""))
          }
        } catch (error) {
          if (current()) show(window, panel("Project Controls", error?.message ?? String(error), ""))
        }
      },
      dismiss({id}) { if (scene.length && id === scene[0].id) clear() },
      editorChanged,
      pause({edits}) { if (edits?.length) clear() }
    },
    onRender() { return scene },
    onUnload: clear
  }
}
