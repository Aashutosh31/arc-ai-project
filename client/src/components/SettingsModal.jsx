import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { useChat } from '../contexts/ChatContext';
import { THEME_CHANGE_EVENT, applyTheme, getStoredTheme } from '../utils/theme';
import { themeGroups } from '../theme/themes';
import { Button as UiButton } from './ui';
import { Badge } from './ui';
import McpSettings from './McpSettings';

const SECTIONS = [
  { id: 'account', label: 'Account' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'voice', label: 'Voice' },
  { id: 'model', label: 'AI / Model' },
  { id: 'memory', label: 'Memory' },
  { id: 'workspaces', label: 'Workspaces' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'mcp', label: 'MCP / Integrations' },
  { id: 'credits', label: 'Credits / Usage' },
  { id: 'security', label: 'Security' },
];

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1600;
  background: var(--scrim);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
`;

const Modal = styled.div`
  width: min(820px, 100%);
  height: min(600px, calc(100vh - 60px));
  display: flex;
  border-radius: 16px;
  border: 1px solid var(--border);
  background: var(--surface-overlay);
  box-shadow: var(--shadow-lg);
  overflow: hidden;

  @media (max-width: 640px) {
    flex-direction: column;
    height: min(640px, calc(100vh - 40px));
  }
`;

const Nav = styled.nav`
  width: 210px;
  flex-shrink: 0;
  border-right: 1px solid var(--border-subtle);
  padding: 14px 10px;
  overflow-y: auto;

  @media (max-width: 640px) {
    width: 100%;
    border-right: none;
    border-bottom: 1px solid var(--border-subtle);
    display: flex;
    gap: 4px;
    overflow-x: auto;
    padding: 10px;
  }
`;

const NavItem = styled.button`
  width: 100%;
  text-align: left;
  padding: 9px 12px;
  border-radius: var(--radius-sm);
  border: none;
  background: ${({ $active }) => ($active ? 'var(--selection)' : 'transparent')};
  flex-shrink: 0;
  color: ${({ $active }) => ($active ? 'var(--foreground)' : 'var(--foreground-muted)')};
  font-size: var(--text-small);
  font-weight: ${({ $active }) => ($active ? '600' : '400')};
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 10px;
  transition: all 0.15s;
  white-space: nowrap;
  &:hover { background: var(--surface-elevated); color: var(--foreground); }
`;

const Body = styled.div`
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  padding: 22px 24px;
`;

const SectionTitle = styled.h3`
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 700;
  color: var(--foreground);
`;

const SectionDesc = styled.p`
  margin: 0 0 18px;
  font-size: var(--text-small);
  color: var(--foreground-subtle);
  line-height: 1.6;
`;

const Row = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  overflow-wrap: anywhere;
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--border);
  &:last-child { border-bottom: none; }
`;

const RowLabel = styled.div`
  font-size: var(--text-small);
  color: var(--foreground-muted);
  font-weight: 550;
`;

const RowHint = styled.div`
  font-size: var(--text-small);
  color: var(--foreground-subtle);
  margin-top: 3px;
  line-height: 1.5;
`;

const BADGE_CLASS = 'uppercase tracking-[0.06em] text-[10.5px]';

const Toggle = styled.button`
  width: 42px;
  height: 24px;
  border-radius: 999px;
  border: 1px solid ${({ $on }) => ($on ? 'rgba(var(--primary-rgb),0.4)' : 'var(--border-strong)')};
  background: ${({ $on }) => ($on ? 'rgba(var(--primary-rgb),0.25)' : 'var(--surface-elevated)')};
  cursor: pointer;
  position: relative;
  flex-shrink: 0;
  transition: all 0.2s;
  &::after {
    content: '';
    position: absolute;
    top: 2px;
    left: ${({ $on }) => ($on ? '20px' : '2px')};
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: ${({ $on }) => ($on ? 'var(--primary-hex)' : 'var(--foreground-muted)')};
    transition: all 0.2s;
  }
`;

