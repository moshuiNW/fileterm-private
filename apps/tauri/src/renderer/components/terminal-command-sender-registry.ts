export type TerminalCommandSender = (command: string, appendCarriageReturn: boolean) => Promise<void>

const terminalCommandSenders = new Map<string, TerminalCommandSender>()

export function registerTerminalCommandSender(tabId: string, sender: TerminalCommandSender) {
  terminalCommandSenders.set(tabId, sender)

  return () => {
    if (terminalCommandSenders.get(tabId) === sender) {
      terminalCommandSenders.delete(tabId)
    }
  }
}

export function getTerminalCommandSender(tabId: string) {
  return terminalCommandSenders.get(tabId)
}
