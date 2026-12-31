# Project Controls

Run CPM, PERT, time–cost optimization and earned-value forecasts directly from Markdown in Mardo 1.2.8+. Version 1.0.0 runs offline with no dependencies.

```sh
mardo plugin install mardo.project-pert-cpm-evm
```

For a local checkout, run `mardo plugin install ./project-pert-cpm-evm` from the parent folder. Put the caret in a fence and open the Command Palette. Choose **Project Controls — Inspect Block** for the report or **Project Controls — Copy SVG** for a standalone SVG 1.1 diagram. Only Copy SVG uses the clipboard permission. Neither command edits the document or binds keys.

## Estimate and compress a project

```pert
start 2026-03-01
deadline 12
target 9
A 2 cost=100 crash=1:180 | Design
B (2, 5, 8) after=A cost=300 crash=3:500 | Build
C 4 after=A cost=160 crash=2:200 | Review
D 4 after=B,C cost=240 crash=3:270 | Ship
```

The baseline takes **11 days**. A → B → D has σ = 1 day and an 84.13% chance of finishing by day 12 under the PERT normal approximation. The 9-day plan shortens Ship and Design by one day each, raising total cost from 800 to 910.

![Optimized activity network showing critical activities in red](screenshots/network.png)

Both `cpm` and `pert` accept deterministic days and ordered three-point estimates. Mean duration is (O + 4M + P) / 6 and σ is (P − O) / 6. IDs are case sensitive. Add an optional name after `|`. Start a comment line with `#`.

```cpm
A 5 | Prepare
B 2 after=A:FS+2 | Inspect
C 3 after=A:SS+1 | Procure
D 2 after=A:FF-1 | Review
E 3 after=B:SF+1 | Handoff
```

- List predecessors after `after=` with commas and no spaces. The default is finish-to-start (FS). SS, FF and SF also accept signed day lags. Every activity starts on or after day zero and contributes to the project finish.
- The report shows early and late starts and finishes, total float (TF) and free float (FF). Red arrows identify binding links between critical activities. Tied paths are counted exactly. The report shows up to 128 paths. The library iterator `criticalPaths(plan.graph)` enumerates every maximal critical sequence on demand.
- `start` sets day zero at midnight UTC. Days are continuous calendar days. `deadline` is an elapsed day number. P50/P80/P90/P95 and deadline odds use independent estimates on the highest-variance tied baseline path. A duration contributes variance only when that path crosses between its start and finish. This matters for SS, FF and SF links. With zero variance, finishing exactly at the deadline counts as on time. Path switching and correlation are outside this model.
- `cost` is normal total cost, default zero. `crash=days:cost` sets minimum duration and total cost there. Other tasks have fixed durations. `target` selects a continuous linear minimum-cost plan. Each cut can shorten several tasks and restore earlier cuts. An infeasible target shows the shortest feasible plan. Risk remains a baseline estimate.

## Compare plan, earned value and actuals

```evm
BAC 1000
period PV EV AC
Jan 40 30 36
Feb 120 105 125
Mar 280 250 290
Apr 510 435 500
May 750 660 780
Jun 910 - -
Jul 1000 - -
```

![Earned value curve with status line and projected EAC](screenshots/earned-value.png)

Use cumulative amounts in one currency and unique, ordered period labels without spaces. Future periods use `- -`. Periods are equally spaced. The dashed line connects the last actual cost to the typical EAC. It is a visual projection, with an extra endpoint if no future period is supplied.

The report includes SV, CV, SPI, CPI, ETC, VAC and TCPI against BAC and EAC. Compare forecasts at current CPI, remaining work at plan, and combined CPI × SPI. An em dash marks an unavailable result. TCPI needs a positive remaining budget. At completion (EV = BAC), EAC equals actual cost, ETC is zero and the curve ends without a projection.

## Limits and checks

Each command reads one block up to 65,536 UTF-16 units, 160 tasks with 800 links, or 360 periods. Large optimization runs can reach the editor time budget. The pure library functions are independent of the editor.

Run `node test/verify.mjs` on macOS with Node 22.13+, Apple JSC and xmllint. It runs all three suites from this directory and its parent, compares captured results and SVG bytes, and validates every diagram. `npm test` runs the Node suites alone. No package installation is needed.

[MIT License](LICENSE)
