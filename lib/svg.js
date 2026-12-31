import {esc, fmt, label} from "./view.js"

const ink = "#172d45", muted = "#526e83", red = "#bd3447"
const blue = "#2267b9", green = "#00796c", purple = "#6940b8"

// Some standalone SVG readers start new strokes at zero opacity.
function stroke(color) { return `stroke="${color}" stroke-opacity="1"` }

function sheet(w, h, title, detail, content) {
  return `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<title>${esc(title)}</title><desc>${esc(detail)}</desc>
<rect width="${w}" height="${h}" fill="#f5f8fc"/>
<g font-family="Helvetica, Arial, sans-serif" fill="${ink}" font-size="13">
<rect width="6" height="68" fill="${green}"/>
<text x="26" y="34" font-size="21" font-weight="bold">${esc(title)}</text>
<text x="26" y="55" fill="${muted}">${esc(detail)}</text>
${content}</g></svg>`
}

function numberCell(x, y, key, value, color) {
  const text = fmt(value, 2)
  return `<text x="${x}" y="${y}" fill="${muted}" font-size="10">${key}</text>
<text x="${x}" y="${y + 16}" fill="${color}" font-size="${text.length > 7 ? 10 : 14}" font-weight="bold">${text}</text>`
}

export function networkSVG(plan) {
  const columns = []
  for (const row of plan.activities) (columns[row.rank] ??= []).push(row)
  const width = Math.max(640, 304 * columns.length - 40)
  const rows = Math.max(...columns.map(c => c.length))
  // Give links that skip columns separate horizontal runs. A later link
  // can reuse a run after the earlier one has ended.
  const rank = new Map(plan.activities.map(a => [a.id, a.rank]))
  const bridges = new Map(), ends = []
  for (const edge of plan.links.slice().sort((a, b) => rank.get(a.from) - rank.get(b.from))) {
    const from = rank.get(edge.from), to = rank.get(edge.to)
    if (to <= from + 1) continue
    const free = ends.findIndex(end => end <= from)
    const lane = free < 0 ? ends.length : free
    ends[lane] = to
    bridges.set(edge, 80 + lane * 21)
  }
  const margin = Math.max(0, ends.length - 1) * 21
  const height = 146 + margin + rows * 158
  const at = new Map()
  let cards = "", wires = "", labels = ""
  columns.forEach((column, i) => {
    const x = width / 2 + (i - (columns.length - 1) / 2) * 304 - 110
    column.forEach((row, j) => {
      const y = 108 + margin + (j + (rows - column.length) / 2) * 158
      at.set(row.id, {x, y: y + 61})
      const color = row.tf === 0 ? red : ink
      cards += `<g transform="translate(${x} ${y})">
<title>${esc(row.id + " " + (row.name ?? ""))} · Free float ${fmt(row.ff)}</title>
<rect width="220" height="122" rx="9" fill="white" ${stroke(row.tf === 0 ? red : "#c3d2de")} stroke-width="1.5"/>
<rect width="220" height="32" rx="8" fill="${color}"/><rect y="22" width="220" height="10" fill="${color}"/>
<text x="12" y="21" font-weight="bold" fill="white">${label(row.id + (row.name ? "  ·  " + row.name : ""), 24)}</text>
<path d="M12 77H208M74 39V114M146 39V114" ${stroke("#e0e8ee")}/>
<g text-anchor="middle">${numberCell(37, 49, "ES", row.es, ink)}${numberCell(110, 49, "DUR", row.duration, ink)}${numberCell(183, 49, "EF", row.ef, ink)}
${numberCell(37, 93, "LS", row.ls, ink)}${numberCell(110, 93, "TF", row.tf, color)}${numberCell(183, 93, "LF", row.lf, ink)}</g></g>`
    })
  })
  const captions = new Map()
  for (const edge of plan.links.slice().sort((a, b) => Number(a.critical) - Number(b.critical))) {
    const a = at.get(edge.from), b = at.get(edge.to)
    const color = edge.critical ? red : "#758ca1"
    const x = a.x + 220, stop = b.x - 10
    const track = bridges.get(edge)
    const d = track != null ? `M${x} ${a.y}h24V${track}H${stop - 24}V${b.y}H${stop}` :
      `M${x} ${a.y}C${x + 46} ${a.y} ${stop - 46} ${b.y} ${stop} ${b.y}`
    const caption = edge.type + (edge.lag ? (edge.lag > 0 ? "+" : "") + fmt(edge.lag) : "")
    wires += `<g><title>${esc(edge.from)} → ${esc(edge.to)} · ${esc(caption)}</title>
<path d="${d}" fill="none" ${stroke(color)} stroke-width="${edge.critical ? 2.4 : 1.4}"/>
<path d="M${stop - 1} ${b.y - 4}l9 4-9 4Z" fill="${color}"/></g>`
    if (caption !== "FS") {
      const center = (x + stop) / 2, y = track ?? (a.y + b.y) / 2
      const key = center + "," + y
      if (!captions.has(key)) captions.set(key, {center, y, items: []})
      captions.get(key).items.push({caption, color})
    }
  }
  // Tight parallel links and crossing arrows can share the same midpoint.
  for (const {center, y, items} of captions.values()) {
    items.forEach(({caption, color}, index) => {
      const w = Math.min(70, 8 + caption.length * 7)
      const offset = (index - (items.length - 1) / 2) * 19
      labels += `<g transform="translate(${center} ${y + offset})">
<rect x="${-w / 2}" y="-9" width="${w}" height="18" rx="4" fill="#f5f8fc"/>
<text y="4" text-anchor="middle" font-size="11" fill="${color}">${esc(caption)}</text></g>`
    })
  }
  return sheet(width, height, "Activity network   /   " + fmt(plan.projectDuration) + " days",
    plan.graph.count + (plan.graph.count === "1" ? " critical path" : " critical paths") +
      " in red   ·   Default link FS   ·   Float in days",
    wires + labels + cards)
}

