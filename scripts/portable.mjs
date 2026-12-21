import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const dist = join(root, 'dist')
const read = (name) => readFileSync(join(dist, name), 'utf8').replace(/\r\n?/g, '\n')
const write = (name, text) => writeFileSync(join(dist, name), text)
// Remove only our own tag when repackaging an existing build.
const html = read('index.html').replace(
  /\n    <meta http-equiv="Content-Security-Policy" content="[^"]*" data-atlas-csp \/>/,
  '',
)

// Fail the build if the Vite output changes instead of shipping a broken offline file.
function asset(pattern) {
  const matches = [...html.matchAll(pattern)]
  assert.equal(matches.length, 1, 'Expected one Vite asset matching ' + pattern)
  const [tag, path] = matches[0]
  return { tag, text: read(path) }
}

const js = asset(/<script\b[^>]*\bsrc="\.\/(assets\/[\w.-]+\.js)"[^>]*>\s*<\/script>/gi)
const css = asset(/<link\b[^>]*\bhref="\.\/(assets\/[\w.-]+\.css)"[^>]*>/gi)
const icon = asset(/<link\b[^>]*\bhref="\.\/(mark\.svg)"[^>]*>/gi)
assert.doesNotMatch(js.text, /<\/script\b/i)
assert.doesNotMatch(css.text, /<\/style\b|@import\s|url\((?!\s*['"]?(?:data:|#))/i)
assert.doesNotMatch(
  html.replace(js.tag, '').replace(css.tag, '').replace(icon.tag, ''),
  /<(?:script|link)\b/i,
)

// The worker is built with ?worker&inline. Vite uses a blob URL with a data URL fallback.
function protect(page, scripts) {
  const policy = [
    "default-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "connect-src 'none'",
    "script-src 'wasm-unsafe-eval' " + scripts,
    "worker-src 'self' blob: data:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
  ].join('; ')
  const charset = /<meta\s+charset="utf-8"\s*\/?>/i
  assert.match(page, charset)
  return page.replace(
    charset,
    (tag) =>
      tag +
      '\n    <meta http-equiv="Content-Security-Policy" content="' +
      policy +
      '" data-atlas-csp />',
  )
}

// Include every production dependency, even if Rollup removed some of its exports.
const { packages } = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
const notices = [readFileSync(join(root, 'LICENSE'), 'utf8').trim()]
for (const [path, pkg] of Object.entries(packages)) {
  if (!path || pkg.dev) continue
  const name = path.split('node_modules/').at(-1)
  const license = readFileSync(join(root, path, 'LICENSE'), 'utf8')
  notices.push(name + ' ' + pkg.version + '\n\n' + license.trim())
}
const licenses = notices.join('\n\n' + '-'.repeat(72) + '\n\n') + '\n'
const escaped = licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const favicon = Buffer.from(icon.text).toString('base64')
const hash = createHash('sha256').update(js.text).digest('base64')

// Replacement callbacks preserve literal dollar sequences inside bundled code.
const portable = html
  .replace(icon.tag, () => '<link rel="icon" href="data:image/svg+xml;base64,' + favicon + '" />')
  .replace(css.tag, () => '<style>' + css.text + '</style>')
  .replace(
    '</body>',
    () => '<template id="licenses"><pre>' + escaped + '</pre></template>\n</body>',
  )
  .replace(js.tag, () => '<script type="module">' + js.text + '</script>')

write('THIRD_PARTY_NOTICES.txt', licenses)
write('Atlas.html', protect(portable, "'sha256-" + hash + "'"))
write('index.html', protect(html, "'self'"))
