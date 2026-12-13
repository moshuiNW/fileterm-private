/** Build one shell input event for a command-panel send. */
export function buildTerminalCommandInput(command: string, bracketedPasteMode: boolean) {
  const isSingleLine = !command.includes('\r')
  const pastePayload = bracketedPasteMode && isSingleLine ? `\u001b[200~${command}\u001b[201~` : command
  // Readline and ZLE redraw a single-line buffer after moving to its start and end.
  // Preserve the existing per-line execution semantics for commands containing CR.
  const redrawInput = isSingleLine ? '\u0001\u0005' : ''
  return `${pastePayload}${redrawInput}`
}
