export async function dispatchTerminalCommand(
  writeTerminal: (tabId: string, data: string) => Promise<void>,
  tabIds: string[],
  command: string,
  options: { appendCarriageReturn?: boolean } = {},
  writeTerminalCommand?: (tabId: string, command: string, appendCarriageReturn: boolean) => Promise<void>
) {
  const normalized = command.replace(/\r\n|\r|\n/g, '\r')
  const appendCarriageReturn = options.appendCarriageReturn !== false
  const payload = appendCarriageReturn ? `${normalized}\r` : normalized
  const results = await Promise.allSettled(
    tabIds.map((tabId) =>
      writeTerminalCommand
        ? writeTerminalCommand(tabId, normalized, appendCarriageReturn)
        : writeTerminal(tabId, payload)
    )
  )
  const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
  if (failure) throw failure.reason
}
