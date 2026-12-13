import React, { createContext, useCallback, useEffect, useMemo, useRef, useState, useContext } from 'react';
import { TranscriptScope } from '../lib/transcriptScope.js';
import { useWorkspace } from './WorkspaceContext';
import { normalizeHistoryMessage } from '../lib/conversationHistory.js';

const ChatContext = createContext();

export const useChat = () => useContext(ChatContext);

// Exportable sanitizer for display-time normalization.
// Markdown-structure-safe: newlines, fences, tables, and emphasis syntax
// MUST survive this pass or MarkdownRenderer receives broken source.
// (A previous version collapsed \s{2,} which joined every line and
// destroyed tables, lists, code blocks, and paragraphs.)
export const sanitizeForDisplay = (text) => {
  if (!text || typeof text !== 'string') return text;
  let t = String(text);
  t = t.replace(/\r\n|\r/g, '\n');
  t = t.replace(/[ \t]+$/gm, '');
  t = t.replace(/\n{3,}/g, '\n\n');
  return t.trim();
};

export const ChatProvider = ({ children }) => {
  const { activeWorkspaceId, workspaceRevision } = useWorkspace();
  const [messages, setMessages] = useState([]);
  const scopeRef = useRef(new TranscriptScope());
  const [transcriptConversationId, setTranscriptConversationId] = useState(null);
  const activateConversation = useCallback((id, { adopt = false } = {}) => {
    const changed = scopeRef.current.activate(id, adopt);
    setTranscriptConversationId(id);
    if (changed) {
      setMessages([]);
      setIsProcessingState(false);
      setIsStreaming(false);
      setAgentStatus(null);
    }
  }, []);
  const [isProcessing, setIsProcessingState] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const [isInterrupted, setIsInterrupted] = useState(false);
  const [agentStatus, setAgentStatus] = useState(null);
  const [providerInfo, setProviderInfo] = useState(null);

  // 🚀 NEW: State to hold the currently playing YouTube video
  const [mediaData, setMediaData] = useState(null);
  const liveVisionCaptureRef = useRef(() => null);

  const isInterruptedRef = useRef(false);

  const setIsProcessing = useCallback((nextValue) => {
    const resolvedValue = typeof nextValue === 'function' ? nextValue(isProcessing) : nextValue;
    const nextBoolean = Boolean(resolvedValue);
    setIsProcessingState(nextBoolean);
    setIsStreaming(nextBoolean);
  }, [isProcessing]);

  const addMessage = useCallback((message) => {
    if (message.sender === 'user') scopeRef.current.beginTurn(message.clientTurnId);
    else if (!scopeRef.current.acceptsStream()) return;
    setMessages((prev) => [...prev, message]);
  }, []);

  const replaceMessages = useCallback((nextMessages = []) => {
    setMessages(Array.isArray(nextMessages) ? nextMessages : []);
    setIsProcessing(false);
    setIsStreaming(false);
  }, []);

  // Prepend an older history page ahead of the current list (Stage 2 cursor
  // pagination). Deduplicates by database id — never by text/timestamp/index.
  // Live (id-less) messages are always preserved. Functional update so a
  // streaming append landing mid-prepend cannot produce duplicates.
  const prependMessages = useCallback((olderMessages = []) => {
    if (!Array.isArray(olderMessages) || olderMessages.length === 0) return;
    setMessages((prev) => {
      const known = new Set();
      for (const m of prev) {
        if (m && m.id !== null && m.id !== undefined) known.add(String(m.id));
      }
      const novel = olderMessages.filter((m) => {
        if (!m || typeof m !== 'object') return false;
        if (m.id === null || m.id === undefined) return true;
        return !known.has(String(m.id));
      });
      if (novel.length === 0) return prev;
      return [...novel, ...prev];
    });
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
    setIsProcessing(false);
    setIsStreaming(false);
  }, []);

  // Realtime sync Phase B ([planning 05]): fold one durable
  // `conversation.message.appended` record into the live transcript.
  // Reconciliation is by the canonical server `_id`: known ids are replaced
  // in place (a streaming draft converging to its final form), unknown ids
  // append at the end. No-ops silently for malformed payloads.
  const mergeServerMessage = useCallback((serverMessage, options = {}) => {
    if (!serverMessage || !serverMessage._id) return;
    const normalized = normalizeHistoryMessage(serverMessage);
    if (!normalized) return;
    setMessages((prev) => {
      const sid = String(serverMessage._id);
      const next = [...prev];
      let index = prev.findIndex((m) => m.id !== null && m.id !== undefined && String(m.id) === sid);
      if (index === -1 && options.foldLocalAssistant && normalized.sender === 'ai') {
        // Origin-device finalize (`ai:assistant:finalized`): the sending
        // socket already holds the streamed bubble, which has no durable id.
        // Fold the canonical record into the tail when it is that finished
        // local assistant bubble so it gains the server id + tool calls.
        // Anchoring on the tail (not "last assistant anywhere") avoids
        // overwriting a previous answer if this turn never streamed a bubble.
        const tail = prev[prev.length - 1];
        if (tail && tail.sender === 'ai' && (tail.id === null || tail.id === undefined) && !tail.isStreaming) {
          index = prev.length - 1;
        }
      }
      if (index !== -1) {
        const currentStatus = prev[index]?.turnStatus;
        const terminal = new Set(['completed', 'failed', 'cancelled']);
        const turnStatus = terminal.has(currentStatus) ? currentStatus : (normalized.turnStatus || currentStatus);
        next[index] = { ...normalized, turnStatus, id: sid };
      } else {
        next.push({ ...normalized, id: sid });
      }
      return next;
    });
  }, []);

  // Turn receipt (Phase C): an ack binds the LIVE optimistic bubble (tagged
  // with clientTurnId in useSocket) to its durable server `_id`, so any
  // later history/fan-out reconciliation dedupes instead of duplicating.
  const stampMessageTurn = useCallback((clientTurnId, serverId) => {
    if (!clientTurnId || !serverId) return;
    setMessages((prev) =>
      prev.map((m) =>
        m && m.clientTurnId === clientTurnId ? { ...m, id: String(serverId), turnStatus: m.turnStatus || 'pending' } : m
      )
    );
  }, []);

  const appendBotChunk = useCallback((chunk) => {
    if (!scopeRef.current.acceptsStream()) return;
    // Append-only streaming: do not sanitize, normalize, or mutate previous content.
    // This ensures stable rendering with no layout shifts while streaming.
    setMessages((prev) => {
      const lastMsg = prev[prev.length - 1];
      if (lastMsg && lastMsg.sender === 'ai' && lastMsg.isStreaming) {
        const updated = [...prev];
        updated[updated.length - 1] = { ...lastMsg, text: (lastMsg.text || '') + (chunk || '') };
        return updated;
      } else {
        return [...prev, { sender: 'ai', text: chunk || '', isStreaming: true }];
      }
    });
  }, []);

  const finishBotStream = useCallback(({ errorText } = {}) => {
    if (!scopeRef.current.acceptsStream()) return;
    // Final normalization pass: use shared sanitizer (exported below)
    const normalizeFinalText = (text) => sanitizeForDisplay(text);

    setMessages((prev) => {
      const updated = [...prev];
      const lastMsg = updated[updated.length - 1];
      if (errorText) {
        if (lastMsg?.sender === 'ai' && lastMsg.id == null && !lastMsg.isInterrupted) {
          updated[updated.length - 1] = { ...lastMsg, text: normalizeFinalText(errorText), isStreaming: false };
        } else {
          updated.push({ sender: 'ai', text: normalizeFinalText(errorText), isStreaming: false });
        }
        return updated;
      }
      if (lastMsg && lastMsg.sender === 'ai') {
        updated[updated.length - 1] = { ...lastMsg, text: normalizeFinalText(lastMsg.text || ''), isStreaming: false };
      }
      return updated;
    });
    setIsProcessing(false);
    setIsStreaming(false);
    setIsInterrupted(false);
    setAgentStatus(null);
  }, []);

  const markBotInterrupted = useCallback(() => {
    if (!scopeRef.current.acceptsStream()) return;
    setMessages((prev) => {
      const updated = [...prev];
      const lastMsg = updated[updated.length - 1];
      if (lastMsg && lastMsg.sender === 'ai') {
        lastMsg.isStreaming = false;
        lastMsg.isInterrupted = true;
      }
      // The turn's user bubble is the durable outcome carrier; mark it
      // Stopped locally so the live UI matches the persisted state.
      for (let i = updated.length - 1; i >= 0; i -= 1) {
        if (updated[i]?.sender === 'user') {
          updated[i] = { ...updated[i], turnStatus: 'cancelled' };
          break;
        }
      }
      return updated;
    });
    setIsProcessing(false);
    setIsStreaming(false);
    setIsInterrupted(true);
  }, []);

  

  const setLiveVisionCapture = useCallback((captureFn) => {
    liveVisionCaptureRef.current = typeof captureFn === 'function' ? captureFn : () => null;
  }, []);

  const getLiveVisionFrame = useCallback(() => {
    try {
      return liveVisionCaptureRef.current?.() || null;
    } catch {
      return null;
    }
  }, []);

  const loadedWorkspaceCountRef = useRef(0);

  useEffect(() => {
    if (activeWorkspaceId) {
      loadedWorkspaceCountRef.current += 1;
    }

    // Skip clearing messages on the initial workspace bootstrap load
    if (loadedWorkspaceCountRef.current <= 1) {
      return;
    }

    clearMessages();
    setAgentStatus(null);
    setProviderInfo(null);
    setMediaData(null);
    setIsInterrupted(false);
    isInterruptedRef.current = false;
  }, [activeWorkspaceId, workspaceRevision]);

  const value = useMemo(() => ({
      messages,
      transcriptConversationId,
      activateConversation,
      transcriptScope: scopeRef.current,
      addMessage,
      replaceMessages,
      prependMessages,
      mergeServerMessage,
      stampMessageTurn,
      clearMessages,
      appendBotChunk,
      finishBotStream,
      markBotInterrupted,
      isProcessing,
      setIsProcessing,
      isStreaming,
      setIsStreaming,
      isSpeaking,
      setIsSpeaking,
      isVoiceListening,
      setIsVoiceListening,
      isInterrupted,
      setIsInterrupted,
      agentStatus,
      setAgentStatus,
      providerInfo,
      setProviderInfo,
      isInterruptedRef,
      mediaData,
      setMediaData,
      setLiveVisionCapture,
      getLiveVisionFrame
  }), [
      messages,
      transcriptConversationId,
      activateConversation,
      addMessage,
      replaceMessages,
      prependMessages,
      mergeServerMessage,
      stampMessageTurn,
      clearMessages,
      appendBotChunk,
      finishBotStream,
      markBotInterrupted,
      isProcessing,
      setIsProcessing,
      isStreaming,
      isSpeaking,
      isVoiceListening,
      isInterrupted,
      agentStatus,
      providerInfo,
      mediaData,
      setLiveVisionCapture,
      getLiveVisionFrame
  ]);

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
};
