import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from './ui/Icon';
import styled, { keyframes } from 'styled-components';
import { useChat } from '../contexts/ChatContext';
import { useSocket } from '../hooks/useSocket';
import { useConversation } from '../contexts/ConversationContext';
import { useExecution } from '../contexts/ExecutionContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { useApprovals } from '../contexts/ApprovalContext';
import ApprovalCard from './ApprovalCard';
import { getComposerState } from '../lib/composerState.js';
import { reconcileLatest } from '../lib/transcriptScope.js';
import { HistoryLoader } from '../lib/conversationHistory';
import MarkdownRenderer from './MarkdownRenderer';
import ToolCallList from './ToolCallCard';
import { Button as UiButton } from './ui';
import { getSharedVoiceEngine } from '../audio/voiceEngineSingleton';

/* Fluid readable column: full width on small screens, capped prose width
   on desktop. Code/tables break out wider via MarkdownBody rules. */
const CONTENT_MAX = '760px';

const Waveform = keyframes`
  0%, 100% { height: 8px; }
  50% { height: 16px; }
`;

const typing = keyframes`
  0%, 100% { transform: translateY(0); opacity: 0.4; }
  50% { transform: translateY(-4px); opacity: 1; }
`;

const ChatWrapper = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
`;

const MessageArea = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 26px clamp(16px, 4vw, 32px) 16px;
  display: flex;
  flex-direction: column;
  justify-content: ${({ $empty }) => ($empty ? 'center' : 'flex-start')};
  align-items: ${({ $empty }) => ($empty ? 'center' : 'stretch')};
  scroll-behavior: smooth;
  overscroll-behavior-y: contain;
  &::-webkit-scrollbar { width: 5px; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background: var(--border); border-radius: 4px; }
  &::-webkit-scrollbar-thumb:hover { background: var(--surface-elevated); }

  @media (max-width: 640px) {
    padding: 14px 12px 6px;
  }
`;

const MessageRow = styled.div`
  display: flex;
  flex-direction: column;
  max-width: ${CONTENT_MAX};
  width: 100%;
  margin: 0 auto;
  padding: ${({ $role }) => ($role === 'user' ? '10px 0 10px 48px' : '18px 0')};
  align-items: ${({ $role }) => ($role === 'user' ? 'flex-end' : 'stretch')};

  @media (max-width: 640px) {
    padding: ${({ $role }) => ($role === 'user' ? '5px 0 5px 24px' : '10px 0')};
  }
`;

/* Compact bubble reserved for user messages only. */
const UserBubble = styled.div`
  padding: 10px 14px;
  border-radius: var(--radius-md);
  background: var(--surface);
  width: fit-content;
  max-width: min(600px, 100%);
  overflow-wrap: anywhere;
  word-break: break-word;
`;

const UserText = styled.div`
  font-size: var(--text-label);
  line-height: 1.6;
  color: var(--foreground);
  white-space: pre-wrap;
`;

/* Assistant content reads like a document, not a bubble. */
const AssistantDoc = styled.div`
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
`;

const AssistantLabel = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: var(--text-small);
  font-weight: 650;
  color: var(--foreground);
`;

const AssistantAvatar = styled.span`
  width: 20px;
  height: 20px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0;
  color: var(--accent-soft);
  background: var(--surface-elevated);
`;

const BubbleImage = styled.img`
  display: block;
  max-width: 100%;
  max-height: 220px;
  width: auto;
  border-radius: var(--radius-sm);
  margin-top: 8px;
`;

const DocumentChip = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  background: var(--surface-elevated);
  border: 1px solid var(--border);
  border-radius: 6px;
  font-size: var(--text-small);
  color: var(--foreground-muted);
  margin-top: 8px;
`;

const WaveformBars = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-top: 8px;
  height: 16px;
  div {
    width: 2px;
    background: var(--primary-hex);
    border-radius: 2px;
    animation: ${Waveform} 1s ease-in-out infinite;
  }
  div:nth-child(2) { animation-delay: 0.1s; }
  div:nth-child(3) { animation-delay: 0.2s; }
  div:nth-child(4) { animation-delay: 0.3s; }
`;

const TypingIndicator = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 8px 0;
  span {
    width: 5px;
    height: 5px;
    background: rgba(var(--primary-rgb), 0.5);
    border-radius: 50%;
    animation: ${typing} 1.4s infinite ease-in-out both;
  }
  span:nth-child(1) { animation-delay: -0.32s; }
  span:nth-child(2) { animation-delay: -0.16s; }
`;

