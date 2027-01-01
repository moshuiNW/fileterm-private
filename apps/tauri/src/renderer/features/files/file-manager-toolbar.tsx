import type { WorkspaceView } from '@fileterm/core'
import type { Dispatch, SetStateAction } from 'react'
import type { FilePaneMode, RemoteFileItem, SessionSnapshot, WorkspaceTab } from '@fileterm/core'
import { t } from '../../i18n'
import { AppIcon } from '../common/app-icon'
import { StableButtonLabel } from '../common/stable-button-content'
import { DropdownSelect } from '../common/dropdown-select'
import { Tools95Panel } from '../tools95/tools95-panel'
import { ToolsetTabs } from '../toolsets/toolset-tabs'
import type { ExecutionContext } from '../tools95/execution-service'
import './file-manager-toolbar.css'

export function FileManagerToolbar({
  leftPaneMode,
  leftPaneModeError,
  onLeftPaneModeChange,
  activeSession,
  activeTab,
  activeView,
  canManageTunnels,
  canUseRemoteFiles,
  clipboardStatusText,
  isSshSession,
  onChooseUploadFiles,
  onDownloadFiles,
  onOpenCommandManager,
  onOpenFileTransfers,
  onOpenRemoteItem,
  onRefresh,
  onToggleRemoteFileAccessMode,
  remoteFileAccessMode,
  selectedRemoteItems,
  setResetColumnsTrigger,
  switchActiveView,
  tools95Context = {}
}: {
  leftPaneMode: FilePaneMode
  leftPaneModeError: string | null
  onLeftPaneModeChange(mode: FilePaneMode): void
  activeSession: SessionSnapshot
  activeTab: WorkspaceTab | null
  activeView: WorkspaceView
  canManageTunnels: boolean
  canUseRemoteFiles: boolean
  clipboardStatusText: string | null
  isSshSession: boolean
  onChooseUploadFiles(): void
  onDownloadFiles(items: RemoteFileItem[], targetDirectory?: string | null): void
  onOpenCommandManager(): void
  onOpenFileTransfers(): void
  onOpenRemoteItem(item: RemoteFileItem): void
  onRefresh(): void
  onToggleRemoteFileAccessMode(): void
  remoteFileAccessMode: 'user' | 'root'
  selectedRemoteItems: RemoteFileItem[]
  setResetColumnsTrigger: Dispatch<SetStateAction<number>>
  switchActiveView(nextView: WorkspaceView): void
  tools95Context?: ExecutionContext
}) {
  const selectedItem = selectedRemoteItems.length === 1 ? selectedRemoteItems[0] : undefined
  const previewItem = selectedItem?.type === 'file' ? selectedItem : undefined
  const downloadableItems = selectedRemoteItems.filter((item) => item.name !== '..')
  const desktop = window.fileterm?.isDesktop
  const downloadLabel = desktop ? t.downloadMore : t.download
  const notes = isSshSession && activeView.startsWith('toolset:')

  return (
    <div className={notes ? 'n95-host' : 'file-tabs'}>
      {isSshSession ? (
        <ToolsetTabs
          active={activeView}
          scope={activeTab?.sessionType === 'adb' ? 'adb' : 'ssh'}
          tunnels={canManageTunnels}
          onChange={switchActiveView}
        />
      ) : (
        <div className="file-tabs-left">
          <button className="active" type="button" onClick={() => switchActiveView('file')}>
            {t.file}
          </button>
        </div>
      )}
      {notes ? (
        <Tools95Panel key={activeView} view={activeView} sessionId={activeTab?.id ?? ''} context={tools95Context} />
      ) : activeView === 'none' ? null : (
        <span
          className={`file-current-path ${activeView !== 'file' ? 'file-pane-view-label' : clipboardStatusText ? 'is-status-hint' : ''}`}
        >
          {activeView === 'file'
            ? clipboardStatusText || activeSession.remotePath
            : activeView === 'command'
              ? t.commandPreview
              : t.runtimeTunnelTab}
        </span>
      )}
      {activeView === 'file' ? (
        <div className="file-tab-actions">
          <button
            className="file-tab-icon-action"
            title={t.refresh}
            type="button"
            disabled={!canUseRemoteFiles}
            onClick={() => {
              onRefresh()
              setResetColumnsTrigger((prev) => prev + 1)
            }}
          >
            <AppIcon name="refresh" />
          </button>
          <button
            className="file-transfer-launch"
            type="button"
            title={t.fileTransferWorkspace}
            onClick={onOpenFileTransfers}
          >
            <AppIcon name="transfer" />
            {t.fileTransferWorkspace}
          </button>
          <DropdownSelect
            className="file-pane-mode-select"
            forceCustomMenu
            ariaLabel={t.filePaneDisplayMode}
            value={leftPaneMode}
            options={[
              { value: 'local', label: t.filePaneLocal },
              { value: 'remote-tree', label: t.remoteDirectoryTree }
            ]}
            onChange={(value) => onLeftPaneModeChange(value === 'remote-tree' ? 'remote-tree' : 'local')}
          />
          {leftPaneModeError ? (
            <span role="status" className="file-pane-mode-error" title={leftPaneModeError}>
              {t.filePaneModeError}
            </span>
          ) : null}
          {activeTab?.sessionType === 'ssh' ? (
            <button
              aria-pressed={remoteFileAccessMode === 'root'}
              className={remoteFileAccessMode === 'root' ? 'active' : ''}
              disabled={!canUseRemoteFiles}
              title={`${remoteFileAccessMode === 'root' ? t.fileRootView : t.fileUserView} - ${t.fileRootViewHint}`}
              type="button"
              onClick={onToggleRemoteFileAccessMode}
            >
              <StableButtonLabel
                label={remoteFileAccessMode === 'root' ? activeSession.sudoUser || 'root' : 'user'}
                reserveLabel={remoteFileAccessMode === 'root' ? 'user' : activeSession.sudoUser || 'root'}
              />
            </button>
          ) : null}
          <button
            className="file-tab-icon-action"
            aria-label={t.previewEditRemoteFile}
            title={t.previewEditRemoteFile}
            type="button"
            disabled={!canUseRemoteFiles || !previewItem}
            onClick={() => {
              if (previewItem) onOpenRemoteItem(previewItem)
            }}
          >
            <AppIcon name="eye" />
          </button>
          <button
            className="file-tab-icon-action"
            aria-label={downloadLabel}
            title={downloadLabel}
            type="button"
            disabled={!canUseRemoteFiles || !downloadableItems.length}
            onClick={() => onDownloadFiles(downloadableItems, desktop ? null : undefined)}
          >
            <AppIcon name="download" />
          </button>
          <button
            className="file-tab-icon-action"
            title={t.upload}
            type="button"
            disabled={!canUseRemoteFiles}
            onClick={onChooseUploadFiles}
          >
            <AppIcon name="upload" />
          </button>
        </div>
      ) : activeView === 'command' ? (
        <div className="file-tab-actions file-tab-actions-command">
          <button className="flat-button compact command-manager-launch" type="button" onClick={onOpenCommandManager}>
            {t.commandManager}
          </button>
        </div>
      ) : null}
    </div>
  )
}
