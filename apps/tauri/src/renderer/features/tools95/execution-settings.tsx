import { useNotebook } from './notes-store'
import { exportTools95Configuration } from './tools95-export'
import { useState } from 'react'

export function ExecutionSettings({ onClose }: { onClose(): void }) {
  const { config, error, name, updateExecution } = useNotebook()
  const [message, report] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="n95-settings">
      <div className="n95-execution-row">
        <strong>{name} 执行设置</strong>
        <button type="button" className="n95-btn" onClick={onClose}>
          完成
        </button>
      </div>
      {config ? (
        <>
          <label className="n95-param">
            <span>本地脚本根目录</span>
            <input
              aria-label="本地脚本根目录"
              value={config.scriptsRoot}
              onChange={(e) => {
                const scriptsRoot = e.currentTarget.value
                updateExecution((current) => ({ ...current, scriptsRoot }))
              }}
            />
          </label>
          <label className="n95-param">
            <span>远端运行根目录</span>
            <input
              aria-label="远端运行根目录"
              value={config.remoteBaseDir}
              onChange={(e) => {
                const remoteBaseDir = e.currentTarget.value
                updateExecution((current) => ({ ...current, remoteBaseDir }))
              }}
            />
          </label>
          <p className="n95-muted">发送时按项目建立远端子目录。关联脚本通过 SFTP 上传，完成后再发送命令。</p>
          <button
            type="button"
            className="n95-btn"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                const result = await exportTools95Configuration(JSON.stringify(config, null, 2), 'config', name)
                report(
                  result.kind === 'saved'
                    ? `已保存：${result.path}`
                    : result.kind === 'cancelled'
                      ? '已取消导出'
                      : '配置已下载'
                )
              } catch (error) {
                report(error instanceof Error ? error.message : '导出失败')
              } finally {
                setBusy(false)
              }
            }}
          >
            导出完整配置
          </button>
          <p className="n95-muted">包含项目、参数、脚本关联和自定义命令。本地笔记仍通过「导出笔记」单独备份。</p>
        </>
      ) : (
        <p>请重新导入原配置，以恢复命令、参数和脚本关联。已有笔记与核对状态会保留。</p>
      )}
      {(error || message) && <p role="status">{error || message}</p>}
    </div>
  )
}