const StopButton = styled.button`
  min-height: 38px;
  padding: 0 14px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  color: var(--foreground);
  font-size: var(--text-small);
  font-weight: 650;
  cursor: pointer;
  &:hover { background: var(--surface-elevated); }
`;

const HistoryButton = styled.button`
  align-self: center;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--foreground-muted);
  border-radius: var(--radius-sm);
  padding: 6px 14px;
  font-size: var(--text-small);
  cursor: pointer;
  margin-bottom: 8px;
  transition: all 0.2s;
  &:hover { background: rgba(var(--primary-rgb), 0.06); color: var(--primary-hex); }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
`;

const Composer = styled.div`
  flex-shrink: 0;
  padding: 6px clamp(12px, 4vw, 32px) max(14px, env(safe-area-inset-bottom));
  width: 100%;
`;

const ComposerColumn = styled.div`
  width: min(100%, ${CONTENT_MAX});
  margin: 0 auto;
`;

// Voice Runtime 3.0 — persistent compact voice status. Visible even when the
// VoiceDock is closed: shows Speaking activity and, crucially, the
// "Enable voice" action when the AudioContext is blocked by autoplay policy
// (previously a silent failure for chat-only users). Non-blocking,
// no focus steal, never overlays the composer.
const VoiceStatusRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px 6px;
  font-size: var(--text-small);
  color: var(--foreground-subtle);
`;

const VoiceStatusDot = styled.span`
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${({ $color }) => $color || 'var(--foreground-subtle)'};
`;

const EnableVoiceButton = styled.button`
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(var(--warning-rgb), 0.4);
  background: rgba(var(--warning-rgb), 0.08);
  color: var(--warning);
  font-size: var(--text-small);
  font-weight: 600;
  cursor: pointer;
  &:hover { background: rgba(var(--warning-rgb), 0.14); }
`;

const ComposerInner = styled.form`
  display: grid;
  gap: 7px;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  padding: 8px;
  &:has(textarea:focus) { outline: 2px solid var(--focus-ring); outline-offset: -1px; }
`;

const ComposerActions = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  justify-content: flex-start;
`;

const ComposerSend = styled(UiButton)`
  box-shadow: none;
  margin-inline-start: auto;
  min-height: 38px;
`;

const ComposerStop = styled(StopButton)`
  margin-inline-start: auto;
`;

const AttachmentControl = styled.div`
  position: relative;
`;

const COMPOSER_SQUARE = { width: 38, height: 38, padding: 0 };

const AttachMenu = styled.div`
  position: absolute;
  bottom: calc(100% + 10px);
  left: 0;
  background: var(--surface-overlay);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  padding: 6px;
  box-shadow: var(--shadow-lg);
  min-width: 200px;
  z-index: 10;
`;

const AttachOption = styled.button`
  width: 100%;
  text-align: left;
  padding: 9px 12px;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: var(--foreground);
  font-size: var(--text-small);
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 10px;
  transition: background 0.15s;
  &:hover { background: var(--surface-elevated); }
`;

const AttachOptionHint = styled.span`
  margin-left: auto;
  font-size: var(--text-small);
  color: var(--foreground-subtle);
`;

const AttachMenuDivider = styled.div`
  height: 1px;
  background: var(--surface-elevated);
  margin: 5px 8px;
`;

const TextInput = styled.textarea`
  width: 100%;
  min-width: 0;
  background: transparent;
  border: none;
  color: var(--foreground);
  font-size: 16px;
  line-height: 1.55;
  resize: none;
  outline: none;
  min-height: 36px;
  max-height: 140px;
  padding: 5px 7px;
  font-family: inherit;
  &::placeholder { color: var(--foreground-subtle); }
`;

const PreviewRow = styled.div`
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  padding: 0 4px 8px;
`;

const PreviewItem = styled.div`
  position: relative;
  display: inline-flex;
`;

const PreviewImg = styled.img`
  max-height: 48px;
  border-radius: 6px;
  border: 1px solid var(--border);
`;

const RemovePreview = styled.button`
  position: absolute;
  top: -4px;
  right: -4px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: none;
  background: rgba(var(--destructive-rgb), 0.85);
  color: var(--foreground);
  font-size: 9px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
`;

const EmptyState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 14px;
  padding: 20px;
  max-width: 560px;
`;

const EmptyTitle = styled.h2`
  margin: 0;
  font-size: clamp(24px, 3.2vw, 34px);
  color: var(--foreground);
  font-weight: 700;
  letter-spacing: -0.025em;
`;

const EmptySub = styled.p`
  margin: 0;
  font-size: var(--text-label);
  color: var(--foreground-subtle);
  max-width: 440px;
  line-height: 1.65;
