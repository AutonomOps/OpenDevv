# Changelog

Changes that affect how OpenDevv behaves for its users. Development history is in the Git log.

## Unreleased

### The code graph is on by default

OpenDevv now indexes the open repository into its code graph as soon as you open it. Before this release, indexing waited until you turned on **Graph for repo** in Settings or chose **Index this repository** in Ask Code.

- **First index on screen.** On AI Coding, the first index of a repository is drawn as it happens: the folders, then files and symbols as they are read, with counters, the time left and **Cancel**. When the graph is ready, **Close** returns to AI Coding, **Ask** opens the Ask Code chat beside the graph and **Explore** opens the graph itself. Repositories with fewer than 100 files skip this view. So do indexes that finish within half a second, and indexes read mostly from the cache.
- **Large repositories.** Over 4,000 files, OpenDevv picks files breadth-first across the top-level folders and reports how many it skipped.
- **Header icon.** The graph icon on AI Coding is always shown and reports the graph's state. When the graph is off, the icon turns indexing back on.
- **Turning it off.** Switch off **Graph for repo** under Settings → OpenDevv-Graph. Indexing still runs locally. Model requests can include the code the graph selects, as before.

`pnpm bench:buildup` indexes a 10,000-file repository and checks that the build-up keeps to its frame budget. See [Verify a change](docs/verification.md#graph-build-up-frame-times).

### Health Vietnam in the MCP catalog

The MCP page has a new **Health** category with its first server, **Health Vietnam**: medical guides, clinical calculators and a directory of healthcare facilities in Vietnam. It needs no sign-in and all of its tools are read-only. Its tools therefore run without an approval card, and what agents ask is sent to healthvietnam.com ([#4](https://github.com/AutonomOps/OpenDevv/issues/4)).

### Working methods

OpenDevv now picks a way of working for requests that need one and gives its stages to every agent, each with what must be true before the next one starts:

- **Systematic debugging** for bugs, crashes and wrong results: reproduce, trace the cause, confirm it, fix it, verify.
- **Design, plan, test first** for new features.
- **Phased build** for whole apps, migrations and rewrites: phases that each end with something that works.

The choice is made on your computer from the request you typed, without a model call. Small edits, questions, refactors and requests in languages other than English get no method. The **Method picked** step shows the stages and the words that matched. Under Settings → Harness steps you can pin one method or switch **Pick a working method** off. The first two follow the ideas of [Superpowers](https://github.com/obra/superpowers), the third those of [GSD Core](https://github.com/open-gsd/gsd-core). The text is OpenDevv's own.

### Fixes

- **Python calls inside f-strings.** The code graph now records a call made inside an f-string or t-string replacement field, such as `retrieve()` in `f"Result: {retrieve()}"`, so the function shows up among the callers. A plain string with the same text still adds no call ([#3](https://github.com/AutonomOps/OpenDevv/issues/3)).
- **Python functions with dedented strings.** The code graph no longer ends a function or class early when a triple-quoted string, such as an SQL query, or a bracket inside it closes at the start of a line. Calls after that line now belong to the function instead of the file, and the methods after it stay in their class.
- **Kotlin calls inside string templates.** The code graph now records a call made inside a `${…}` template, such as `load()` in `"Total: ${load()}"`, in single-line and triple-quoted strings. The text of a triple-quoted string is no longer read as code.
- **Kotlin companion objects.** The code graph now lists the functions of a `companion object` as members of the class around it, so a call such as `Order.create()` leads to the function. A Kotlin `enum class` now appears under its own name instead of `class`.
- **Kotlin functions written with `=`.** The code graph no longer ends a function such as `fun total() = …` at its first line when the expression continues below it. Calls on the lines after that now belong to the function.
- **Kotlin functions missing from the graph.** The code graph now lists extension functions on generic or nullable types, such as `fun List<Order>.total()`, `actual` and `external` functions, and functions with a name in backticks, which is how many Kotlin tests are named. A function without a body no longer takes the block of the class after it.
- **Calls to a method of the same class.** In Java, Kotlin, C# and Scala, the code graph now links a call such as `check()` to the method `check` of the same class or of a class it extends. Before this, such a call had no link, or led to a function of the same name elsewhere.
