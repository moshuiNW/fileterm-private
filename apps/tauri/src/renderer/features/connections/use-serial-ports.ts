import type { SerialPortInfo } from '@fileterm/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { waitForMinimumBusyDuration } from '../common/operation-timing'

export function useSerialPorts() {
  const desktop = window.fileterm
  const [ports, setPorts] = useState<SerialPortInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const request = useRef(0)

  const refresh = useCallback(async () => {
    if (!desktop?.listSerialPorts) return
    const id = ++request.current
    const started = performance.now()
    setLoading(true)
    setError(null)
    try {
      const next = await desktop.listSerialPorts()
      if (id === request.current) setPorts(next)
    } catch (reason) {
      if (id === request.current) setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      await waitForMinimumBusyDuration(started)
      if (id === request.current) setLoading(false)
    }
  }, [desktop])

  useEffect(() => {
    // A hot-plug snapshot supersedes any outstanding initial or manual scan.
    const unsubscribe = desktop?.onSerialPortsChanged?.((next) => {
      request.current++
      setLoading(false)
      setError(null)
      setPorts(next)
    })
    void refresh()
    return () => {
      request.current++
      unsubscribe?.()
    }
  }, [desktop, refresh])

  return { ports, error, loading, refresh }
}