`;

const SuggestionGrid = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 6px;
  max-width: 520px;
`;

const SuggestionChip = styled.button`
  padding: 9px 15px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-elevated);
  color: var(--foreground-muted);
  font-size: var(--text-small);
  cursor: pointer;
  transition: all 0.15s;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  &:hover {
    border-color: rgba(var(--primary-rgb), 0.3);
    background: rgba(var(--primary-rgb), 0.06);
    color: var(--foreground);
  }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
`;

const PresenceBar = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 4px;
  margin: 0 auto 8px;
  max-width: ${CONTENT_MAX};
  width: 100%;
  font-size: var(--text-small);
  color: var(--foreground-muted);
`;

const PresenceDot = styled.span`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${({ $status }) => ($status === 'Completed' ? 'var(--success)' : $status === 'Failed' ? 'var(--destructive)' : 'var(--primary-hex)')};
`;

// Slice 4D: stack of inline conversation cards for approvals awaiting user
// decision. Rendered beside the message flow — never modal, never blocking.
const ApprovalStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 2px;
`;

const SUGGESTIONS = [
  { label: 'Research a topic', prompt: 'How can I research a topic and check the sources?' },
  { label: 'Draft a plan', prompt: 'Help me draft a practical plan. Ask me what I want to accomplish first.' },
  { label: 'Summarize a document', attach: true },
];

const ChatMessage = memo(({ msg, isSpeaking, isLast }) => {
  const text = String(msg.text || '');

  if (msg.sender === 'user') {
    return (
      <MessageRow $role="user" data-message-id={msg.id ? String(msg.id) : undefined}>
        <UserBubble>
          <UserText>{text}</UserText>
          {msg.turnStatus && <small role="status" style={{ color: 'var(--foreground-subtle)' }}>{msg.turnStatus === 'pending' ? 'Pending — awaiting response' : msg.turnStatus === 'completed' ? 'Completed' : msg.turnStatus === 'cancelled' ? 'Stopped' : 'Failed — response did not complete successfully'}</small>}
          {msg.image && <BubbleImage src={msg.image} alt="Upload" />}
          {msg.documentName && <DocumentChip><Icon name="document" /> {msg.documentName}</DocumentChip>}
        </UserBubble>
      </MessageRow>
    );
  }

  return (
    <MessageRow $role="assistant" data-message-id={msg.id ? String(msg.id) : undefined}>
      <AssistantDoc>
        <AssistantLabel>
          <AssistantAvatar aria-hidden="true">A</AssistantAvatar>
          ARC-AI
        </AssistantLabel>
        <ToolCallList calls={msg.toolCalls} />
        <MarkdownRenderer content={text} isStreaming={Boolean(msg.isStreaming)} />
        {(msg.isStreaming || (isSpeaking && isLast)) && (
          <WaveformBars><div /><div /><div /><div /></WaveformBars>
        )}
      </AssistantDoc>
    </MessageRow>
  );
});

ChatMessage.displayName = 'ChatMessage';

