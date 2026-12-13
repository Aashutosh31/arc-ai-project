// client/src/components/SocketProvider.jsx
import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { SocketContext } from '../contexts/SocketContext'; // Import the Context
import { API_URL, SOCKET_URL } from '../config';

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

export const SocketProvider = ({ children }) => {
    const [socket, setSocket] = useState(null);
    const [isConnected, setIsConnected] = useState(false);
    const [connectionState, setConnectionState] = useState('connecting');
    const [authInfo, setAuthInfo] = useState({
        ready: false,
        token: null,
        userId: null,
        authType: 'guest',
        authProvider: 'guest',
        username: 'Guest',
        creditsRemaining: 0,
        googleLinked: false
    });

    useEffect(() => {
        // The /auth/callback route (Google OAuth popup landing) manages its
        // own session exchange and must not race a guest-session bootstrap —
        // a stray POST /api/auth/guest here would overwrite the freshly
        // exchanged httpOnly cookie and localStorage identity with a guest
        // session, logging the user back out. Skip bootstrap there.
        if (window.location.pathname === '/auth/callback') {
            return undefined;
        }

        let isCancelled = false;
        let activeSocket = null;

        const bootstrapSession = async () => {
            let userId = localStorage.getItem('userId');
            let authType = localStorage.getItem('authType') || 'user';
            let authProvider = localStorage.getItem('authProvider') || 'local';
            let username = localStorage.getItem('username') || '';
            let creditsRemaining = Number(localStorage.getItem('creditsRemaining') || 0);
            let googleLinked = localStorage.getItem('googleLinked') === 'true';

            // Validate ANY cached session (guest OR user) against the server.
            // A stale user session — localStorage says user but the cookie is
            // missing/expired (e.g. the old cross-site cookie bug) — used to
            // slip through unvalidated: every REST call 401'd and the socket
            // could never fetch a ticket, leaving a permanent "Offline"
            // dashboard. Now it self-heals: invalid session is cleared and a
            // fresh guest session is created below.
            if (userId) {
                try {
                    const meResponse = await authFetch(`${API_URL}/api/auth/me`);
                    if (!meResponse.ok) throw new Error(`stale session (HTTP ${meResponse.status})`);
                    const meData = await meResponse.json();
                    userId = meData.id || meData._id || userId;
                    authType = meData.authType || authType;
                    authProvider = meData.authProvider || authProvider;
                    username = meData.username || username;
                    creditsRemaining = Number(meData.creditsRemaining ?? creditsRemaining);
                    googleLinked = Boolean(meData.googleLinked);
                } catch (validationError) {
                    console.warn('Cached session invalid, creating a fresh guest one:', validationError?.message || validationError);
                    for (const key of ['userId', 'authType', 'authProvider', 'username', 'creditsRemaining', 'googleLinked']) {
                        localStorage.removeItem(key);
                    }
                    userId = null;
                }
            }

            if (!userId) {
                const guestResponse = await authFetch(`${API_URL}/api/auth/guest`, {
                    method: 'POST'
                });

                if (!guestResponse.ok) {
                    throw new Error('Failed to create guest session');
                }

                const guestData = await guestResponse.json();
                userId = guestData._id;
                authType = guestData.authType || 'guest';
                authProvider = guestData.authProvider || 'guest';
                username = guestData.username || 'Guest';
                creditsRemaining = Number(guestData.creditsRemaining || 0);
                googleLinked = Boolean(guestData.googleLinked);

                localStorage.setItem('userId', userId);
                localStorage.setItem('authType', authType);
                localStorage.setItem('authProvider', authProvider);
                localStorage.setItem('username', username);
                localStorage.setItem('creditsRemaining', String(creditsRemaining));
                localStorage.setItem('googleLinked', String(googleLinked));
            }

            if (isCancelled) return;

            setAuthInfo({
                ready: true,
                token: null, // Token is in httpOnly cookie, not accessible from JS
                userId,
                authType,
                authProvider,
                username: username || (authType === 'guest' ? 'Guest' : 'User'),
                creditsRemaining,
                googleLinked
            });
        };

        bootstrapSession().catch((error) => {
            if (!isCancelled) setConnectionState('offline');
            console.error('Authentication bootstrap failed:', error);
        });

        return () => {
            isCancelled = true;
            if (activeSocket) activeSocket.close();
        };
    }, []); 

    useEffect(() => {
        if (!authInfo.ready || !authInfo.userId) return;

        let isCancelled = false;
        let newSocket = null;

        // The realtime socket connects DIRECTLY to the API host (the
        // production hosting proxy cannot forward WebSocket upgrades). A
        // cookie on that cross-site handshake would be third-party — blocked
        // by Safari/Firefox and phased out in Chrome — so we fetch a ONE-TIME
        // ticket over the same-origin /api proxy (first-party cookie) and
        // present it in the handshake. The httpOnly cookie remains a fallback
        // for first-party/dev setups.
        const connect = async () => {
            setConnectionState('connecting');
            let handshakeAuth = { userId: authInfo.userId };
            try {
                const ticketRes = await authFetch(`${API_URL}/api/auth/socket-ticket`);
                if (ticketRes.ok) {
                    const { ticket } = await ticketRes.json();
                    handshakeAuth = { ...handshakeAuth, ticket };
                } else {
                    console.warn('[socket] ticket fetch failed (HTTP ' + ticketRes.status + '); relying on cookie handshake');
                }
            } catch (ticketError) {
                console.warn('[socket] ticket fetch error; relying on cookie handshake:', ticketError?.message || ticketError);
            }

            if (isCancelled) return;

            newSocket = io(SOCKET_URL, {
                auth: handshakeAuth,
                // Websocket-first (matching mobile). Every engine.io attempt
                // starts with transports[0], and without tryAllTransports a
                // failed websocket never retries the next one — networks that
                // block the WS upgrade would pin the session on
                // "websocket error" forever.
                transports: ['websocket', 'polling'],
                tryAllTransports: true,
                withCredentials: true
            });

            newSocket.on('connect', () => {
                setIsConnected(true);
                setConnectionState('online');
                console.log('✅ Socket connected for user:', authInfo.userId || 'GUEST');
            });

            newSocket.on('disconnect', () => {
                setIsConnected(false);
                setConnectionState('offline');
                console.log('❌ Socket disconnected.');
            });

            newSocket.on('connect_error', () => setConnectionState('offline'));
            newSocket.io.on('reconnect_attempt', () => setConnectionState('connecting'));
            setSocket(newSocket);
        };

        connect().catch((error) => {
            if (!isCancelled) setConnectionState('offline');
            console.error('[socket] connection setup failed:', error);
        });

        return () => {
            isCancelled = true;
            if (newSocket) newSocket.close();
        };
    }, [authInfo.ready, authInfo.userId]);

    return (
        <SocketContext.Provider value={{ socket, isConnected, connectionState, authInfo, setAuthInfo }}>
            {children}
        </SocketContext.Provider>
    );
};

// NOTE: This file now ONLY exports the component (SocketProvider)