const ThemeGroup = styled.section`
  margin-top: var(--space-6);
  h4 { margin: 0 0 var(--space-2); font-size: var(--text-label); font-weight: 650; }
`;

const ThemeGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(185px, 100%), 1fr));
  gap: var(--space-2);
`;

const ThemeCard = styled.button`
  width: 100%;
  text-align: left;
  padding: var(--space-3);
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--foreground);
  cursor: pointer;

  &:hover { background: var(--hover); }
  &[aria-pressed='true'] { background: var(--selection); border-color: var(--primary); }
`;

const Swatches = styled.span`
  display: flex;
  gap: 4px;
  margin: 0 0 var(--space-2);
  span { width: 14px; height: 14px; border: 1px solid var(--border-strong); border-radius: 50%; }
  span:nth-child(1) { background: var(--primary); }
  span:nth-child(2) { background: var(--secondary); }
  span:nth-child(3) { background: var(--background); }
`;

const CloseButton = styled.button`
  position: absolute;
  top: 14px;
  right: 14px;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: transparent;
  color: var(--foreground-muted);
  font-size: 16px;
  cursor: pointer;
  &:hover { color: var(--foreground); background: var(--surface-elevated); }
`;

const Note = styled.p`
  font-size: var(--text-small);
  color: var(--foreground-subtle);
  line-height: 1.6;
  margin: 12px 0 0;
`;

const ModalShell = styled.div`
  position: relative;
  width: min(820px, 100%);
