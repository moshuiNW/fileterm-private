import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clampNotesHeight,
  readChoice,
  rememberChoice,
  resizeNotes,
  toggleNotesMode
} from '../../src/renderer/features/tools95/notes-layout.ts'
import {
  exportMemos,
  memoId,
  mergeMemos,
  readCatalogue,
  stepHint
} from '../../src/renderer/features/tools95/notes-model.ts'

const catalogue = {
  projects: [
    {
      key: 'project',
      name: '归档',
      fields: [{ key: 'report', label: '报告编号', help: '填台账上的编号', required: true, defaultValue: 'private' }],
      steps: [
        {
          id: 'summary',
          title: '总结',
          notes: '填写日期',
          commandTemplate: '{old}',
          sourceScript: { relativePath: 'private.py' }
        },
        { id: 'review', title: '复核' }
      ]
    }
  ],
  customCommands: { 'project::summary': 'private {report} {report} {unknown} {REMOTE_RUN_DIR}' },
  paramValues: { project: { report: 'private' } }
}

test('95 metadata: labels, unlisted keys, manual steps and flags survive without values', () => {
  const projects = readCatalogue(catalogue)
  const [step, other] = projects[0].steps
  assert.equal(other.title, '复核')
  assert.equal(step.custom, true)
  assert.equal(step.script, true)
  assert.deepEqual(
    step.fields.map((f) => f.status),
    ['必填', '未声明', '系统提供']
  )
  assert.match(stepHint(step), /填台账上的编号/)
  assert.doesNotMatch(JSON.stringify(projects), /private|old|commandTemplate|paramValues/)
})

test('notes import is idempotent and never replaces existing notes', () => {
  const projects = readCatalogue(catalogue)
  const id = memoId('project', 'review')
  const notes = { [id]: { text: 'DOC 12', reviewed: true } }
  const out = exportMemos(projects, notes)
  assert.doesNotMatch(JSON.stringify(out), /private|command|填写日期/)
  assert.deepEqual(mergeMemos(out, projects, {}).memos, notes)
  assert.equal(mergeMemos(out, projects, notes).skipped, 1)
  assert.equal(mergeMemos(out, [], {}).added, 0)
})

test('legacy definitions keep manual notes, invalid catalogues are rejected', () => {
  const data = [{ name: '资料', internal_key: 'p', steps: [{ kind: 'checkpoint', implementation_notes: '只读' }] }]
  assert.equal(readCatalogue(data)[0].steps[0].description, '只读')
  assert.throws(() => readCatalogue([...data, ...data]))
  assert.throws(() => readCatalogue({ projects: [{ name: 'x', steps: [null] }] }))
  assert.throws(() => readCatalogue([]))
})

test('95 panel reserves terminal space, clamps a drag and preserves usable short windows', () => {
  assert.equal(clampNotesHeight(202, 660), 202)
  assert.equal(clampNotesHeight(900, 660), 462)
  assert.equal(clampNotesHeight(-50, 660), 150)
  assert.equal(clampNotesHeight(400, 280), 160)
  assert.equal(clampNotesHeight(300, 140), 36)
})

test('compact toggle keeps the last expanded height and selection separate from memo data', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const store = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => store.get(key), setItem: (key, value) => store.set(key, value) }
  })
  try {
    rememberChoice('reports', 'summary')
    resizeNotes(288)
    toggleNotesMode()
    assert.deepEqual(JSON.parse(store.get('fileterm.notes95.layout.v1')), { compact: true, height: 288 })
    toggleNotesMode()
    assert.deepEqual(JSON.parse(store.get('fileterm.notes95.layout.v1')), { compact: false, height: 288 })
    assert.deepEqual(readChoice(), { key: 'reports', id: 'summary' })
    assert.equal(store.size, 2)
    store.set('fileterm.notes95.choice.v1', 'invalid json')
    assert.deepEqual(readChoice(), { key: '', id: '' })
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  }
})
