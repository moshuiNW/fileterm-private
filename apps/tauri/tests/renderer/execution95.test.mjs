import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

function load(name, dependencies = {}, extra = {}) {
  const exports = {}
  vm.runInNewContext(
    ts.transpileModule(
      readFileSync(new URL(`../../src/renderer/features/tools95/${name}.ts`, import.meta.url), 'utf8'),
      {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
      }
    ).outputText,
    { exports, require: (name) => dependencies[name] ?? {}, setTimeout, ...extra }
  )
  return exports
}
const notes = load('notes-model')
const model = load('execution-model', { './notes-model': notes })
const service = load('execution-service', { './execution-model': model })
const shortcut = load('execution-shortcut')
const plain = (value) => JSON.parse(JSON.stringify(value))

const dispatchExports = {}
vm.runInNewContext(
  ts.transpileModule(
    readFileSync(new URL('../../src/renderer/features/commands/terminal-command-dispatch.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
  ).outputText,
  { exports: dispatchExports, Promise }
)
const dispatchTerminalCommand = dispatchExports.dispatchTerminalCommand

const terminalCommandInputExports = {}
vm.runInNewContext(
  ts.transpileModule(
    readFileSync(new URL('../../src/renderer/components/terminal-command-input.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
  ).outputText,
  { exports: terminalCommandInputExports }
)
const buildTerminalCommandInput = terminalCommandInputExports.buildTerminalCommandInput

test('95 Ctrl+Enter shortcut runs from the global listener without overriding composed, claimed, or modal keys', () => {
  const event = (patch = {}) => {
    const calls = []
    return {
      key: 'Enter',
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      isComposing: false,
      defaultPrevented: false,
      repeat: false,
      preventDefault: () => calls.push('prevent'),
      stopImmediatePropagation: () => calls.push('stop'),
      calls,
      ...patch
    }
  }
  let runs = 0
  const ctrlEnter = event({ ctrlKey: true })
  assert.equal(
    shortcut.handleExecutionShortcut(ctrlEnter, () => runs++),
    true
  )
  assert.equal(runs, 1)
  assert.deepEqual(plain(ctrlEnter.calls), ['prevent', 'stop'])
  const metaEnter = event({ metaKey: true })
  assert.equal(
    shortcut.handleExecutionShortcut(metaEnter, () => runs++),
    true
  )
  assert.equal(runs, 2)
  for (const ignored of [
    event(),
    event({ key: 'Escape', ctrlKey: true }),
    event({ ctrlKey: true, altKey: true }),
    event({ ctrlKey: true, isComposing: true }),
    event({ ctrlKey: true, defaultPrevented: true })
  ]) {
    assert.equal(
      shortcut.handleExecutionShortcut(ignored, () => runs++),
      false
    )
    assert.deepEqual(plain(ignored.calls), [])
  }
  const repeated = event({ ctrlKey: true, repeat: true })
  assert.equal(
    shortcut.handleExecutionShortcut(repeated, () => runs++),
    true
  )
  assert.deepEqual(plain(repeated.calls), ['prevent', 'stop'])
  const modal = event({ ctrlKey: true })
  assert.equal(
    shortcut.handleExecutionShortcut(modal, () => runs++, true),
    false
  )
  assert.deepEqual(plain(modal.calls), [])
  assert.equal(runs, 2, 'repeated keys and ignored events never run the step')
})

function config() {
  return model.readExecutionConfig({
    scriptsRoot: 'D:\\测试 脚本',
    remoteBaseDir: '/tmp/95tools',
    projects: [
      {
        key: 'project',
        name: '回归项目',
        fields: [
          { key: 'TARGET', label: '目标', required: true, defaultValue: 'default', help: '目标说明' },
          { key: 'OPTIONAL', label: '可选', defaultValue: '--old' }
        ],
        steps: [
          {
            id: 's1',
            title: '脚本',
            notes: '说明',
            commandTemplate: 'python3 {REMOTE_RUN_DIR}/test.py {TARGET} {OPTIONAL}',
            sourceScript: { relativePath: '目录/test.py' }
          },
          { id: 's2', title: '手动步骤' }
        ]
      }
    ],
    customCommands: { 'project::s1': 'python3 -u {REMOTE_RUN_DIR}/test.py {TARGET} {OPTIONAL}' },
    paramValues: { project: { TARGET: 'saved-value', OPTIONAL: '' } }
  })
}
function fixture(options = {}) {
  const calls = []
  const tasks = []
  const directories = new Set(['/'])
  const sessions = { a: { connected: true }, b: { connected: true }, local: { connected: true } }
  let elapsed = 0
  const snapshot = () => ({ transfers: tasks.map((task) => ({ ...task })), sessions })
  const api = {
    getSnapshot: async () => {
      calls.push(['snapshot'])
      return snapshot()
    },
    listRemoteDirectory: async (_, path) => {
      calls.push(['list', path])
      if (!directories.has(path)) throw new Error('missing')
      return []
    },
    createRemoteDirectory: async (_, parent, name) => {
      calls.push(['mkdir', parent, name])
      if (options.mkdirError) throw new Error('permission denied')
      directories.add(`${parent === '/' ? '' : parent}/${name}`)
      return snapshot()
    },
    uploadFile: async (tabId, sourcePath, directory, target) => {
      calls.push(['upload', tabId, sourcePath, directory, target])
      if (options.uploadError) throw new Error('local file missing')
      if (!options.noTask)
        tasks.push({
          id: `new-${tasks.length}`,
          tabId,
          direction: 'upload',
          name: target.targetName,
          sourcePath,
          destinationPath: `${directory}/${target.targetName}`,
          status: options.immediate ?? 'running'
        })
      options.onUpload?.()
      return snapshot()
    }
  }
  const waitOptions = {
    timeoutMs: 5,
    pollMs: 1,
    now: () => elapsed,
    sleep: async () => {
      elapsed++
      if (options.removeTask) tasks.length = 0
      else if (!options.timeout)
        tasks
          .filter((task) => task.status === 'running')
          .forEach((task) => {
            task.status = options.end ?? 'done'
          })
      calls.push(['wait'])
    }
  }
  return { calls, tasks, sessions, api, waitOptions }
}
function input(f, cfg = config()) {
  const project = cfg.projects[0]
  return {
    config: cfg,
    project,
    step: project.steps[0],
    scope: 'current',
    selected: [],
    api: f.api,
    waitOptions: f.waitOptions,
    report: (text) => f.calls.push(['report', text]),
    context: {
      activeTab: { id: 'a', sessionType: 'ssh' },
      connected: true,
      sendTargets: [{ tabId: 'a' }, { tabId: 'b' }],
      onSendTerminalCommand: async (...args) => f.calls.push(['send', ...args])
    }
  }
}

test('95 full configuration preserves overrides, saved parameters, paths, descriptions and manual steps', () => {
  const cfg = config()
  assert.equal(cfg.projects[0].steps.length, 2)
  assert.equal(cfg.projects[0].fields[0].help, '目标说明')
  assert.equal(cfg.projects[0].steps[0].sourceScript.filename, 'test.py')
  const rendered = model.renderExecution(cfg, cfg.projects[0], cfg.projects[0].steps[0])
  assert.equal(rendered.command, 'python3 -u /tmp/95tools/project/test.py saved-value ')
  assert.deepEqual(plain(rendered.missing), [])
  assert.deepEqual(plain(model.readExecutionConfig(plain(cfg))), plain(cfg))
  assert.doesNotMatch(JSON.stringify(notes.exportMemos(notes.readCatalogue(cfg), {})), /saved-value|python3|测试 脚本/)
})

test('legacy definitions normalize snake_case fields without dropping checkpoints', () => {
  const cfg = model.readExecutionConfig([
    {
      name: 'Legacy',
      internal_key: 'p',
      input_schema: { fields: [{ key: 'N', default: 0, required: true, help_text: '次数' }] },
      steps: [
        { command_template: 'echo {N}', source_script: { relative_path: '中文/a.py' }, implementation_notes: '说明' },
        { kind: 'checkpoint', title: '手工' }
      ]
    }
  ])
  const project = cfg.projects[0]
  assert.equal(project.fields[0].defaultValue, '0')
  assert.equal(project.steps[0].sourceScript.filename, 'a.py')
  assert.equal(project.steps[0].notes, '说明')
  assert.equal(project.steps[1].commandTemplate, '')
  assert.equal(model.renderExecution(cfg, project, project.steps[0]).command, 'echo 0')
})

test('empty explicit values do not silently restore defaults; undeclared and required blanks block sending', async () => {
  const cfg = config()
  cfg.paramValues.project.TARGET = ''
  const rendered = model.renderExecution(
    cfg,
    cfg.projects[0],
    cfg.projects[0].steps[0],
    '{TARGET} {UNDECLARED} {OPTIONAL}'
  )
  assert.deepEqual(plain(rendered.missing), ['TARGET', 'UNDECLARED'])
  assert.equal(rendered.command, '{TARGET} {UNDECLARED} ')
  const f = fixture()
  await assert.rejects(service.executeStep(input(f, cfg)), /TARGET/)
  assert.equal(f.calls.length, 0)
})

test('local paths preserve absolute paths and Windows spaces; project directory stays backward compatible', () => {
  assert.equal(model.joinLocalPath('D:\\测试 根目录', '目录/a.py'), 'D:\\测试 根目录\\目录\\a.py')
  assert.equal(model.joinLocalPath('/a', '/b/test.py'), '/b/test.py')
  assert.equal(model.joinLocalPath('D:\\a', 'E:\\b\\test.py'), 'E:\\b\\test.py')
  assert.equal(model.buildRemoteRunDir('/tmp/95tools/', 'abcdefghijklm-9'), '/tmp/95tools/abcdefghijkl')
})

test('command input uses bracketed paste and redraws a single-line shell buffer without executing it', () => {
  assert.equal(
    buildTerminalCommandInput('nmap --target 127.0.0.1 --port 22', true),
    '\u001b[200~nmap --target 127.0.0.1 --port 22\u001b[201~\u0001\u0005'
  )
  assert.equal(buildTerminalCommandInput('echo one\recho two', true), 'echo one\recho two')
  assert.equal(buildTerminalCommandInput('echo ok', false), 'echo ok\u0001\u0005')
  assert.equal(buildTerminalCommandInput('iptables -S', false, { redrawReadline: false }), 'iptables -S')
  assert.equal(
    buildTerminalCommandInput('iptables -S', true, { redrawReadline: false }),
    '\u001b[200~iptables -S\u001b[201~'
  )
})

test('terminal command dispatch writes the complete substituted command once to every frozen target', async () => {
  const writes = []
  const command = 'python3 -u test.py --target 192.0.2.7 --port 8443 --label 中文'
  await dispatchTerminalCommand(async (tabId, data) => writes.push([tabId, data]), ['tab-a', 'tab-b'], command, {
    appendCarriageReturn: true
  })
  assert.deepEqual(plain(writes), [
    ['tab-a', `${command}\r`],
    ['tab-b', `${command}\r`]
  ])
  assert.equal(writes.length, 2)
})

test('terminal command dispatch normalizes line endings and does not append a carriage return when disabled', async () => {
  const writes = []
  await dispatchTerminalCommand(async (_, data) => writes.push(data), ['tab-a'], 'echo 1\r\necho 2\necho 3\r', {
    appendCarriageReturn: false
  })
  assert.deepEqual(plain(writes), ['echo 1\recho 2\recho 3\r'])
})

test('target selection handles current, selected, all SSH and local sessions', () => {
  const f = fixture(),
    { context } = input(f)
  const mixedTargets = [
    { tabId: 'a', sessionType: 'ssh' },
    { tabId: 'b', sessionType: 'ssh' },
    { tabId: 'local', sessionType: 'local' }
  ]
  const mixedContext = { ...context, sendTargets: mixedTargets }
  assert.deepEqual(plain(service.resolveExecutionTargets(mixedContext, 'current', [])), ['a'])
  assert.deepEqual(plain(service.resolveExecutionTargets(mixedContext, 'selected-ssh', ['b', 'local', 'stale', 'b'])), [
    'b',
    'local'
  ])
  assert.deepEqual(plain(service.resolveExecutionTargets(mixedContext, 'all-ssh', [])), ['a', 'b'])
  assert.deepEqual(
    plain(
      service.resolveExecutionTargets(
        { activeTab: { id: 'local', sessionType: 'local' }, connected: true, sendTargets: mixedTargets },
        'selected-ssh',
        ['a', 'local']
      )
    ),
    ['a', 'local']
  )
  assert.deepEqual(
    plain(
      service.resolveExecutionTargets(
        { activeTab: { id: 'local', sessionType: 'local' }, connected: true, sendTargets: mixedTargets },
        'all-ssh',
        []
      )
    ),
    ['a', 'b']
  )
  assert.deepEqual(
    plain(
      service.resolveExecutionTargets(
        { activeTab: { id: 'local', sessionType: 'local' }, connected: false },
        'current',
        []
      )
    ),
    []
  )
})

test('script upload must finish before exact rendered command is sent once to frozen SSH targets', async () => {
  const f = fixture(),
    request = input(f)
  request.scope = 'all-ssh'
  const result = await service.executeStep(request)
  const sends = f.calls.filter((call) => call[0] === 'send')
  assert.equal(sends.length, 1)
  assert.equal(f.calls.filter((call) => call[0] === 'upload').length, 2)
  assert.equal(
    f.tasks.every((task) => task.status === 'done'),
    true
  )
  assert.deepEqual(plain(sends[0].slice(1)), [
    'python3 -u /tmp/95tools/project/test.py saved-value ',
    { appendCarriageReturn: true },
    'selected-ssh',
    ['a', 'b']
  ])
  assert.match(result, /2 个终端/)
  assert(f.calls.findIndex((c) => c[0] === 'wait') < f.calls.findIndex((c) => c[0] === 'send'))
})

for (const [name, options] of Object.entries({
  failed: { end: 'failed' },
  canceled: { end: 'canceled' },
  paused: { end: 'paused' },
  timeout: { timeout: true },
  disappeared: { removeTask: true },
  missing: { noTask: true },
  localMissing: { uploadError: true },
  permission: { mkdirError: true }
})) {
  test(`upload ${name} never sends a command`, async () => {
    const f = fixture(options)
    await assert.rejects(service.executeStep(input(f)))
    assert.equal(
      f.calls.some((call) => call[0] === 'send'),
      false
    )
  })
}

test('a historical completed transfer cannot masquerade as this upload', async () => {
  const f = fixture({ noTask: true })
  f.tasks.push({
    id: 'old',
    tabId: 'a',
    direction: 'upload',
    name: 'test.py',
    sourcePath: 'D:\\测试 脚本\\目录\\test.py',
    destinationPath: '/tmp/95tools/project/test.py',
    status: 'done'
  })
  await assert.rejects(service.executeStep(input(f)), /无法确认/)
  assert.equal(
    f.calls.some((call) => call[0] === 'send'),
    false
  )
})

test('instant completion works; auto-upload off and local commands bypass SFTP', async () => {
  for (const mode of ['instant', 'off', 'local']) {
    const f = fixture({ immediate: 'done' }),
      request = input(f)
    request.config.appendCarriageReturn = false
    if (mode === 'off') request.config.autoUploadScript = false
    if (mode === 'local') request.context.activeTab = { id: 'local', sessionType: 'local' }
    await service.executeStep(request)
    assert.equal(f.calls.filter((call) => call[0] === 'upload').length, mode === 'instant' ? 1 : 0)
    const send = f.calls.find((call) => call[0] === 'send')
    assert.equal(send[2].appendCarriageReturn, false)
    assert.equal(send[3], 'current')
  }
})

test('disconnect after upload prevents dispatch', async () => {
  const f = fixture({
    onUpload: () => {
      f.sessions.a.connected = false
    }
  })
  await assert.rejects(service.executeStep(input(f)), /断开/)
  assert.equal(
    f.calls.some((call) => call[0] === 'send'),
    false
  )
})

test('current split pane uploads and dispatches through the real workspace callback to that same pane', async () => {
  const targets = load('../common/session-send-targets')
  const { createWorkspaceTabsSessionActions } = load('../../hooks/workspace-tabs-session-actions', {
    '../features/common/session-send-targets': targets,
    '../app/app-utils': { settledResultsError: () => null },
    '../features/commands/terminal-command-dispatch': { dispatchTerminalCommand },
    '../components/terminal-command-sender-registry': { getTerminalCommandSender: () => undefined }
  })
  const writes = []
  const pane = { id: 'split-leaf', sessionType: 'ssh', paneRootTabId: 'a' }
  const workspaceContext = {
    activePaneTab: pane,
    sessionSendTargets: [{ tabId: 'a' }, { tabId: 'b' }],
    desktopApi: { writeTerminal: async (...args) => writes.push(args) }
  }
  const callback = createWorkspaceTabsSessionActions(workspaceContext).sendTerminalCommand
  const f = fixture({
    onUpload: () => {
      // A rerender creates a new callback; this in-flight send retains the original pane.
      workspaceContext.activePaneTab = { id: 'b', sessionType: 'ssh' }
    }
  })
  f.sessions[pane.id] = { connected: true }
  const request = input(f)
  request.context.activeTab = pane
  request.context.onSendTerminalCommand = callback
  await service.executeStep(request)
  assert.equal(f.calls.find((call) => call[0] === 'upload')[1], pane.id)
  assert.deepEqual(plain(writes), [[pane.id, 'python3 -u /tmp/95tools/project/test.py saved-value \r']])
})

test('concurrent sends to the same terminal are rejected and locks release after completion', async () => {
  const f = fixture(),
    request = input(f)
  let release
  const waiting = new Promise((resolve) => {
    release = resolve
  })
  request.waitOptions = {
    ...f.waitOptions,
    sleep: async () => {
      await waiting
      f.tasks.forEach((task) => {
        task.status = 'done'
      })
    }
  }
  const pending = service.executeStep(request)
  await assert.rejects(service.executeStep(input(f)), /已有 95 发送任务/)
  release()
  await pending
  await service.executeStep(input(f))
  assert.equal(f.calls.filter((call) => call[0] === 'send').length, 2)
})

test('execution state restores on reload independently of note storage and reports save failures', () => {
  const data = new Map(),
    localStorage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) }
  const dependencies = { './execution-model': model, react: { useSyncExternalStore: (_, snapshot) => snapshot() } }
  const first = load('execution-store', dependencies, { localStorage })
  first.saveExecution(config())
  const restored = load('execution-store', dependencies, { localStorage }).useExecution()
  assert.equal(restored.config.paramValues.project.TARGET, 'saved-value')
  assert.equal(data.size, 1)
  const failing = load('execution-store', dependencies, {
    localStorage: {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota')
      }
    }
  })
  failing.saveExecution(config())
  assert.match(failing.useExecution().error, /导出/)
  assert.equal(failing.useExecution().config.projects.length, 1)
})

test('an empty managed execution configuration restores without breaking the notes catalogue', () => {
  const cfg = model.readExecutionConfig({ projects: [], customCommands: {}, paramValues: {} })
  assert.deepEqual(plain(cfg.projects), [])
  assert.deepEqual(plain(notes.readCatalogue(cfg, true)), [])
  assert.throws(() => notes.readCatalogue(cfg), /未找到 95 项目/)
})

test('95 execution can target local terminals from an SSH tab and only uploads scripts to SSH targets', async () => {
  const targets = load('../common/session-send-targets')
  const { createWorkspaceTabsSessionActions } = load('../../hooks/workspace-tabs-session-actions', {
    '../features/common/session-send-targets': targets,
    '../app/app-utils': { settledResultsError: () => null },
    '../features/commands/terminal-command-dispatch': { dispatchTerminalCommand },
    '../components/terminal-command-sender-registry': { getTerminalCommandSender: () => undefined },
    './workspace-tabs-utils': { uniqueStrings: (values) => [...new Set(values)] }
  })
  const writes = []
  const allTargets = [
    { tabId: 'a', sessionType: 'ssh', title: 'kali' },
    { tabId: 'local', sessionType: 'local', title: '本地终端' }
  ]
  const workspaceContext = {
    activePaneTab: { id: 'a', sessionType: 'ssh' },
    sessionSendTargets: [{ tabId: 'a', sessionType: 'ssh', title: 'kali' }],
    terminalSendTargets: allTargets,
    desktopApi: { writeTerminal: async (...args) => writes.push(args) }
  }
  const callback = createWorkspaceTabsSessionActions(workspaceContext).sendTerminalCommand

  // 1. From SSH tab, send only to local terminal -> skips SFTP upload, writes to local terminal
  const f1 = fixture({ immediate: 'done' })
  const r1 = input(f1)
  r1.scope = 'selected-ssh'
  r1.selected = ['local']
  r1.context.sendTargets = allTargets
  r1.context.onSendTerminalCommand = callback
  await service.executeStep(r1)
  assert.equal(f1.calls.filter((call) => call[0] === 'upload').length, 0)
  assert.deepEqual(plain(writes), [['local', 'python3 -u /tmp/95tools/project/test.py saved-value \r']])

  // 2. From SSH tab, send to both SSH and local -> uploads only to SSH, writes command to both
  writes.length = 0
  const f2 = fixture({ immediate: 'done' })
  const r2 = input(f2)
  r2.scope = 'selected-ssh'
  r2.selected = ['a', 'local']
  r2.context.sendTargets = allTargets
  r2.context.onSendTerminalCommand = callback
  await service.executeStep(r2)
  assert.deepEqual(
    f2.calls.filter((call) => call[0] === 'upload').map((call) => call[1]),
    ['a']
  )
  assert.deepEqual(plain(writes), [
    ['a', 'python3 -u /tmp/95tools/project/test.py saved-value \r'],
    ['local', 'python3 -u /tmp/95tools/project/test.py saved-value \r']
  ])
})
