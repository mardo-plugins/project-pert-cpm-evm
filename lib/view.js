// Both SVG and HTML treat every document-supplied string as plain text.
export function esc(value) {
  let result = ""
  for (const char of String(value)) {
    const n = char.codePointAt(0)
    if ((n < 32 && ![9, 10, 13].includes(n)) || (n >= 0xd800 && n <= 0xdfff) || n === 65534 || n === 65535)
      result += "�"
    else result += ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"}[char] ?? char)
  }
  return result
}

export function fmt(n, places = 3) {
  if (n == null) return "—"
  if (n === Infinity) return "∞"
  if (n === -Infinity) return "−∞"
  if (!Number.isFinite(n)) throw new Error("Numerical result out of range")
  if (Math.abs(n) >= 1e7 || (n && Math.abs(n) < 10 ** (-places)))
    return n.toExponential(places)
  return String(Number(n.toFixed(places)))
}

export function label(s, limit) {
  const chars = Array.from(String(s))
  return esc(chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : s)
}

export function table(head, rows) {
  return '<div class="ledger"><table><thead><tr>' + head.map(x => "<th>" + esc(x) + "</th>").join("") +
    "</tr></thead><tbody>" + rows.map(row => "<tr>" + row.map(x => "<td>" +
      esc(typeof x === "number" ? fmt(x, 5) : x ?? "—") + "</td>").join("") +
      "</tr>").join("") + "</tbody></table></div>"
}

export function section(title, body) {
  return "<h3>" + esc(title) + "</h3>" + body
}

export function panel(title, subtitle, body) {
  return '<style>.studio{font:13px -apple-system,sans-serif;color:var(--mardo-text);padding:16px;' +
    'max-width:950px;overflow-wrap:anywhere;line-height:1.55}.studio h2{letter-spacing:-.6px;' +
    'font-size:24px;margin:0}.studio h3{margin:18px 0 6px;font-size:14px}.studio p{margin:6px 0 12px;' +
    'color:var(--mardo-muted)}.studio svg{display:block;width:100%;height:auto;border-radius:10px}' +
    '.studio .ledger{overflow:auto}.studio table{width:100%;white-space:nowrap;border-collapse:collapse;' +
    'font:12px ui-monospace,monospace;font-variant-numeric:tabular-nums}.studio td,.studio th{' +
    'padding:7px 9px;border-bottom:1px solid var(--mardo-border);text-align:right}' +
    '.studio th{background:var(--mardo-panel);color:var(--mardo-muted)}.studio td:first-child,' +
    '.studio th:first-child{text-align:left;font-weight:600}</style><article class="studio"><h2>' +
    esc(title) + "</h2><p>" + esc(subtitle) + "</p>" + body + "</article>"
}
