export function getComposerState({ isConnected, connectionState, isProcessing, isStreaming, isSpeaking, hasDraft }) {
  const connection = isConnected ? 'Online' : connectionState === 'offline' ? 'Offline' : 'Connecting';
  const generating = isConnected && (isProcessing || isStreaming);
  const canStop = Boolean(generating || isSpeaking);
  return {
    connection,
    activity: generating ? 'Generating' : null,
    canStop,
    canEdit: !canStop,
    canSend: Boolean(isConnected && !canStop && hasDraft),
  };
}
