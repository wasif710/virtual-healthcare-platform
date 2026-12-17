import { useCallback, useEffect, useRef, useState } from 'react';
import { authApi } from '../api/authApi.js';
import { apiRequest } from '../api/apiClient.js';
import { AuthContext } from './AuthContext.js';

function getSessionFailureState(error) {
  // An expired or missing session is a normal signed-out state.
  if (error.status === 401) {
    return {
      user: null,
      status: 'anonymous',
      error: null,
    };
  }

  // A connection failure must not be mistaken for a logout.
  return {
    user: null,
    status: 'error',
    error: error.message || 'Could not check your session.',
  };
}

export default function AuthProvider({ children }) {
  const [session, setSession] = useState({
    user: null,
    status: 'loading',
    error: null,
  });

  // Prevent an older session check from overwriting a newer login/logout.
  const sessionRevision = useRef(0);

  useEffect(() => {
    let isActive = true;
    const revision = sessionRevision.current;

    async function restoreSession() {
      try {
        const user = await authApi.getCurrentUser();

        if (isActive && revision === sessionRevision.current) {
          setSession({
            user,
            status: 'authenticated',
            error: null,
          });
        }
      } catch (error) {
        if (isActive && revision === sessionRevision.current) {
          setSession(getSessionFailureState(error));
        }
      }
    }

    void restoreSession();

    return () => {
      isActive = false;
    };
  }, []);

  const refreshSession = useCallback(async () => {
    const revision = ++sessionRevision.current;

    setSession({
      user: null,
      status: 'loading',
      error: null,
    });

    try {
      const user = await authApi.getCurrentUser();

      if (revision === sessionRevision.current) {
        setSession({
          user,
          status: 'authenticated',
          error: null,
        });
      }
    } catch (error) {
      if (revision === sessionRevision.current) {
        setSession(getSessionFailureState(error));
      }
    }
  }, []);

  const login = useCallback(async (credentials) => {
    const user = await authApi.login(credentials);

    sessionRevision.current += 1;

    setSession({
      user,
      status: 'authenticated',
      error: null,
    });

    return user;
  }, []);

  const register = useCallback(async (details) => {
    // Registration creates an account; login remains a separate step.
    return authApi.register(details);
  }, []);

  const updateProfile = useCallback(async (fullName) => {
    const revision = sessionRevision.current;
    const { user } = await apiRequest('/auth/profile', { method: 'PATCH', body: { fullName } });
    if (sessionRevision.current === revision) {
      sessionRevision.current++;
      setSession({ user, status: 'authenticated', error: null });
    }
    return user;
  }, []);

  const logout = useCallback(async () => {
    // Clear local authentication only after the server confirms logout.
    await authApi.logout();

    sessionRevision.current += 1;

    setSession({
      user: null,
      status: 'anonymous',
      error: null,
    });
  }, []);

  const value = {
    user: session.user,
    status: session.status,
    sessionError: session.error,
    isAuthenticated: session.status === 'authenticated',
    login,
    register,
    updateProfile,
    logout,
    refreshSession,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