function rounded(n) { return Number(n.toFixed(5)) }

export function curveSVG(evm) {
  const {rows, latest, bac} = evm
  const end = rows.indexOf(latest)
  const hasForecast = latest.eac != null && latest.ev < bac
  const extension = hasForecast && end === rows.length - 1
  const periods = rows.map(r => r.period)
  if (extension) periods.push("EAC")
  const max = Math.max(bac, latest.eac ?? 0, ...rows.map(r => r.ac ?? 0))
  const scale = 10 ** Math.floor(Math.log10(max))
  const ceiling = Math.ceil(max / scale * 2) / 2 * scale
  const top = Number.isFinite(ceiling) ? Math.max(max, ceiling) : max
  const x = i => rounded(90 + 660 * i / Math.max(1, periods.length - 1))
  const y = value => rounded(381 - 266 * (value / top))
  let plot = ""
  for (let i = 0; i <= 5; ++i) {
    const value = top * (i / 5), yy = y(value)
    plot += `<path d="M90 ${yy}H750" ${stroke("#d7e2ec")}/><text x="81" y="${yy + 4}" fill="${muted}" text-anchor="end" font-size="11">${fmt(value, 2)}</text>`
  }
  periods.forEach((period, i) => {
    if (i === periods.length - 1 || (i % Math.ceil(periods.length / 8) === 0 && i < periods.length - Math.ceil(periods.length / 8)))
      plot += `<text x="${x(i)}" y="404" font-size="11" text-anchor="middle">${label(period, 9)}</text>`
  })
  plot += `<path d="M${x(end)} 108V381" ${stroke(muted)} stroke-dasharray="3 5"/>
<text x="${x(end)}" y="100" text-anchor="middle" fill="${muted}" font-size="11">STATUS</text>`
  function series(key, color, index, points, dash) {
    const style = dash ? ' stroke-dasharray="7 5"' : ""
    const offset = 94 + index * 158
    plot += `<g ${stroke(color)} stroke-width="2.8" stroke-linejoin="round" fill="none">
<path d="M${offset} 79h28"${style}/>
<polyline points="${points.map(([i, v]) => x(i) + "," + y(v)).join(" ")}"${style}/>
<circle cx="${x(points[points.length - 1][0])}" cy="${y(points[points.length - 1][1])}" r="4" fill="white"/>
</g><text x="${offset + 36}" y="83" fill="${color}" font-weight="bold">${key}</text>`
  }
  for (const [index, key, color] of [[0, "pv", blue], [1, "ev", green], [2, "ac", red]])
    series(key.toUpperCase(), color, index, rows.slice(0, key === "pv" ? rows.length : end + 1).map((r, i) => [i, r[key]]))
  if (hasForecast) series("Projected EAC", purple, 3, [[end, latest.ac], [periods.length - 1, latest.eac]], true)
  return sheet(800, 432, "Earned value   /   S-curve",
    "BAC " + fmt(bac) + "   ·   EAC " + fmt(latest.eac) + "   ·   CPI " + fmt(latest.cpi) + "   ·   SPI " + fmt(latest.spi), plot)
}
