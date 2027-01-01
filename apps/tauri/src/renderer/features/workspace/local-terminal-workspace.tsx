import type { WorkspaceView } from '@fileterm/core'
import { useId, type ComponentProps, type CSSProperties } from 'react'
import type { SessionSnapshot, WorkspaceTab } from '@fileterm/core'
import { TerminalView } from '../../components/terminal-view'
import { t } from '../../i18n'
import { CommandCenter } from '../commands/command-center'
import type { SessionSendTarget } from '../common/session-send-targets'
import { Tools95Panel } from '../tools95/tools95-panel'
import { ToolsetTabs } from '../toolsets/toolset-tabs'
import { useBottomView } from '../toolsets/toolset-store'
import { isToolset } from '../toolsets/toolset-model'
import { useNotesLayout } from '../tools95/notes-layout'
import { NotesResizer } from '../tools95/notes-resizer'
import { LocalTerminalFrame } from './local-terminal-frame'
import { SplitPaneLayout } from './split-pane-layout'
import './local-terminal-workspace.css'

/** A local shell is a normal workspace tab with its own PTY, not a home-page view. */
export function LocalTerminalWorkspace({
  activeTab,
  activeSession,
  terminalTab,
  terminalSession,
  isActive = true,
  activeView: requestedView,
  onActiveViewChange,
  onOpenCommandManager,
  commandProps,
  tools95SendTargets,
  onRestart,
  onCloseTab,
  splitRootTab,
  splitPaneSessions,
  activePaneTabId,
  onClosePane,
  onSplitPane,
  onActivatePane,
  onSetPaneWeights
}: {
  activeTab: WorkspaceTab
  activeSession: SessionSnapshot
  terminalTab: WorkspaceTab
  terminalSession: SessionSnapshot
  isActive?: boolean
  activeView: WorkspaceView
  onActiveViewChange(view: WorkspaceView): void
  onOpenCommandManager(): void
  commandProps?: Omit<
    ComponentProps<typeof CommandCenter>,
    'activeTab' | 'localConnected' | 'sendTargets' | 'onExecute'
  >
  tools95SendTargets?: SessionSendTarget[]
  onRestart(tabId: string): Promise<void>
  onCloseTab(): void
  splitRootTab?: WorkspaceTab
  splitPaneSessions: Record<string, SessionSnapshot>
  activePaneTabId?: string
  onClosePane(paneTabId: string): void
  onSplitPane(paneTabId: string, direction: 'row' | 'column'): void
  onActivatePane(paneTabId: string): void
  onSetPaneWeights(panePath: number[], weights: number[]): void
}) {
  const isSplit = Boolean(splitRootTab?.paneRoot)
  const commandsId = useId()
  const view = useBottomView(activeTab.id, commandProps ? 'local' : null, false, requestedView, onActiveViewChange)
  const commandsOpen = view === 'command'
  const { compact, panelHeight } = useNotesLayout()
  const notes = !!commandProps && isToolset(view)
  const targetLabel = t.localTerminalCommandTarget.replace('{target}', () => terminalTab.title)

  const commandPanel = commandProps ? (
    <div className="file-manager local-terminal-commands">
      <div className={notes ? 'n95-host' : 'file-tabs'}>
        {isActive && (
          <ToolsetTabs
            scope="local"
            active={view}
            tunnels={false}
            commandsId={commandsId}
            onChange={(next) => onActiveViewChange(next === 'command' && commandsOpen ? 'file' : next)}
          />
        )}
        {notes ? (
          isActive && (
            <Tools95Panel
              key={view}
              view={view}
              sessionId={activeTab.id}
              context={{
                activeTab: terminalTab,
                connected: terminalSession.connected,
                isBusy: commandProps.isBusy,
                sendTargets: tools95SendTargets,
                onSendTerminalCommand: commandProps.onSendTerminalCommand
              }}
            />
          )
        ) : commandsOpen ? (
          <>
            <span className="file-current-path file-pane-view-label" title={targetLabel}>
              {targetLabel}
            </span>
            <div className="file-tab-actions file-tab-actions-command">
              <button
                className="flat-button compact command-manager-launch"
                type="button"
                onClick={onOpenCommandManager}
              >
                {t.commandManager}
              </button>
            </div>
          </>
        ) : null}
      </div>
      <div className="local-terminal-command-content" id={commandsId} hidden={!commandsOpen || notes}>
        {commandsOpen && isActive && !notes ? (
          <>
            <p className="local-terminal-command-hint">{t.localTerminalCommandHint}</p>
            <CommandCenter
              key={terminalTab.id}
              {...commandProps}
              activeTab={terminalTab}
              localConnected={terminalSession.connected}
            />
          </>
        ) : null}
      </div>
    </div>
  ) : null

  return (
    <section
      className={`local-terminal-workspace ${isSplit ? 'is-terminal-split' : ''} ${commandProps && (commandsOpen || notes) ? 'has-commands' : ''}`}
      aria-label={t.localTerminal}
      style={notes ? ({ '--local-terminal-command-height': panelHeight } as CSSProperties) : undefined}
    >
      <LocalTerminalFrame commandPanel={commandPanel}>
        {splitRootTab?.paneRoot ? (
          <SplitPaneLayout
            rootTab={splitRootTab}
            sessions={splitPaneSessions}
            isWorkspaceActive={isActive}
            activePaneTabId={activePaneTabId}
            onClosePane={onClosePane}
            onCloseTab={onCloseTab}
            onSplitPane={onSplitPane}
            onActivatePane={onActivatePane}
            onResizeEnd={onSetPaneWeights}
            onReconnectPane={onRestart}
            closedMessage={t.localTerminalExited}
            reconnectHint={t.pressEnterToRestartLocalTerminal}
          />
        ) : (
          <TerminalView
            // A local PTY can run the same high-frequency alternate-screen
            // TUIs as SSH. Isolate its xterm lifecycle from other tabs.
            key={activeTab.id}
            profileId={activeTab.profileId}
            bootText={activeSession.terminalTranscript ?? ''}
            sessionType="local"
            isActive={isActive}
            closedMessage={t.localTerminalExited}
            connected={activeSession.connected}
            connecting={activeTab.status === 'connecting'}
            onReconnect={() => onRestart(activeTab.id)}
            onSplitPane={(direction) => onSplitPane(activeTab.id, direction)}
            onCloseTab={onCloseTab}
            reconnectHint={t.pressEnterToRestartLocalTerminal}
            tabId={activeTab.id}
          />
        )}
      </LocalTerminalFrame>
      {notes && !compact && isActive && <NotesResizer />}
    </section>
  )
}
