import React, { createContext, useState, useContext, useCallback, useEffect } from 'react';
import { SocketContext } from './SocketContext';
import { useWorkspace } from './WorkspaceContext';
import { useChat } from './ChatContext';
import { API_URL } from '../config';

// Helper for authenticated fetch requests
const authFetch = async (url, options = {}) => {
  return fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
};

const ConversationContext = createContext();

export const useConversation = () => {
  const ctx = useContext(ConversationContext);
  if (!ctx) throw new Error('useConversation must be used inside ConversationProvider');
  return ctx;
};

export const ConversationProvider = ({ children }) => {
  const { activateConversation, clearMessages } = useChat();
  const { socket, authInfo } = useContext(SocketContext) || {};
  const { activeWorkspaceId, workspaceRevision } = useWorkspace();
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [activeConversationRevision, setActiveConversationRevision] = useState(0);
  const [focusedMessageId, setFocusedMessageId] = useState(null);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [conversationError, setConversationError] = useState(null);
  const activeConversationIdRef = React.useRef(null);
  const isFirstMessageSendingRef = React.useRef(false);
  const listRequestRef = React.useRef(0);
  const scopeKey = `${authInfo?.userId || ''}:${activeWorkspaceId || ''}:${workspaceRevision || 0}`;
  const scopeRef = React.useRef(scopeKey);
  scopeRef.current = scopeKey;

  const getWorkspaceParam = useCallback((workspaceId = activeWorkspaceId) => {
    if (!workspaceId) return '';
    return `workspaceId=${encodeURIComponent(workspaceId)}`;
  }, [activeWorkspaceId]);

  // Fetch conversations from API
  const fetchConversations = useCallback(async () => {
    const request = ++listRequestRef.current;
    const scope = scopeKey;
    const current = () => request === listRequestRef.current && scope === scopeRef.current;
    setLoadingConversations(true);
    setConversationError(null);
    try {
      const workspaceQuery = getWorkspaceParam();
      const response = await authFetch(`${API_URL}/api/conversations${workspaceQuery ? `?${workspaceQuery}` : ''}`);
      if (!response.ok) throw new Error('Failed to fetch conversations');
      const data = await response.json();
      if (!current()) return;
      setConversations(prev => (Array.isArray(data) ? data : []).map(conv => {
        const existing = prev.find(item => item._id === conv._id);
        return existing && (existing.titleRevision || 0) > (conv.titleRevision || 0)
          ? { ...conv, title: existing.title, titleRevision: existing.titleRevision } : conv;
      }));
      if (!activeConversationIdRef.current && Array.isArray(data) && data.length > 0) {
        activateConversation(data[0]._id);
        setActiveConversationId(data[0]._id);
        activeConversationIdRef.current = data[0]._id;
      }
    } catch (err) {
      if (!current()) return;
      console.error('Error fetching conversations:', err);
      setConversationError(err.message);
    } finally {
      if (current()) setLoadingConversations(false);
    }
  }, [getWorkspaceParam, scopeKey, activateConversation]);

  // Create new conversation
  const createNewConversation = useCallback(async (title = 'New Conversation') => {
    // Clear the visible transcript BEFORE the network round-trip. Both New
    // Chat entry points used to show the old thread until the POST resolved.
    // The transcript scope also advances here, so late history/stream events
    // from the previous thread can no longer land in the new one.
    const previousId = activeConversationIdRef.current;
    clearMessages();
    activateConversation(null);
    setActiveConversationId(null);
    activeConversationIdRef.current = null;
    try {
      const response = await authFetch(`${API_URL}/api/conversations`, {
        method: 'POST',
        body: JSON.stringify({ title, workspaceId: activeWorkspaceId })
      });
      if (!response.ok) throw new Error('Failed to create conversation');
      const newConv = await response.json();
      setConversations((prev) => [newConv, ...prev.filter((conv) => conv._id !== newConv._id)]);
      isFirstMessageSendingRef.current = false;
      setFocusedMessageId(null);
      activateConversation(newConv._id);
      setActiveConversationId(newConv._id);
      activeConversationIdRef.current = newConv._id;
      setActiveConversationRevision((value) => value + 1);
      return newConv;
    } catch (err) {
      // Creation failed: restore the previous thread instead of leaving the
      // user on a silently empty screen.
      if (previousId) {
        activateConversation(previousId);
        setActiveConversationId(previousId);
        activeConversationIdRef.current = previousId;
        setActiveConversationRevision((value) => value + 1);
      }
      console.error('Error creating conversation:', err);
      setConversationError(err.message);
      throw err;
    }
  }, [activeWorkspaceId, activateConversation, clearMessages]);

  const ensureConversationReady = useCallback(async () => {
    if (activeConversationId) {
      return activeConversationId;
    }

    // Do not make a first user message wait on a separate REST request. The
    // socket runtime creates the conversation with that message and emits
    // ai:conversation:created, which the chat already adopts.
    isFirstMessageSendingRef.current = true;
    return null;
  }, [activeConversationId]);

  // Switch to a conversation
  const switchConversation = useCallback((conversationId, options = {}) => {
    console.log('[ConversationContext] switchConversation', {
      from: activeConversationId,
      to: conversationId
    });
    activateConversation(conversationId, options);
    setActiveConversationId(conversationId);
    activeConversationIdRef.current = conversationId;
    setActiveConversationRevision((value) => value + 1);
    setFocusedMessageId(null);
  }, [activeConversationId, activateConversation]);

  // Update conversation (title, pinned status)
  const updateConversation = useCallback(async (conversationId, updates) => {
    try {
      const response = await authFetch(`${API_URL}/api/conversations/${conversationId}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...updates, workspaceId: activeWorkspaceId })
      });
      if (!response.ok) throw new Error('Failed to update conversation');
      const updated = await response.json();
      setConversations((prev) =>
        prev.map((conv) => (conv._id === conversationId ? updated : conv))
      );
      return updated;
    } catch (err) {
      console.error('Error updating conversation:', err);
      setConversationError(err.message);
      throw err;
    }
  }, [activeWorkspaceId]);

  const searchWorkspace = useCallback(async (query, options = {}) => {
    const normalizedQuery = String(query || '').trim();
    if (!normalizedQuery) {
      return { query: '', items: [], grouped: { conversations: [], messages: [], memories: [] }, stats: { total: 0, conversations: 0, messages: 0, memories: 0 } };
    }

    const controller = options.signal ? null : new AbortController();
    const signal = options.signal || controller?.signal;
    const response = await authFetch(`${API_URL}/api/search?q=${encodeURIComponent(normalizedQuery)}&limit=${Number(options.limit || 10)}${activeWorkspaceId ? `&workspaceId=${encodeURIComponent(activeWorkspaceId)}` : ''}`, {
      signal
    });

    if (!response.ok) throw new Error('Failed to search workspace');
    return response.json();
  }, [activeWorkspaceId]);

  const fetchMemoryDashboard = useCallback(async () => {
    const response = await authFetch(`${API_URL}/api/memory${activeWorkspaceId ? `?workspaceId=${encodeURIComponent(activeWorkspaceId)}` : ''}`);

    if (!response.ok) throw new Error('Failed to load memory dashboard');
    return response.json();
  }, [activeWorkspaceId]);

  const updateMemoryPreferences = useCallback(async (memoryLearningEnabled) => {
    const response = await authFetch(`${API_URL}/api/memory/preferences`, {
      method: 'PATCH',
      body: JSON.stringify({ memoryLearningEnabled, workspaceId: activeWorkspaceId })
    });

    if (!response.ok) throw new Error('Failed to update memory preferences');
    return response.json();
  }, [activeWorkspaceId]);

  const createMemoryFact = useCallback(async (payload) => {
    const response = await authFetch(`${API_URL}/api/memory/facts`, {
      method: 'POST',
      body: JSON.stringify({ ...payload, workspaceId: activeWorkspaceId })
    });

    if (!response.ok) throw new Error('Failed to create memory fact');
    return response.json();
  }, [activeWorkspaceId]);

  const updateMemoryFact = useCallback(async (memoryId, updates) => {
    const response = await authFetch(`${API_URL}/api/memory/facts/${memoryId}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...updates, workspaceId: activeWorkspaceId })
    });

    if (!response.ok) throw new Error('Failed to update memory fact');
    return response.json();
  }, [activeWorkspaceId]);

  const deleteMemoryFact = useCallback(async (memoryId) => {
    const response = await authFetch(`${API_URL}/api/memory/facts/${memoryId}${activeWorkspaceId ? `?workspaceId=${encodeURIComponent(activeWorkspaceId)}` : ''}`, {
      method: 'DELETE'
    });

    if (!response.ok) throw new Error('Failed to delete memory fact');
    return response.json();
  }, [activeWorkspaceId]);

  const updateSemanticMemory = useCallback(async (memoryId, updates) => {
    const response = await authFetch(`${API_URL}/api/memory/semantic/${memoryId}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...updates, workspaceId: activeWorkspaceId })
    });

    if (!response.ok) throw new Error('Failed to update semantic memory');
    return response.json();
  }, [activeWorkspaceId]);

  const deleteSemanticMemory = useCallback(async (memoryId) => {
    const response = await authFetch(`${API_URL}/api/memory/semantic/${memoryId}${activeWorkspaceId ? `?workspaceId=${encodeURIComponent(activeWorkspaceId)}` : ''}`, {
      method: 'DELETE'
    });

    if (!response.ok) throw new Error('Failed to delete semantic memory');
    return response.json();
  }, [activeWorkspaceId]);

  // Delete conversation
  const deleteConversation = useCallback(async (conversationId) => {
    try {
      const response = await authFetch(`${API_URL}/api/conversations/${conversationId}`, {
        method: 'DELETE'
      });
      if (!response.ok) throw new Error('Failed to delete conversation');
      setConversations((prev) => {
        const next = prev.filter((conv) => conv._id !== conversationId);
        if (activeConversationId === conversationId) {
          activateConversation(next.length > 0 ? next[0]._id : null);
          setActiveConversationId(next.length > 0 ? next[0]._id : null);
          activeConversationIdRef.current = next.length > 0 ? next[0]._id : null;
          setActiveConversationRevision((value) => value + 1);
        }
        return next;
      });
    } catch (err) {
      console.error('Error deleting conversation:', err);
      setConversationError(err.message);
      throw err;
    }
  }, [activeConversationId, activeWorkspaceId, activateConversation]);

  // History page fetcher (Stage 2 cursor pagination).
  // Supports { limit, skip, before, signal } and returns the full envelope:
  //   { messages, total, hasMore, page }
  // Cursor path: pass `before` (oldest loaded _id); `skip` is omitted then.
  // Latest-page bootstrap: pass `skip` (anchored from a prior total).
  // Pagination metadata is never hidden — callers own oldestId/hasMore.
  const fetchConversationMessages = useCallback(async (conversationId, options = {}) => {
    if (!conversationId) return { messages: [], total: 0, hasMore: false, page: null };
    const limit = Number(options.limit || 200);
    const params = new URLSearchParams();
    params.set('limit', String(limit));
    if (options.before) {
      params.set('before', String(options.before));
    } else {
      params.set('skip', String(Number(options.skip || 0)));
    }
    if (activeWorkspaceId) params.set('workspaceId', activeWorkspaceId);

    console.log('[ConversationContext] fetchConversationMessages:start', {
      conversationId,
      limit,
      skip: options.before ? undefined : Number(options.skip || 0),
      before: options.before || undefined
    });

    // Single request: the server falls back to the unfiltered ownership lookup
    // when the workspace-scoped lookup misses, so no client second-fetch is needed.
    const response = await authFetch(
      `${API_URL}/api/conversations/${conversationId}/messages?${params.toString()}`,
      { ...(options.signal ? { signal: options.signal } : {}) }
    );

    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      const error = new Error(detail?.error || 'Failed to fetch conversation messages');
      error.status = response.status;
      error.code = detail?.code || null;
      throw error;
    }
    const data = await response.json();

    console.log('[ConversationContext] fetchConversationMessages:done', {
      conversationId,
      count: Array.isArray(data?.messages) ? data.messages.length : 0,
      total: data?.total ?? null,
      hasMore: data?.hasMore ?? null,
      statuses: Array.isArray(data?.messages)
        ? data.messages.map((message) => ({
            role: message?.role,
            interrupted: Boolean(message?.metadata?.interrupted),
            streaming: Boolean(message?.metadata?.streaming),
            partial: Boolean(message?.metadata?.partial),
            state: message?.metadata?.state || null,
            contentLength: String(message?.content || '').length
          }))
        : []
    });
    return {
      messages: Array.isArray(data?.messages) ? data.messages : [],
      total: Number(data?.total ?? 0),
      hasMore: Boolean(data?.hasMore),
      page: data?.page ?? null
    };
  }, [activeWorkspaceId]);

  // Register new conversation from socket event
  const addConversationFromSocket = useCallback((conversation) => {
    if (!conversation?._id) return;
    if (conversation?.workspaceId && activeWorkspaceId && String(conversation.workspaceId) !== String(activeWorkspaceId)) return;
    setConversations((prev) => [conversation, ...prev.filter((conv) => conv._id !== conversation._id)]);
    activateConversation(conversation._id, { adopt: true });
    activeConversationIdRef.current = conversation._id;
    setActiveConversationId(conversation._id);
    setActiveConversationRevision((value) => value + 1);
  }, [activeWorkspaceId, activateConversation]);

  // Update conversation title from auto-generation
  const updateConversationTitle = useCallback((conversationId, title, workspaceId = null, titleRevision = 0) => {
    if (activeWorkspaceId && String(workspaceId || '') !== String(activeWorkspaceId)) return;
    setConversations((prev) =>
      prev.map((conv) =>
        conv._id === conversationId && titleRevision >= (conv.titleRevision || 0) ? { ...conv, title, titleRevision } : conv
      )
    );
  }, [activeWorkspaceId]);

  useEffect(() => {
    if (!socket) return;

    const handleConversationTitle = (data) => {
      if (!data?.conversationId || !data?.title) return;
      updateConversationTitle(data.conversationId, data.title, data.workspaceId || null, data.titleRevision || 0);
      fetchConversations().catch(() => {});
    };

    socket.on('ai:conversation:title', handleConversationTitle);
    const reconnect = () => { void fetchConversations(); };
    socket.on('connect', reconnect);
    return () => {
      socket.off('ai:conversation:title', handleConversationTitle);
      socket.off('connect', reconnect);
    };
  }, [socket, updateConversationTitle, fetchConversations]);

  // Reset and reload whenever the active workspace changes.
  useEffect(() => {
    setConversations([]);
    activateConversation(null);
    setActiveConversationId(null);
    activeConversationIdRef.current = null;
    setFocusedMessageId(null);
    setActiveConversationRevision((value) => value + 1);
    fetchConversations();
  }, [activeWorkspaceId, workspaceRevision, authInfo?.userId]);

  const value = {
    conversations,
    activeConversationId,
    activeConversationRevision,
    focusedMessageId,
    setFocusedMessageId,
    loadingConversations,
    conversationError,
    fetchConversations,
    createNewConversation,
    ensureConversationReady,
    switchConversation,
    updateConversation,
    deleteConversation,
    fetchConversationMessages,
    addConversationFromSocket,
    updateConversationTitle,
    searchWorkspace,
    fetchMemoryDashboard,
    updateMemoryPreferences,
    createMemoryFact,
    updateMemoryFact,
    deleteMemoryFact,
    updateSemanticMemory,
    deleteSemanticMemory,
    isFirstMessageSendingRef
  };

  return (
    <ConversationContext.Provider value={value}>
      {children}
    </ConversationContext.Provider>
  );
};