`;

const SettingsModal = ({
  isOpen, onClose, initialSection = 'account',
  authInfo, providerInfo: providerInfoProp,
  memoryLearningEnabled, onToggleMemoryLearning, onOpenMemory,
  google, whatsapp, onOpenVoice, onSignOut,
}) => {
  const [section, setSection] = useState(initialSection);
  const { workspaces, activeWorkspaceId, switchWorkspace } = useWorkspace();
  const { providerInfo: providerInfoCtx } = useChat();
  const providerInfo = providerInfoProp ?? providerInfoCtx;
  const [theme, setTheme] = useState(() => getStoredTheme());

  useEffect(() => {
    if (isOpen) setSection(initialSection);
  }, [isOpen, initialSection]);

  // Stay in sync when the theme changes elsewhere (e.g. AI changeTheme tool).
  useEffect(() => {
    const sync = (e) => setTheme(e?.detail || getStoredTheme());
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isGuest = authInfo?.authType === 'guest';

  const handleSelectTheme = (id) => {
    setTheme(applyTheme(id));
  };

  return (
    <Overlay onClick={onClose} role="dialog" aria-label="Settings">
      <ModalShell>
        <Modal onClick={e => e.stopPropagation()}>
          <CloseButton onClick={onClose} aria-label="Close settings">×</CloseButton>
          <Nav>
            {SECTIONS.map(s => (
              <NavItem key={s.id} $active={section === s.id} onClick={() => setSection(s.id)}>
                {s.label}
              </NavItem>
            ))}
          </Nav>
          <Body>
            {section === 'account' && (
              <>
                <SectionTitle>Account</SectionTitle>
                <SectionDesc>Who is signed in to ARC-AI on this device.</SectionDesc>
                <Row>
                  <div><RowLabel>{authInfo?.username || (isGuest ? 'Guest' : 'User')}</RowLabel>
                  <RowHint>{isGuest ? 'Guest session' : `${authInfo?.authProvider || 'local'} account`}</RowHint></div>
                  <Badge tone={isGuest ? 'warning' : 'success'} outline className={BADGE_CLASS}>{isGuest ? 'Guest' : 'Signed in'}</Badge>
                </Row>
                {isGuest && (
                  <Row>
                    <div><RowLabel>Upgrade to a full account</RowLabel>
                    <RowHint>More credits, Google Calendar, and persistent identity.</RowHint></div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <UiButton variant="ghost" onClick={() => { window.location.href = '/login'; }}>Sign in</UiButton>
                      <UiButton variant="outline" onClick={() => { window.location.href = '/register'; }}>Sign up</UiButton>
                    </div>
                  </Row>
                )}
                {!isGuest && (
                  <Row>
                    <div><RowLabel>Google account</RowLabel>
                    <RowHint>{authInfo?.googleLinked ? 'A Google account is linked.' : 'No Google account linked yet.'}</RowHint></div>
                    <UiButton variant="ghost" onClick={google?.onLinkAccount} disabled={google?.busy}>
                      {authInfo?.googleLinked ? 'Reconnect' : 'Link Google'}
                    </UiButton>
                  </Row>
                )}
              </>
            )}

            {section === 'appearance' && (
              <>
                <SectionTitle>Appearance</SectionTitle>
                <SectionDesc>ARC-AI visual theme. Applied instantly on this device.</SectionDesc>
                {themeGroups().map(group => (
                  <ThemeGroup key={group.name}>
                    <h4>{group.name}</h4>
                    <ThemeGrid>
                      {group.themes.map(t => (
                        <ThemeCard key={t.id} type="button" onClick={() => handleSelectTheme(t.id)} aria-pressed={theme === t.id} aria-label={t.name}>
                          <Swatches data-theme={t.id} aria-hidden="true"><span /><span /><span /></Swatches>
                          <RowLabel>{t.name}{theme === t.id && ' · Selected'}</RowLabel>
                          <RowHint>{t.description}</RowHint>
                        </ThemeCard>
                      ))}
                    </ThemeGrid>
                  </ThemeGroup>
                ))}
              </>
            )}

            {section === 'voice' && (
              <>
                <SectionTitle>Voice</SectionTitle>
                <SectionDesc>Voice input only — microphone capture with automatic silence detection and instant interruption. ARC no longer speaks replies aloud.</SectionDesc>
                <Row>
                  <div><RowLabel>Voice mode</RowLabel>
                  <RowHint>Listening and thinking states with tap-to-interrupt. Hands-free microphone input.</RowHint></div>
                  <UiButton variant="outline" onClick={() => { onClose(); onOpenVoice?.(); }}>Open voice mode</UiButton>
                </Row>
                <Note>Spoken responses have been removed. ARC stays silent and answers in text; you can still talk to ARC with the microphone or the voice mode.</Note>
              </>
            )}

            {section === 'model' && (
              <>
                <SectionTitle>AI / Model</SectionTitle>
                <SectionDesc>Which provider answered most recently. ARC routes automatically with fallbacks.</SectionDesc>
                <Row>
                  <div><RowLabel>Current provider</RowLabel>
                  <RowHint>{providerInfo?.detail || 'Selected automatically per request.'}</RowHint></div>
                  <Badge tone={providerInfo?.provider ? 'success' : 'default'} outline className={BADGE_CLASS}>{providerInfo?.provider || 'Auto'}</Badge>
                </Row>
                {providerInfo?.fallbackUsed && (
                  <Row>
                    <div><RowLabel>Fallback</RowLabel>
                    <RowHint>The primary provider was unavailable, so a fallback answered.</RowHint></div>
                    <Badge tone="warning" outline className={BADGE_CLASS}>Fallback used</Badge>
                  </Row>
                )}
                <Note>Manual provider selection is not available yet. Supported backends: Groq, Gemini.</Note>
              </>
            )}

            {section === 'memory' && (
              <>
                <SectionTitle>Memory</SectionTitle>
                <SectionDesc>ARC can learn facts and preferences from conversation.</SectionDesc>
                <Row>
                  <div><RowLabel>Memory learning</RowLabel>
                  <RowHint>Automatically remember important details from chats.</RowHint></div>
                  <Toggle $on={memoryLearningEnabled} onClick={onToggleMemoryLearning} aria-label="Toggle memory learning" />
                </Row>
                <Row>
                  <div><RowLabel>Memory manager</RowLabel>
                  <RowHint>Inspect, pin, edit, or delete remembered facts.</RowHint></div>
                  <UiButton variant="outline" onClick={() => { onClose(); onOpenMemory?.(); }}>Open manager</UiButton>
                </Row>
              </>
            )}

            {section === 'workspaces' && (
              <>
                <SectionTitle>Workspaces</SectionTitle>
                <SectionDesc>Isolated spaces with their own conversations and memory.</SectionDesc>
                {(workspaces || []).map(w => (
                  <Row key={w._id}>
                    <div><RowLabel>{w.name || 'Workspace'}</RowLabel>
                    {w.description && <RowHint>{w.description}</RowHint>}</div>
                    {String(w._id) === String(activeWorkspaceId)
                      ? <Badge tone="success" outline className={BADGE_CLASS}>Active</Badge>
                      : <UiButton variant="ghost" onClick={() => switchWorkspace(w._id)}>Switch</UiButton>}
                  </Row>
                ))}
                <Note>Create, rename, and archive workspaces from the workspace switcher in the sidebar.</Note>
              </>
            )}

            {section === 'integrations' && (
              <>
                <SectionTitle>Integrations</SectionTitle>
                <SectionDesc>Connect ARC to your calendar and messaging.</SectionDesc>
                <Row>
                  <div><RowLabel>Google Calendar</RowLabel>
                  <RowHint>Let ARC read availability and schedule meetings.</RowHint></div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Badge tone={google?.connected ? 'success' : 'default'} outline className={BADGE_CLASS}>{google?.connected ? 'Connected' : 'Not connected'}</Badge>
                    <UiButton variant="outline" onClick={google?.onConnectCalendar} disabled={google?.busy || isGuest}>
                      {isGuest ? 'Sign in first' : google?.connected ? 'Reconnect' : 'Connect'}
                    </UiButton>
                  </div>
                </Row>
                {google?.note && <Note>{google.note}</Note>}
                <Row>
                  <div><RowLabel>WhatsApp</RowLabel>
                  <RowHint>Send messages on your behalf once connected.</RowHint></div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Badge tone={whatsapp?.connected ? 'success' : 'default'} outline className={BADGE_CLASS}>{whatsapp?.connected ? 'Connected' : 'Not connected'}</Badge>
                    <UiButton variant="outline" onClick={whatsapp?.onConnect} disabled={isGuest}>
                      {isGuest ? 'Sign in first' : whatsapp?.connected ? 'Reconnect' : 'Connect'}
                    </UiButton>
                  </div>
                </Row>
              </>
            )}

            {section === 'mcp' && (
              <McpSettings isGuest={isGuest} />
            )}

            {section === 'credits' && (
              <>
                <SectionTitle>Credits / Usage</SectionTitle>
                <SectionDesc>Every ARC response consumes credits from your balance.</SectionDesc>
                <Row>
                  <div><RowLabel>Remaining balance</RowLabel>
                  <RowHint>{isGuest ? 'Guest balances are limited. Sign in for more.' : 'Top up any time from your account page.'}</RowHint></div>
                  <Badge tone="success" outline className={BADGE_CLASS}>{authInfo?.creditsRemaining ?? '—'} credits</Badge>
                </Row>
              </>
            )}

            {section === 'security' && (
              <>
                <SectionTitle>Security</SectionTitle>
                <SectionDesc>Session and device controls.</SectionDesc>
                <Row>
                  <div><RowLabel>This session</RowLabel>
                  <RowHint>{isGuest ? 'Anonymous guest session on this device.' : `Signed-in ${authInfo?.authProvider || ''} session on this device.`}</RowHint></div>
                  <Badge tone={isGuest ? 'warning' : 'success'} outline className={BADGE_CLASS}>{isGuest ? 'Guest' : 'Authenticated'}</Badge>
                </Row>
                <Row>
                  <div><RowLabel>Sign out</RowLabel>
                  <RowHint>Clears the local session and returns to the home page.</RowHint></div>
                  <UiButton variant="danger-outline" onClick={onSignOut}>Sign out</UiButton>
                </Row>
              </>
            )}
          </Body>
        </Modal>
      </ModalShell>
    </Overlay>
  );
};

export default SettingsModal;
