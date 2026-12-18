import path from 'node:path'
import { executable, runChild } from './processes.mjs'

/* Which files of a granted folder may hold a pattern, found with ripgrep (rg) when it is installed: the grep and
 * search tools read only those files instead of every file in the folder. It asks no question, like reading a file:
 * rg only reads, and --no-config keeps a configuration file from adding options such as --pre, which runs a program
 * for every file. The tools match the lines themselves, so the answer is a shortlist; null tells them to read every
 * file as before: rg is not installed, or it could not read the pattern (its syntax differs from JavaScript's in places)
 * or reported an error. Ignore files do not apply, as the workspace lists ignored files too; folders named in `skip`
 * (node_modules, dist) stay out, and so does .git, which a workspace never lists. rg reads the bytes on disk, where a
 * CRLF line keeps its CR; the tools read the line without it, so --crlf lets $ match before CRLF as it does for them. */
const TIMEOUT = 20_000
const MAX_PATTERN = 1000
// The tools read files of up to 200 KB of text. A file written during a run is measured in characters, and in UTF-8
// a character can take three bytes on disk, so rg looks at files up to 1 MB and leaves none of those out.
const MAX_FILE = '1M'
// JavaScript without the u flag reads a character past U+FFFF (most emoji) as two, rg as one: a..b matches "a😀b" in
// JavaScript only. rg names every file holding one, whatever the pattern.
const ASTRAL = '[\\x{10000}-\\x{10FFFF}]'
// Escaped punctuation is the character itself in both engines, except \< and \>, which are word boundaries in rg.
const PUNCTUATION = /^[ -/:;=?@[-`{-~]$/

/**
 * Whether rg reads `pattern` as the tools' JavaScript expressions do (they have no u flag), so that it names every
 * file holding a match. Where the two differ, the pattern is searched without rg:
 * - an escaped letter or digit other than \t \n \r \f \v, \xHH and \uHHHH: \w \d \s \b and their capitals
 *   are Unicode-aware in rg only (\bfoo does not match "éfoo" there), and \p \A \z \a mean something in rg only;
 * - \< and \>, which are word boundaries in rg;
 * - set syntax in a class ([[:alpha:]], [a&&b], [a--b], [a~~b], a nested [), and [] or [^], which rg reads as the
 *   start of a class holding ].
 */
function readsAlike(pattern) {
  let inClass = false
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]
    if (c === '\\') {
      const next = pattern[i + 1] ?? ''
      if (/^[tnrfv]$/.test(next) || PUNCTUATION.test(next)) i += 1
      else if (next === 'x' && /^[\da-f]{2}$/i.test(pattern.slice(i + 2, i + 4))) i += 3
      else if (next === 'u' && /^[\da-f]{4}$/i.test(pattern.slice(i + 2, i + 6))) i += 5
      else return false
    } else if (inClass) {
      if (c === ']') inClass = false
      else if (c === '[' || ('&-~'.includes(c) && pattern[i + 1] === c)) return false
    } else if (c === '[') {
      const first = pattern[i + 1] === '^' ? i + 2 : i + 1
      if (pattern[first] === ']') return false
      inClass = true
      i = first - 1
    }
  }
  return true
}

function parse(options) {
  const { pattern, under = '', ignoreCase = false, skip = [] } = options ?? {}
  if (typeof pattern !== 'string' || !pattern || pattern.length > MAX_PATTERN || pattern.includes('\0')) {
    throw new Error('Search needs a pattern of at most 1000 characters.')
  }
  const parts = typeof under === 'string' ? under.split('/') : null
  if (!parts || under.includes('\\') || under.includes('\0') || path.posix.isAbsolute(under) ||
      (under && parts.some(part => !part || part === '.' || part === '..'))) {
    throw new Error('Search a folder inside the project.')
  }
  if (!Array.isArray(skip) || skip.length > 100 ||
      !skip.every(name => typeof name === 'string' && /^[\w.@+-]{1,100}$/.test(name) && name !== '.' && name !== '..')) {
    throw new Error('Skip folders by name only.')
  }
  return { pattern, under, ignoreCase: ignoreCase === true, skip }
}

/** Paths relative to the project root, with forward slashes, of the files that may match; null to search without rg. */
export async function grepFiles(files, token, options, signal) {
  const { pattern, under, ignoreCase, skip } = parse(options)
  const root = await files.rootFor(token)
  if (!readsAlike(pattern)) return null
  const rg = await executable('rg')
  if (!rg) return null
  // A trailing slash matches folders only, as the folder scan skips them: a file named "build" is still searched.
  const folders = [...new Set(['.git', ...skip])]
  const result = await runChild(rg, [
    '--no-config', '--files-with-matches', '--null', '--no-messages', '--no-ignore', '--hidden', '--crlf',
    '--max-filesize', MAX_FILE, ignoreCase ? '--ignore-case' : '--case-sensitive',
    ...folders.flatMap(name => ['--glob', `!${name}/`]),
    '--regexp', pattern, '--regexp', ASTRAL, '--', under || '.',
  ], root, '', signal, TIMEOUT, false, { LC_ALL: 'C' })
  // Exit 1: no file matched. Any other failure, an unreadable pattern included, leaves the search to the tools.
  if (result.code === 1) return []
  if (result.code !== 0) return null
  // --null ends each name with NUL; without it, --crlf would end them with CRLF.
  return [...new Set(result.stdout.split('\0').filter(Boolean)
    .map(name => name.split(path.sep).join('/').replace(/^\.\//, '')))]
}
