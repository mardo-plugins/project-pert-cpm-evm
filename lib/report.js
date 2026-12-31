import {parseBlock} from "./parser.js"
import {schedule} from "./schedule.js"
import {earnedValue, forecast} from "./forecast.js"
import {crashSchedule} from "./crash.js"
import {networkSVG, curveSVG} from "./svg.js"
import {panel, section, table, fmt, esc} from "./view.js"

function evmReport(model) {
  const evm = earnedValue(model.bac, model.data)
  const a = evm.latest, svg = curveSVG(evm)
  const body = svg + section("Cost to complete · " + a.period,
    table(["EAC method", "EAC", "ETC", "VAC"], [
      ["Current CPI", a.eac, a.etc, a.vac],
      ["Remaining at plan", a.atypical, evm.bac - a.ev, a.atypical == null ? null : evm.bac - a.atypical],
      ["CPI × SPI", a.composite, a.composite == null ? null : a.composite - a.ac,
        a.composite == null ? null : evm.bac - a.composite]
    ]) + `<p>TCPI to BAC ${fmt(a.tcpi)} · TCPI to current EAC ${fmt(a.tcpiEAC)}. A dash marks an unavailable result. TCPI requires a positive remaining budget.</p>`) +
    section("Cumulative performance", table(["Period", "PV", "EV", "AC", "SV", "CV", "SPI", "CPI", "EAC"],
      evm.rows.map(r => [r.period, r.pv, r.ev, r.ac, r.sv, r.cv, r.spi, r.cpi, r.eac])))
  return {svg, html: panel("Earned value · " + a.period, "Schedule variance " + fmt(a.sv) +
    "   /   Cost variance " + fmt(a.cv) + "   /   Forecast variance " + fmt(a.vac), body)}
}

export function report(lang, source, checkBudget) {
  const model = parseBlock(lang, source)
  if (lang === "evm") return evmReport(model)
  const base = schedule(model.tasks, 128)
  const risk = forecast(base, model.deadline, model.start)
  const crash = model.target == null ? null : crashSchedule(model.tasks, model.target, checkBudget)
  const plan = crash?.plan ?? base
  const svg = networkSVG(plan)
  const paths = plan.paths.map(path => esc(path.join(" → "))).join("<br>")
  let body = '<div class="ledger"><div style="min-width:' +
    Math.max(520, 242 * (plan.activities[plan.activities.length - 1].rank + 1)) + 'px">' + svg + "</div></div>"
  body += section(plan.graph.count + (plan.graph.count === "1" ? " critical path" : " critical paths"), "<p>" + paths +
    (String(plan.paths.length) === plan.graph.count ? "" : "<br>Showing the first 128.") + "</p>")
  if (crash) {
    body += section((crash.reached ? "Target met" : "Target infeasible · shortest feasible plan") +
      " · " + fmt(model.target) + " days", `<p>Baseline ${fmt(base.projectDuration)} days at ${fmt(crash.normalCost)}. Additional cost ${fmt(crash.extraCost)}. Total ${fmt(crash.totalCost)}.</p>` +
      table(["Days", "Cut", "Restored", "Cost/day", "Total cost"],
        crash.steps.map(s => [s.duration, s.cut.join(", "), s.restored.join(", ") || "—", s.slope, s.totalCost])) +
      table(["Task", "Normal", "Limit", "Final", "Cost/day", "Cost"],
        crash.activities.map(a => [a.id, a.normal, a.minimum, a.duration, a.slope, a.cost])))
  }
  if (lang === "pert" || model.deadline != null || model.start || base.activities.some(a => a.sigma)) {
    const probability = risk.probability == null ? "" :
      " · " + fmt(100 * risk.probability, 2) + "% by day " + fmt(risk.deadline)
    body += section("Baseline PERT" + probability,
      "<p>Independent durations · σ " + fmt(risk.sigma) + " days · Highest-variance critical path " +
      esc(risk.riskPath.join(" → ")) + ". The normal approximation excludes path switching.</p>" +
      table(["Confidence", "Days", "Finish (UTC)"], risk.dates.map(d =>
        [d.confidence + "%", d.days, d.date?.slice(0, 16).replace("T", " ")])))
  }
  body += section("Activity timing · days", table(["Task", "ES", "Dur", "EF", "LS", "LF", "TF", "FF", "Name"],
    plan.activities.map(a => [a.id, a.es, a.duration, a.ef, a.ls, a.lf, a.tf, a.ff, a.name])))
  return {svg, html: panel(fmt(plan.projectDuration) + " days · " + (crash ? "Optimized" : "Baseline"),
    plan.activities.length + " activities   /   " + plan.links.length + " dependencies   /   " +
    plan.activities.filter(a => !a.tf).length + " critical activities", body)}
}
