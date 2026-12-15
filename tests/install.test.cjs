const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {execFileSync} = require('node:child_process')

test('a standalone skill folder can read a reply branch outside the checkout', t => {
  const root = path.join(__dirname, '..')
  const name = 'telegram-reader-skill'
  const skill = path.join(root, '.agents', 'skills', name)
  // A root SKILL.md would make Skills CLI copy the entire repository.
  assert.equal(fs.existsSync(path.join(root, 'SKILL.md')), false)
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'reader test '))
  t.after(() => fs.rmSync(project, {recursive: true, force: true}))
  const installed = path.join(project, '.agents', 'skills', name)
  fs.cpSync(skill, installed, {recursive: true})
  for (const file of ['SKILL.md', 'agents/openai.yaml', 'scripts/read.cjs']) {
    assert.ok(fs.statSync(path.join(installed, file)).isFile(), file)
  }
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
