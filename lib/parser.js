export function number(s) {
  if (typeof s !== "string" || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) ||
      !Number.isFinite(Number(s))) throw new Error("Expected a finite number, got " + String(s).slice(0, 40))
  return Number(s)
}

function predecessor(value) {
  const match = /^([A-Za-z0-9_][A-Za-z0-9_.-]*)(?::(FS|SS|FF|SF)([+-].+)?)?$/i.exec(value)
  if (!match) throw new Error("Use predecessor ID or ID:FS+lag")
  return {id: match[1], type: (match[2] ?? "FS").toUpperCase(), lag: match[3] ? number(match[3]) : 0}
}

function activity(line) {
  const parts = line.split("|")
  if (parts.length > 2) throw new Error("Use one | before an activity name")
  const text = parts[0].trim().replace(/\([^()]*\)/g, group =>
    "(" + group.slice(1, -1).split(",").map(v => v.trim()).join(",") + ")")
  const [id, d, ...fields] = text.split(/[ \t]+/)
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,31}$/.test(id)) throw new Error("Invalid activity ID")
  const duration = d?.startsWith("(") && d.endsWith(")") ?
    d.slice(1, -1).split(",").map(number) : number(d)
  const task = {id, duration, name: parts[1]?.trim() || ""}
  const seen = new Set()
  for (const field of fields) {
    const [key, value, extra] = field.split("=")
    if (!value || extra != null || seen.has(key)) throw new Error("Check field " + field)
    seen.add(key)
    if (key === "after") task.predecessors = value.split(",").map(predecessor)
    else if (key === "cost") task.cost = number(value)
    else if (key === "crash") {
      const pair = value.split(":").map(number)
      if (pair.length !== 2) throw new Error("Use crash=duration:totalCost")
      task.crash = {duration: pair[0], cost: pair[1]}
    } else throw new Error("Unknown field " + key)
  }
  return task
}

export function parseBlock(lang, body) {
  if (!["cpm", "pert", "evm"].includes(lang)) throw new Error("Use cpm, pert or evm")
  const model = {lang, tasks: [], data: []}
  let links = 0
  body.split(/\r?\n/).forEach((source, i) => {
    const line = source.trim()
    if (!line || line.startsWith("#")) return
    try {
      if (line.length > 1024) throw new Error("Line exceeds 1024 characters")
      const values = line.split(/[ \t]+/)
      const key = values[0].toLowerCase()
      const directives = lang === "evm" ? ["bac"] : ["start", "deadline", "target"]
      if (directives.includes(key)) {
        if (values.length !== 2 || model[key] != null) throw new Error("Supply " + key + " once with one value")
        model[key] = key === "start" ? values[1] : number(values[1])
      } else if (lang === "evm") {
        if (line.toLowerCase().split(/[ \t]+/).join(" ") === "period pv ev ac") return
        if (values.length !== 4) throw new Error("Use period PV EV AC")
        const [period, pv, ev, ac] = values
        model.data.push({period, pv: number(pv), ev: ev === "-" ? null : number(ev),
          ac: ac === "-" ? null : number(ac)})
        if (model.data.length > 360) throw new Error("Limit the chart to 360 periods")
      } else {
        const task = activity(line)
        links += task.predecessors?.length ?? 0
        model.tasks.push(task)
        if (model.tasks.length > 160 || links > 800) throw new Error("Limit the network to 160 activities and 800 links")
      }
    } catch (error) {
      throw new Error("Line " + (i + 1) + " · " + error.message)
    }
  })
  return model
}
