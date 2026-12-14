/** Build one shell input event for a command-panel send. */
export function buildTerminalCommandInput(
  command: string,
  bracketedPasteMode: boolean,
  options?: { redrawReadline?: boolean }
) {
  const isSingleLine = !command.includes('\r')
  const pastePayload = bracketedPasteMode && isSingleLine ? `\u001b[200~${command}\u001b[201~` : command
  // Readline and ZLE redraw a single-line buffer after moving to its start and end.
  // Windows ConPTY shells (PowerShell PSReadLine / cmd.exe) treat Ctrl+A as SelectAll
  // and Ctrl+E as a literal ^E that overwrites the selected command, so skip redraw there.
  // Preserve the existing per-line execution semantics for commands containing CR.
  const redrawReadline = options?.redrawReadline ?? true
  const redrawInput = isSingleLine && redrawReadline ? '\u0001\u0005' : ''
  return `${pastePayload}${redrawInput}`
}
