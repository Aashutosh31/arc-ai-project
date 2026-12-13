import React, { useEffect, useState } from 'react';
import Icon from '../components/ui/Icon';
import styled from 'styled-components';
import { useSocket } from '../hooks/useSocket';
import { API_URL } from '../config';
import { ConversationProvider, useConversation } from '../contexts/ConversationContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { useExecution } from '../contexts/ExecutionContext';
import { useWorkspaceViewport } from '../hooks/useWorkspaceViewport';
import { Sidebar } from '../components/Sidebar';
import { getComposerState } from '../lib/composerState.js';
import ChatInterface from '../components/ChatInterface.jsx';
import ExecutionPanel from '../components/ExecutionPanel.jsx';
import TaskHistory from '../components/TaskHistory.jsx';
import JobsPanel from '../components/JobsPanel.jsx';
import TestUserAccessModal from '../components/TestUserAccessModal';
import WhatsAppModal from '../components/WhatsAppModal.jsx';
import WhatsAppConnectModal from '../components/WhatsAppConnectModal.jsx';
import WorkspaceMemoryModal from '../components/WorkspaceMemoryModal.jsx';
import CommandPalette from '../components/CommandPalette.jsx';
import VoiceDock from '../components/VoiceDock.jsx';
import MediaPlayer from '../components/MediaPlayer.jsx';
import VisionCard from '../components/VisionCard.jsx';
import ToolsPanel from '../components/ToolsPanel.jsx';
import SettingsModal from '../components/SettingsModal.jsx';
import AccountMenu from '../components/AccountMenu.jsx';

const Page = styled.div`
  min-height: 100vh;
  min-height: 100dvh;
  height: 100vh;
  height: 100dvh;
  background: var(--background-subtle);
  color: var(--foreground);
  display: flex;
  flex-direction: row;
  width: 100%;
  max-width: 100vw;
  overflow: hidden;

  @media (max-width: 999px) {
    flex-direction: column;
  }
`;

const MainContent = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--background);
  color: var(--foreground);
`;

const ChatHeader = styled.header`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 60px;
  padding: 8px clamp(12px, 2.5vw, 28px);
  border-bottom: 1px solid var(--border-subtle);
  background: var(--background);
  gap: 8px;
  z-index: 10;
`;

const HeaderLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
`;

const Hamburger = styled.button`
  display: none;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: var(--radius-sm);
  border: 0;
  background: transparent;
  color: var(--foreground-muted);
  font-size: 18px;
  cursor: pointer;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  &:hover { color: var(--foreground); background: rgba(255, 255, 255, 0.04); }
  @media (max-width: 999px) { display: flex; }
`;

const HeaderTitle = styled.div`
  min-width: 0;
`;

const HeaderName = styled.h1`
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const HeaderMeta = styled.span`
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 12px;
  color: var(--foreground-subtle);
`;

const PaletteButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 36px;
  min-width: 36px;
  padding: 0 8px;
  border-radius: var(--radius-sm);
  color: var(--foreground-muted);
  font-size: 12px;
  cursor: pointer;
  &:hover { color: var(--foreground); background: var(--surface); }
  @media (max-width: 640px) { .command-label { display: none; } }
`;

const HeaderRight = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`;

const ConnectionStatus = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--foreground-muted);
  font-size: 12px;
  @media (max-width: 480px) {
    .connection-label {
      position: absolute;
      clip-path: inset(50%);
      width: 1px;
      height: 1px;
      overflow: hidden;
      white-space: nowrap;
    }
  }
`;

const StatusDot = styled.span`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${({ $state }) => ($state === 'Online' ? 'var(--success)' : $state === 'Offline' ? 'var(--destructive)' : 'var(--warning)')};
`;

const ChatArea = styled.div`
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;

const SidebarOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  z-index: 999;
  display: ${({ $open }) => ($open ? 'block' : 'none')};
`;

const UiJobsClose = styled.button`align-self: flex-end; padding: 8px; cursor: pointer;`;

const ExecutionDrawer = styled.div`
  position: fixed;
  bottom: ${({ $lifted }) => ($lifted ? '230px' : '76px')};
  right: 12px;
  width: min(300px, calc(100vw - 24px));
  max-height: 40vh;
  overflow-y: auto;
  z-index: 50;
  border-radius: var(--radius-md);
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;

  &:empty {
    display: none;
  }
`;

