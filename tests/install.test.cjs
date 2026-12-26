const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {execFileSync} = require('node:child_process')

const root = path.join(__dirname, '..')

function install(t) {
  const name = 'telegram-reader-skill'
  const skill = path.join(root, '.agents', 'skills', name)
  // A root SKILL.md would make Skills CLI copy the entire repository.
  assert.equal(fs.existsSync(path.join(root, 'SKILL.md')), false)
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'reader test '))
  t.after(() => fs.rmSync(project, {recursive: true, force: true}))
  const installed = path.join(project, '.agents', 'skills', name)
  fs.cpSync(skill, installed, {recursive: true})
  return {project, installed}
}

test('the install contains exactly the runtime files and the matching MIT notice', t => {
  const {installed} = install(t)
  const layout = {
    '': ['LICENSE', 'SKILL.md', 'agents/', 'scripts/'],
    agents: ['openai.yaml'],
    scripts: ['history.cjs', 'metrics.cjs', 'read.cjs', 'storage.cjs']
  }
  for (const [dir, names] of Object.entries(layout)) {
    const entries = fs.readdirSync(path.join(installed, dir), {withFileTypes: true})
    const actual = entries.map(entry => {
      assert.ok(entry.isDirectory() || entry.isFile(), entry.name)
      return entry.isDirectory() ? entry.name + '/' : entry.name
    })
    assert.deepEqual(actual.sort(), names)
  }
  const license = fs.readFileSync(path.join(installed, 'LICENSE'))
  assert.deepEqual(license, fs.readFileSync(path.join(root, 'LICENSE')))
  assert.match(license.toString('utf8'), /^MIT License\r?\n/)
  const lines = fs.readFileSync(path.join(installed, 'SKILL.md'), 'utf8').split(/\r?\n/)
  assert.equal(lines[0], '---')
  const end = lines.indexOf('---', 1)
  assert.ok(end > 1)
  assert.deepEqual(lines.slice(1, end).filter(line => line.startsWith('license:')), ['license: MIT'])
})

test('a standalone skill folder can read a reply branch outside the checkout', t => {
  const {project, installed} = install(t)
  const result = JSON.parse(execFileSync(process.execPath, [
    path.join(installed, 'scripts', 'read.cjs'),
    'https://t.me/sample_feed/42?comment=1011', '--threads',
    '--html', path.join(__dirname, 'preview.html'),
    '--widget', path.join(__dirname, 'discussion.html')
  ], {cwd: project, encoding: 'utf8'}))
  const {comments} = result.posts[0]
  assert.equal(comments.found, true)
  assert.equal(comments.loaded, 2)
  assert.deepEqual(comments.threads, [['1011 Opening on Friday?', '1014 On Saturday. 🌿']])
})