const ChatInterface = ({ onOpenVoice, onOpenVision, onOpenTools, seedText }) => {
  const { messages: storedMessages, transcriptConversationId, transcriptScope, replaceMessages, prependMessages: prependStoreMessages, clearMessages, isProcessing, isStreaming, isSpeaking, getLiveVisionFrame } = useChat();
  const { interruptStream, sendCommand, socket, isConnected, connectionState } = useSocket();
  const { activeExecution, presence, cancelActiveExecution } = useExecution();
  const { approvals, now, resolveApproval } = useApprovals();
  const { activeConversationId, activeConversationRevision, switchConversation, fetchConversations, fetchConversationMessages, updateConversationTitle, ensureConversationReady, isFirstMessageSendingRef, focusedMessageId } = useConversation();
  const { activeWorkspaceId } = useWorkspace();
  const messages = transcriptConversationId === activeConversationId ? storedMessages : [];
  const activeConversationRef = useRef(activeConversationId);
  activeConversationRef.current = activeConversationId;

  const [inputText, setInputText] = useState('');
  const [selectedImage, setSelectedImage] = useState(null);
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  // Cursor-history UI state: whether an older page exists + older-page fetch
  // in flight. Pagination bookkeeping itself (oldestId/hasMore/total) lives
  // in the HistoryLoader; this mirrors only what rendering needs.
  const [historyMeta, setHistoryMeta] = useState({ hasMore: false, loadingOlder: false });
  const [prependKey, setPrependKey] = useState(0);
  // Bumped when a streaming-deferred history load must re-run after settle.
  const [historyRefreshTick, setHistoryRefreshTick] = useState(0);

  const messageEndRef = useRef(null);
  const messageAreaRef = useRef(null);
  const historyScrollRef = useRef(null);
  const shouldAutoScrollRef = useRef(true);
  const loadedWorkspaceCountRef = useRef(0);
  const messageLoadSeqRef = useRef(0);
  // Stage 2 cursor history: stable loader (bookkeeping only, no cache) plus
  // mirrors consulted by async callbacks so they never close over stale state.
  const loaderRef = useRef(null);
  const fetchMessagesRef = useRef(fetchConversationMessages);
  const messagesRef = useRef(messages);
  const streamingRef = useRef(false);
  const historyStaleRef = useRef(false);
  const staleConvRef = useRef(null);
  if (!loaderRef.current) {
    loaderRef.current = new HistoryLoader((conversationId, opts) =>
      fetchMessagesRef.current(conversationId, opts)
    );
  }
  const textareaRef = useRef(null);
  const imageInputRef = useRef(null);
  const docInputRef = useRef(null);

  const composer = getComposerState({
    isConnected, connectionState, isProcessing, isStreaming, isSpeaking,
    hasDraft: inputText.trim() || selectedImage || selectedDocument,
  });
  const isBusy = composer.canStop;
  const canStop = composer.canStop;

  const handleCancel = () => { cancelActiveExecution?.(); interruptStream(); };

  // Voice Runtime 3.0 blocked-voice signal. The socket layer dispatches
  // `arc:voice-blocked` whenever streaming audio cannot play (autoplay
  // policy). This row is the always-visible recourse — no silent failure.
  const [voiceBlocked, setVoiceBlocked] = useState(false);
  useEffect(() => {
    const onBlocked = (event) => setVoiceBlocked(Boolean(event?.detail?.blocked));
    try { window.addEventListener('arc:voice-blocked', onBlocked); } catch { /* ignore */ }
    return () => { try { window.removeEventListener('arc:voice-blocked', onBlocked); } catch { /* ignore */ } };
  }, []);
  const handleEnableVoice = async () => {
    try {
      const ok = await getSharedVoiceEngine()?.ensureFromGesture?.();
      setVoiceBlocked(!ok);
    } catch {
      setVoiceBlocked(true);
    }
  };

  useEffect(() => {
    if (!socket) return;
    const onCreated = (data) => {
      if (data?.conversationId) {
        if (data?.workspaceId && activeWorkspaceId && String(data.workspaceId) !== String(activeWorkspaceId)) return;
        if (!isFirstMessageSendingRef.current || transcriptScope.conversationId !== null) return;
        switchConversation(data.conversationId, { adopt: true });
        fetchConversations().catch(() => {});
      }
    };
    socket.on('ai:conversation:created', onCreated);
    return () => socket.off('ai:conversation:created', onCreated);
  }, [socket, switchConversation, fetchConversations, activeWorkspaceId]);

  useEffect(() => {
    if (!socket) return;
    const onTitle = (data) => {
      if (!data?.conversationId || !data?.title) return;
      if (data?.workspaceId && activeWorkspaceId && String(data.workspaceId) !== String(activeWorkspaceId)) return;
      updateConversationTitle(data.conversationId, data.title, data.workspaceId || null);
    };
    socket.on('ai:conversation:title', onTitle);
    return () => socket.off('ai:conversation:title', onTitle);
  }, [socket, updateConversationTitle, activeWorkspaceId]);

  // Realtime sync Phase B ([planning 05]): fold fan-out records for the OPEN
  // thread into the live transcript (dedupe/replace by canonical `_id`).
  // Records for other threads are ignored — the sidebar already refreshes on
  // title/workspace events; unread previews are a later phase.
  const mergeServerMessage = useChat().mergeServerMessage;
  useEffect(() => {
    if (!socket) return;
    const onAppended = (data) => {
      const convId = data && data.conversationId ? String(data.conversationId) : null;
      const message = data && data.message ? data.message : null;
      if (!convId || !message || !message._id) return;
      if (convId !== String(transcriptScope.conversationId || '')) return;
      try {
        mergeServerMessage({
          _id: message._id,
          role: message.role,
          turnStatus: message.turnStatus,
          content: message.content,
          attachments: message.attachments,
          toolCalls: message.toolCalls,
          interrupted: message.interrupted,
          streaming: message.streaming,
          createdAt: message.createdAt,
        });
      } catch { /* fan-out reconciliation must never crash the chat */ }
    };
    socket.on('conversation.message.appended', onAppended);
    return () => socket.off('conversation.message.appended', onAppended);
  }, [socket, activeConversationId, mergeServerMessage]);

  // Origin-device finalize: the durable assistant record (including
  // `toolCalls`) for the turn THIS device just streamed. Fan-out excludes the
  // sending socket, so without this the sender would only see tool cards after
  // a reload. Settle the streamed bubble first, then fold the canonical record
  // into it so it gains the server id + tool calls.
  const finishBotStream = useChat().finishBotStream;
  useEffect(() => {
    if (!socket) return;
    const onFinalized = (data) => {
      const convId = data && data.conversationId ? String(data.conversationId) : null;
      const message = data && data.message ? data.message : null;
      if (!convId || !message || !message._id) return;
      if (convId !== String(transcriptScope.conversationId || '')) return;
      try {
        finishBotStream();
        mergeServerMessage({
          _id: message._id,
          role: message.role,
          turnStatus: message.turnStatus,
          content: message.content,
          attachments: message.attachments,
          toolCalls: message.toolCalls,
          interrupted: message.interrupted,
          streaming: message.streaming,
          createdAt: message.createdAt,
        }, { foldLocalAssistant: true });
      } catch { /* finalize folding must never crash the chat */ }
    };
    socket.on('ai:assistant:finalized', onFinalized);
    return () => socket.off('ai:assistant:finalized', onFinalized);
  }, [socket, activeConversationId, mergeServerMessage, finishBotStream]);

  // Turn receipt (Phase C): adopt the durable conversation id when the turn
  // created a new thread, and bind the optimistic bubble to its server `_id`
  // so history refetches/fan-out echoes dedupe instead of duplicating.
  const stampMessageTurn = useChat().stampMessageTurn;
  useEffect(() => {
    const onReceipt = (event) => {
      const detail = event?.detail || {};
      try {
        if (!transcriptScope.ownsTurn(detail.clientTurnId)) return;
        if (detail.clientTurnId && detail.userMessageId && detail.accepted) {
          stampMessageTurn(detail.clientTurnId, detail.userMessageId);
        }
        if (detail.conversationId && String(detail.conversationId) !== String(activeConversationId || '')) {
          switchConversation(detail.conversationId, { adopt: true });
          fetchConversations().catch(() => {});
        }
      } catch { /* receipts are additive bookkeeping */ }
    };
    window.addEventListener('arc:turn-receipt', onReceipt);
    return () => window.removeEventListener('arc:turn-receipt', onReceipt);
  }, [stampMessageTurn, activeConversationId, switchConversation, fetchConversations]);

  // Bug B-14: search hits set focusedMessageId; this is its consumer — jump
  // the thread window to the hit and flash it. Cleared by switchConversation.
  useEffect(() => {
    if (!focusedMessageId) return;
    const t = setTimeout(() => {
      try {
        const row = messageAreaRef.current?.querySelector?.(
          `[data-message-id="${String(focusedMessageId)}"]`
        );
        if (!row) return;
        row.scrollIntoView({ block: 'center', behavior: 'smooth' });
        row.classList.add('message-focused');
        setTimeout(() => row.classList.remove('message-focused'), 2400);
      } catch { /* focus is cosmetic */ }
    }, 120);
    return () => clearTimeout(t);
  }, [focusedMessageId, activeConversationId]);

  // Keep async-history mirrors current (assigned during render — refs only).
  fetchMessagesRef.current = fetchConversationMessages;
  messagesRef.current = messages;
  streamingRef.current = transcriptScope.acceptsStream() && (isProcessing || isStreaming);

  useEffect(() => {
    const loader = loaderRef.current;
    const seq = messageLoadSeqRef.current + 1;
    messageLoadSeqRef.current = seq;
    let cancelled = false;
    const controller = new AbortController();
    const isStale = () => cancelled || seq !== messageLoadSeqRef.current || activeConversationRef.current !== activeConversationId;
    const isAbort = (e) => e?.name === 'AbortError' || e?.code === 'STALE';

    const load = async () => {
      if (!activeConversationId) {
        loader.reset();
        historyStaleRef.current = false;
        staleConvRef.current = null;
        if (activeWorkspaceId) loadedWorkspaceCountRef.current += 1;
        if (loadedWorkspaceCountRef.current > 1) clearMessages();
        setHistoryMeta({ hasMore: false, loadingOlder: false });
        return;
      }
      if (isFirstMessageSendingRef?.current) { isFirstMessageSendingRef.current = false; return; }
      // A new latest-page load supersedes any in-flight older-page fetch.
      loader.abort();
      try {
        const res = await loader.loadLatest(activeConversationId, { signal: controller.signal });
        if (isStale()) return;
        // STREAMING SAFETY: never replace history while the active
        // conversation is streaming. Defer until the stream settles; the
        // refresh effect below re-runs this load then.
        if (streamingRef.current) {
          historyStaleRef.current = true;
          staleConvRef.current = activeConversationId;
          // New conversation with unknown history: hide Load More until
          // the deferred load completes (also clears any stuck spinner).
          setHistoryMeta({ hasMore: false, loadingOlder: false });
          return;
        }
        historyStaleRef.current = false;
        // Server history is authoritative: render every returned message.
        // No filtering on streaming/interrupted/state/partial — see Stage 0.
        shouldAutoScrollRef.current = true;
        replaceMessages(reconcileLatest(res.messages, messagesRef.current));
        setHistoryMeta({ hasMore: res.hasMore, loadingOlder: false });
      } catch (e) {
        if (!isStale() && !isAbort(e)) {
          console.error('Failed loading messages:', e);
          setHistoryMeta({ hasMore: false, loadingOlder: false });
        }
      }
    };
    load();
    return () => { cancelled = true; controller.abort(); };
  }, [activeConversationId, activeConversationRevision, historyRefreshTick, fetchConversationMessages, replaceMessages, clearMessages]);

  // Deferred-refresh: a history load skipped for active streaming re-runs
  // once the stream settles (same conversation still active). The tick
  // re-fires the load effect above, which consumes the stale flag itself.
  useEffect(() => {
    if (isProcessing || isStreaming || !historyStaleRef.current) return;
    if (!activeConversationId || staleConvRef.current !== activeConversationId) return;
    setHistoryRefreshTick((t) => t + 1);
  }, [isProcessing, isStreaming, activeConversationId]);

  const isNearBottom = (el) => {
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight <= 80;
  };

  const handleScroll = () => {
    shouldAutoScrollRef.current = isNearBottom(messageAreaRef.current);
  };

  useLayoutEffect(() => {
    const el = messageAreaRef.current;
    const snap = historyScrollRef.current;
    if (el && snap) {
      el.scrollTop = snap.scrollTop + (el.scrollHeight - snap.scrollHeight);
      historyScrollRef.current = null;
    }
  }, [prependKey, messages]);

  const handleLoadMore = async () => {
    const loader = loaderRef.current;
    if (!loader || historyMeta.loadingOlder || !historyMeta.hasMore) return;
    // Never prepend older history mid-stream: the live tail is append-only
    // and a prepend racing it risks misattribution. The button stays
    // available once the stream settles.
    if (streamingRef.current) return;
    const el = messageAreaRef.current;
    if (el) historyScrollRef.current = { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight };
    setHistoryMeta((m) => ({ ...m, loadingOlder: true }));
    const seq = messageLoadSeqRef.current + 1;
    messageLoadSeqRef.current = seq;
    const conversationId = activeConversationId;
    const isStale = () => seq !== messageLoadSeqRef.current || activeConversationRef.current !== conversationId;
    try {
      const res = await loader.loadOlder(messagesRef.current);
      if (isStale()) {
        // Superseded (e.g. conversation switched): the newer load owns
        // historyMeta — just release our spinner if it is still ours.
        return;
      }
      if (res.messages.length > 0) {
        prependStoreMessages(res.messages);
        setPrependKey((k) => k + 1);
      } else {
        historyScrollRef.current = null;
      }
      setHistoryMeta({ hasMore: res.hasMore, loadingOlder: false });
    } catch (e) {
      historyScrollRef.current = null;
      if (e?.code === 'NO_MORE') {
        setHistoryMeta({ hasMore: false, loadingOlder: false });
      } else if (e?.name === 'AbortError' || e?.code === 'STALE') {
        if (!isStale()) setHistoryMeta((m) => ({ ...m, loadingOlder: false }));
      } else {
        console.error('Failed loading older messages:', e);
        if (!isStale()) setHistoryMeta((m) => ({ ...m, loadingOlder: false }));
      }
    }
  };

  useLayoutEffect(() => {
    if (!shouldAutoScrollRef.current) return;
    messageAreaRef.current?.scrollTo({ top: messageAreaRef.current.scrollHeight, behavior: isBusy ? 'auto' : 'smooth' });
  }, [messages, isProcessing, isSpeaking, isBusy]);

  useEffect(() => {
    const handler = (e) => {
      // Space still stops from the transcript, while a focused control
      // (including a tool disclosure) keeps its native keyboard action.
      if (e.target?.closest?.('input, textarea, button, summary, a[href], select, [role="button"], [contenteditable="true"]')) return;
      if (e.code === 'Space' && canStop) { e.preventDefault(); e.stopPropagation(); handleCancel(); }
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [canStop, interruptStream]);

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width, h = img.height;
        if (w > 800) { h *= 800 / w; w = 800; }
        if (h > 800) { w *= 800 / h; h = 800; }
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        setSelectedImage({ file: URL.createObjectURL(file), base64: canvas.toDataURL('image/jpeg', 0.7).split(',')[1] });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = null;
    setShowAttachMenu(false);
  };

  const handleDocUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setSelectedDocument({ name: file.name, type: file.type, base64: reader.result.split(',')[1] });
    };
    reader.readAsDataURL(file);
    e.target.value = null;
    setShowAttachMenu(false);
  };

  const sendText = async (rawText) => {
    const text = String(rawText || '').trim();
    if ((!text && !selectedImage && !selectedDocument) || isBusy || !isConnected) return;
    const img = selectedImage?.base64 || null;
    const frame = img ? null : getLiveVisionFrame();
    const cid = await ensureConversationReady?.('New Conversation');
    sendCommand(text, img || frame, selectedDocument, cid || activeConversationId);
    setInputText('');
    setSelectedImage(null);
    setSelectedDocument(null);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  const handleSubmit = (e) => {
    e?.preventDefault();
    sendText(inputText);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleTextareaInput = (e) => {
    setInputText(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px';
  };

  const isEmpty = messages.length === 0;

  // External seed (e.g. ToolsPanel "Try it"): fill composer, focus, don't auto-send.
  const lastSeedNonce = useRef(0);
  useEffect(() => {
    if (!seedText || seedText.nonce === lastSeedNonce.current) return;
    lastSeedNonce.current = seedText.nonce;
    if (typeof seedText.text === 'string') {
      setInputText(seedText.text);
      const ta = textareaRef.current;
      if (ta) {
        ta.style.height = 'auto';
        ta.style.height = Math.min(ta.scrollHeight, 140) + 'px';
        ta.focus();
      }
    }
  }, [seedText]);

  return (
    <ChatWrapper>
      <MessageArea ref={messageAreaRef} onScroll={handleScroll} $empty={isEmpty}>
        {historyMeta.hasMore && (
          <HistoryButton onClick={handleLoadMore} disabled={historyMeta.loadingOlder}>
            {historyMeta.loadingOlder ? 'Loading…' : 'Load older messages'}
          </HistoryButton>
        )}

        {!activeExecution?.scheduledJob && ['PLANNED', 'RUNNING'].includes(activeExecution?.status) && (
          <PresenceBar role="status">
            <PresenceDot $status={presence} />
            <span>{presence}</span>
            <span style={{ opacity: 0.6 }}>· {activeExecution.title || 'Execution'}</span>
          </PresenceBar>
        )}

        {isEmpty ? (
          <EmptyState>
            <EmptyTitle>What can I help with?</EmptyTitle>
            <EmptySub>Start with a question or choose a task.</EmptySub>
            <SuggestionGrid>
              {SUGGESTIONS.map(s => (
                <SuggestionChip
                  key={s.label}
                  type="button"
                  disabled={isBusy || (!isConnected && !s.attach)}
                  onClick={() => s.attach ? docInputRef.current?.click() : sendText(s.prompt)}
                >
                  {s.label}
                </SuggestionChip>
              ))}
            </SuggestionGrid>
          </EmptyState>
        ) : (
          messages.map((msg, i) => (
            <ChatMessage
              key={msg?.id != null ? `msg-${msg.id}` : `live-${i}`}
              msg={msg}
              isSpeaking={isSpeaking}
              isLast={i === messages.length - 1}
            />
          ))
        )}

        {composer.activity && isProcessing && (messages.length === 0 || messages[messages.length - 1].sender !== 'ai') && (
          <MessageRow $role="assistant">
            <AssistantDoc>
              <AssistantLabel>
                <AssistantAvatar aria-hidden="true">A</AssistantAvatar>
                ARC-AI
              </AssistantLabel>
              <TypingIndicator><span /><span /><span /></TypingIndicator>
            </AssistantDoc>
          </MessageRow>
        )}

        {approvals.length > 0 && (
          <MessageRow $role="assistant">
            <AssistantDoc>
              {approvals.length > 1 && (
                <AssistantLabel>
                  <AssistantAvatar aria-hidden="true">A</AssistantAvatar>
                  {approvals.length} permission requests waiting
                </AssistantLabel>
              )}
              <ApprovalStack>
                {approvals.map((approval) => (
                  <ApprovalCard
                    key={approval.approvalId}
                    approval={approval}
                    now={now}
                    onResolve={resolveApproval}
                  />
                ))}
              </ApprovalStack>
            </AssistantDoc>
          </MessageRow>
        )}

        <div ref={messageEndRef} />
      </MessageArea>

      <Composer>
        <ComposerColumn>
          {(selectedImage || selectedDocument) && (
            <PreviewRow>
              {selectedImage && (
                <PreviewItem>
                  <RemovePreview type="button" aria-label="Remove image" onClick={() => setSelectedImage(null)}>×</RemovePreview>
                  <PreviewImg src={selectedImage.file} alt="Preview" />
                </PreviewItem>
              )}
              {selectedDocument && (
                <PreviewItem>
                  <RemovePreview type="button" aria-label="Remove document" onClick={() => setSelectedDocument(null)}>×</RemovePreview>
                  <DocumentChip style={{ margin: 0 }}><Icon name="document" /> {selectedDocument.name}</DocumentChip>
                </PreviewItem>
              )}
            </PreviewRow>
          )}

          {(voiceBlocked || isSpeaking) && (
            <VoiceStatusRow role="status" aria-live="polite">
              {voiceBlocked ? (
                <>
                  <VoiceStatusDot $color="var(--warning)" />
                  <span>Voice playback is blocked by the browser.</span>
                  <EnableVoiceButton type="button" onClick={handleEnableVoice}>
                    🔊 Enable voice
                  </EnableVoiceButton>
                </>
              ) : (
                <>
                  <VoiceStatusDot $color="var(--violet)" />
                  <span>ARC speaking…</span>
                </>
              )}
            </VoiceStatusRow>
          )}

          {(composer.activity || !isConnected) && (
            <VoiceStatusRow role="status">
              {composer.activity || (composer.connection === 'Offline' ? 'Offline. You can keep drafting.' : 'Connecting…')}
            </VoiceStatusRow>
          )}
          <ComposerInner onSubmit={handleSubmit}>
            <TextInput
              ref={textareaRef}
              rows={1}
              placeholder="Message ARC-AI"
              value={inputText}
              onChange={handleTextareaInput}
              onKeyDown={handleKeyDown}
              disabled={!composer.canEdit}
              aria-label="Message input"
            />

            <ComposerActions>
              <AttachmentControl>
                <UiButton variant="ghost" size="sm" style={COMPOSER_SQUARE} type="button" onClick={() => setShowAttachMenu(p => !p)} aria-label="Attachments and tools" aria-expanded={showAttachMenu} title="Attachments and tools">
                  <Icon name="plus" size={18} />
                </UiButton>
                {showAttachMenu && (
                  <AttachMenu>
                    <AttachOption type="button" onClick={() => { imageInputRef.current?.click(); }}>
                      <Icon name="image" /> Upload image
                    </AttachOption>
                    <AttachOption type="button" onClick={() => { docInputRef.current?.click(); }}>
                      <Icon name="document" /> Upload document
                    </AttachOption>
                    <AttachMenuDivider />
                    <AttachOption type="button" onClick={() => { setShowAttachMenu(false); onOpenVision?.(); }}>
                      <Icon name="camera" /> Camera / Vision
                      <AttachOptionHint>live</AttachOptionHint>
                    </AttachOption>
                    <AttachOption type="button" onClick={() => { setShowAttachMenu(false); onOpenVoice?.(); }}>
                      <Icon name="mic" /> Voice mode
                    </AttachOption>
                    <AttachOption type="button" onClick={() => { setShowAttachMenu(false); onOpenTools?.(); }}>
                      <Icon name="tools" /> Browse tools
                    </AttachOption>
                  </AttachMenu>
                )}
              </AttachmentControl>
              <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageUpload} style={{ display: 'none' }} />
              <input ref={docInputRef} type="file" accept=".txt,.csv,.md,.json,.pdf" onChange={handleDocUpload} style={{ display: 'none' }} />

              <UiButton variant="ghost" size="sm" style={COMPOSER_SQUARE} type="button" onClick={() => onOpenVoice?.()} aria-label="Voice mode" title="Voice mode">
                <Icon name="mic" />
              </UiButton>

              {canStop ? (
                <ComposerStop type="button" onClick={handleCancel} title="Space to stop">
                  {isSpeaking ? 'Stop speaking' : 'Stop'}
                </ComposerStop>
              ) : (
                <ComposerSend type="submit" size="sm" disabled={!composer.canSend} aria-label="Send message">
                  Send
                </ComposerSend>
              )}
            </ComposerActions>
          </ComposerInner>
        </ComposerColumn>
      </Composer>
    </ChatWrapper>
  );
};

export default ChatInterface;