const DashboardPageContent = () => {
  const { isConnected, connectionState, authInfo, socket } = useSocket();
  const { conversations, activeConversationId, createNewConversation } = useConversation();
  const { activeWorkspace } = useWorkspace();
  const { activeExecution, plans } = useExecution();
  const { isDesktopWide, isDesktopCompact } = useWorkspaceViewport();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarDrawerOpen, setSidebarDrawerOpen] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showMemoryModal, setShowMemoryModal] = useState(false);
  const [showTestUserModal, setShowTestUserModal] = useState(false);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [showWhatsAppConnect, setShowWhatsAppConnect] = useState(false);
  const [showVoice, setShowVoice] = useState(false);
  const [showVision, setShowVision] = useState(false);
  const [voiceSignal, setVoiceSignal] = useState(0);
  const [showJobs, setShowJobs] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [settingsView, setSettingsView] = useState(null); // null | sectionId
  const [memoryLearningEnabled, setMemoryLearningEnabled] = useState(true);
  const [searchFocusToken, setSearchFocusToken] = useState(0);
  const [seedText, setSeedText] = useState(null);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleNote, setGoogleNote] = useState('');
  const [whatsappConnected, setWhatsappConnected] = useState(false);

  const apiUrl = API_URL;
  const showWhatsAppDebug = import.meta.env.DEV && typeof localStorage !== 'undefined' && localStorage.getItem('arc_whatsapp_debug') === 'true';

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

  useEffect(() => {
    if (isDesktopWide || isDesktopCompact) { setSidebarCollapsed(false); setSidebarDrawerOpen(false); }
  }, [isDesktopWide, isDesktopCompact]);

  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setShowCommandPalette(p => !p);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onReady = () => setWhatsappConnected(true);
    const onDisconnected = () => setWhatsappConnected(false);
    socket.on('whatsapp:ready', onReady);
    socket.on('whatsapp:disconnected', onDisconnected);
    return () => { socket.off('whatsapp:ready', onReady); socket.off('whatsapp:disconnected', onDisconnected); };
  }, [socket]);

  useEffect(() => {
    const load = async () => {
      if (!authInfo?.ready) return;
      try {
        const wsId = activeWorkspace?._id || null;
        const r = await authFetch(`${apiUrl}/api/memory${wsId ? `?workspaceId=${wsId}` : ''}`);
        if (r.ok) { const d = await r.json(); setMemoryLearningEnabled(Boolean(d?.preferences?.memoryLearningEnabled)); }
      } catch { /* ignore */ }
    };
    load();
  }, [authInfo?.ready, apiUrl, activeWorkspace?._id]);

  useEffect(() => {
    const load = async () => {
      if (!authInfo?.ready || authInfo?.authType === 'guest') { setGoogleConnected(false); return; }
      try {
        const r = await authFetch(`${apiUrl}/api/google/status`);
        if (r.ok) { const d = await r.json(); setGoogleConnected(Boolean(d.connected)); }
      } catch { /* ignore */ }
    };
    load();
  }, [authInfo?.ready, authInfo?.authType, apiUrl]);

  const handleNewChat = async () => { try { await createNewConversation(); setSidebarDrawerOpen(false); } catch (e) { console.error(e); } };

  const handleSignOut = async () => {
    await authFetch(`${apiUrl}/api/auth/logout`, { method: 'POST' });
    ['userId', 'authType', 'authProvider', 'username', 'creditsRemaining', 'googleLinked'].forEach(k => localStorage.removeItem(k));
    window.location.href = '/';
  };

  const handleToggleMemoryLearning = () => {
    setMemoryLearningEnabled(p => !p);
    authFetch(`${apiUrl}/api/memory/preferences`, {
      method: 'PATCH',
      body: JSON.stringify({ memoryLearningEnabled: !memoryLearningEnabled, workspaceId: activeWorkspace?._id || null })
    }).catch(() => {});
  };

  const openSettings = (section = 'account') => { setSettingsView(section); setSidebarDrawerOpen(false); };

  const handleGoogleConnectCalendar = () => {
    if (authInfo?.authType === 'guest') { setGoogleNote('Sign in with a real account to connect Google Calendar.'); return; }
    setShowTestUserModal(true);
  };

  const handleProceedAsTestUser = async () => {
    setShowTestUserModal(false);
    if (!authInfo?.ready) { setGoogleNote('Please sign in first.'); return; }
    try {
      setGoogleBusy(true);
      setGoogleNote('');
      const r = await authFetch(`${apiUrl}/api/google/auth-url`);
      const d = await r.json();
      if (!r.ok || !d.url) throw new Error(d.message || 'Failed to start Google connection.');
      window.open(d.url, '_blank', 'noopener,noreferrer,width=520,height=700');
      setGoogleNote('Google consent window opened. Finish login there.');
    } catch (e) { setGoogleNote(e.message || 'Unable to start Google connection.'); }
    finally { setGoogleBusy(false); }
  };

  const handleGoogleLinkAccount = async () => {
    if (!authInfo?.ready || authInfo?.authType === 'guest') { setGoogleNote('Sign in to link Google.'); return; }
    try {
      setGoogleBusy(true);
      const r = await authFetch(`${apiUrl}/api/auth/google/link-url`);
      const d = await r.json();
      if (!r.ok || !d.url) throw new Error(d.message || 'Failed to start Google link flow.');
      const popup = window.open(d.url, 'arc-ai-google-link', 'width=520,height=720');
      if (!popup) throw new Error('Popup blocked by the browser. Please allow popups and try again.');
    } catch (e) { setGoogleNote(e.message || 'Unable to start Google link flow.'); }
    finally { setGoogleBusy(false); }
  };

  const handleWhatsAppConnect = () => {
    if (!authInfo?.ready) return;
    if (showWhatsAppDebug) setShowWhatsAppModal(true);
    else setShowWhatsAppConnect(true);
    try { if (socket && socket.connected) socket.emit('whatsapp:connect'); } catch (e) { console.warn('whatsapp connect emit failed', e); }
  };

  const handleUseExample = (prompt) => {
    setSeedText({ text: prompt, nonce: Date.now() });
  };

  const isDesktop = isDesktopWide || isDesktopCompact;
  const activeConversation = (conversations || []).find(c => String(c._id) === String(activeConversationId));
  const headerTitle = activeConversation?.title || 'New conversation';
  const connection = getComposerState({ isConnected, connectionState }).connection;

  return (
    <Page>
      <Sidebar
        isOpen={isDesktop ? true : sidebarDrawerOpen}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => {
          if (isDesktopWide || isDesktopCompact) setSidebarCollapsed(p => !p);
          else setSidebarDrawerOpen(p => !p);
        }}
        onClose={() => setSidebarDrawerOpen(false)}
        onCommandPaletteClick={() => { setShowCommandPalette(true); setSidebarDrawerOpen(false); }}
        onOpenSettings={() => openSettings('account')}
        onOpenJobs={authInfo?.ready && authInfo?.authType !== 'guest' ? () => { setShowJobs(true); setSidebarDrawerOpen(false); } : null}
        onOpenTools={() => setShowTools(true)}
        searchFocusToken={searchFocusToken}
      />

      <SidebarOverlay $open={sidebarDrawerOpen} onClick={() => setSidebarDrawerOpen(false)} />

      <MainContent className="arc-chat-chrome">
        <ChatHeader>
          <HeaderLeft>
            <Hamburger type="button" onClick={() => setSidebarDrawerOpen(p => !p)} aria-label="Toggle sidebar" aria-expanded={sidebarDrawerOpen}><Icon name="menu" size={18} /></Hamburger>
            <HeaderTitle>
              <HeaderName>{headerTitle}</HeaderName>
              <HeaderMeta>{activeWorkspace?.name || 'Default workspace'}</HeaderMeta>
            </HeaderTitle>
          </HeaderLeft>
          <HeaderRight>
            <PaletteButton type="button" onClick={() => setShowCommandPalette(true)} aria-label="Open command palette" title="Commands">
              <Icon name="commands" /><span className="command-label">Commands</span>
            </PaletteButton>
            <ConnectionStatus title={connection}>
              <StatusDot $state={connection} aria-hidden="true" />
              <span className="connection-label">{connection}</span>
            </ConnectionStatus>
            <AccountMenu
              authInfo={authInfo}
              googleConnected={googleConnected}
              whatsappConnected={whatsappConnected}
              onOpenSettings={openSettings}
              onSignOut={handleSignOut}
            />
          </HeaderRight>
        </ChatHeader>

        <ChatArea>
          <ChatInterface
            onOpenVoice={() => setShowVoice(true)}
            onOpenVision={() => setShowVision(true)}
            onOpenTools={() => setShowTools(true)}
            seedText={seedText}
          />
        </ChatArea>
      </MainContent>

      {(showJobs || activeExecution || (plans && plans.length > 0)) && (
        <ExecutionDrawer $lifted={showVoice}>
          <ExecutionPanel />
          <TaskHistory />
          {showJobs && <UiJobsClose type="button" onClick={() => setShowJobs(false)}>Close Jobs</UiJobsClose>}
          <JobsPanel key={showJobs ? 'open-jobs' : 'execution-jobs'} initiallyExpanded={showJobs} />
        </ExecutionDrawer>
      )}

      <CommandPalette
        isOpen={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        onNewChat={handleNewChat}
        onSearchConversations={() => {
          setSidebarDrawerOpen(false);
          if (!isDesktopWide && !isDesktopCompact) setSidebarDrawerOpen(true);
          setSearchFocusToken(t => t + 1);
        }}
        onOpenTools={() => setShowTools(true)}
        onOpenMemory={() => setShowMemoryModal(true)}
        onToggleMemoryLearning={handleToggleMemoryLearning}
        onOpenVoice={() => setShowVoice(true)}
        onOpenVision={() => setShowVision(true)}
        onOpenSettings={openSettings}
        onOpenAccount={() => openSettings('account')}
        onOpenIntegrations={() => openSettings('integrations')}
        onLogout={handleSignOut}
        memoryLearningEnabled={memoryLearningEnabled}
      />

      <ToolsPanel
        isOpen={showTools}
        onClose={() => setShowTools(false)}
        onUseExample={handleUseExample}
        googleConnected={googleConnected}
        whatsappConnected={whatsappConnected}
      />

      <SettingsModal
        isOpen={settingsView !== null}
        onClose={() => setSettingsView(null)}
        initialSection={settingsView || 'account'}
        authInfo={authInfo}
        memoryLearningEnabled={memoryLearningEnabled}
        onToggleMemoryLearning={handleToggleMemoryLearning}
        onOpenMemory={() => setShowMemoryModal(true)}
        google={{
          connected: googleConnected,
          busy: googleBusy,
          note: googleNote,
          onConnectCalendar: handleGoogleConnectCalendar,
          onLinkAccount: handleGoogleLinkAccount,
        }}
        whatsapp={{ connected: whatsappConnected, onConnect: handleWhatsAppConnect }}
        onOpenVoice={() => setShowVoice(true)}
        onSignOut={handleSignOut}
      />

      {showVoice && (
        <VoiceDock onClose={() => setShowVoice(false)} activateSignal={voiceSignal} />
      )}
      <MediaPlayer />
      {showVision && (
        <VisionCard
          onClose={() => setShowVision(false)}
          onRequestVoice={() => { setShowVoice(true); setVoiceSignal(Date.now()); }}
        />
      )}

      <TestUserAccessModal isOpen={showTestUserModal} onClose={() => setShowTestUserModal(false)} onProceed={handleProceedAsTestUser} />
      <WhatsAppModal isOpen={showWhatsAppModal} onClose={() => setShowWhatsAppModal(false)} />
      <WhatsAppConnectModal isOpen={showWhatsAppConnect} onClose={() => setShowWhatsAppConnect(false)} onConnected={() => setShowWhatsAppConnect(false)} />
      <WorkspaceMemoryModal isOpen={showMemoryModal} onClose={() => setShowMemoryModal(false)} />
    </Page>
  );
};

const DashboardPage = () => (
  <ConversationProvider>
    <DashboardPageContent />
  </ConversationProvider>
);

export default DashboardPage;
