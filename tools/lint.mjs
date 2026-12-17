import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

const outputs = new Set(['node_modules', 'dist', 'build', 'coverage', 'test-results', 'playwright-report'])

function* sources(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      if (!outputs.has(entry.name) && !/^build\.previous-\d+$/.test(entry.name)) yield* sources(path)
    } else if (entry.isFile() && /\.(?:[cm]?[jt]s|[jt]sx)$/.test(entry.name)) yield path
  }
}

function checkKeys(object, report) {
  const seen = new Map()
  const prototype = Symbol()
  for (const property of object.properties) {
    const { name } = property
    if (!name) continue // Spread properties have no statically known key.
    const key = ts.isComputedPropertyName(name) ? name.expression : name
    if (!ts.isIdentifier(name) && !ts.isStringLiteralLike(key) && !ts.isNumericLiteral(key)) continue
    // One getter and one setter may share a key. A value conflicts with either.
    const slots = ts.isGetAccessor(property) ? 1 : ts.isSetAccessor(property) ? 2 : 3
    // The literal __proto__: value sets the prototype, unlike ['__proto__'].
    const id = ts.isPropertyAssignment(property) && name.text === '__proto__' ? prototype : key.text
    const used = seen.get(id) ?? 0
    if (used & slots) report(name, 'Duplicate object key ' + JSON.stringify(key.text))
    seen.set(id, used | slots)
  }
}

const files = ['apps', 'packages', 'tools', 'tests', 'docs'].flatMap(directory => {
  const paths = [...sources(directory)].sort()
  if (!paths.length) throw new Error('No JS or TS sources in ' + directory)
  return paths
})

// Parse exactly the discovered files. Imports, ambient types and type checking
// belong to the separate workspace typecheck command.
const options = {
  allowJs: true, jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ESNext,
  noLib: true, noResolve: true, noEmit: true, types: [],
}
const program = ts.createProgram(files, options, ts.createCompilerHost(options, true))
let errors = 0
for (const path of files) {
  const file = program.getSourceFile(path)
  if (!file) throw new Error('Cannot read ' + path)
  const report = (position, message) => {
    const { line, character } = file.getLineAndCharacterOfPosition(position)
    console.error(`${path}:${line + 1}:${character + 1} ${message}`)
    errors++
  }
  const diagnostics = program.getSyntacticDiagnostics(file)
  for (const diagnostic of diagnostics) {
    report(diagnostic.start, ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
  }
  if (diagnostics.length) continue
  function visit(node) {
    if (ts.isDebuggerStatement(node)) report(node.getStart(file), 'Remove debugger statement')
    if (ts.isObjectLiteralExpression(node) && !ts.isAssignmentTarget(node)) {
      checkKeys(node, (name, message) => report(name.getStart(file), message))
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
}
console.log(`Linted ${files.length} JS/TS files, ${errors} errors.`)
if (errors) process.exitCode = 1
