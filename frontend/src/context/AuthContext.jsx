import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { fetchCurrentUser, loginUser, registerUser } from '../api/auth';
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [sessionMessage, setSessionMessage] = useState('');

  const handleSessionExpired = useCallback(() => {
    clearStoredToken();
    setUser(null);
    setSessionMessage('Your session expired, please log in again.');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleSessionExpired);
    return () => setUnauthorizedHandler(null);
  }, [handleSessionExpired]);

  useEffect(() => {
    let isMounted = true;

    async function initializeAuth() {
      const token = getStoredToken();
      if (!token) {
        if (isMounted) {
          setUser(null);
          setIsInitializing(false);
        }
        return;
      }

      try {
        const currentUser = await fetchCurrentUser();
        if (isMounted) {
          setUser(currentUser);
          setSessionMessage('');
        }
      } catch (error) {
        clearStoredToken();
        if (isMounted) {
          setUser(null);
          if (error.response?.status === 401) {
            setSessionMessage('Your session expired, please log in again.');
          }
        }
      } finally {
        if (isMounted) {
          setIsInitializing(false);
        }
      }
    }

    initializeAuth();

    return () => {
      isMounted = false;
    };
  }, []);

  const login = useCallback(async ({ email, password }) => {
    const tokenData = await loginUser({ email, password });
    setStoredToken(tokenData.access_token);

    try {
      const currentUser = await fetchCurrentUser();
      setUser(currentUser);
      setSessionMessage('');
      return currentUser;
    } catch (error) {
      clearStoredToken();
      setUser(null);
      throw error;
    }
  }, []);

  const register = useCallback(async ({ name, email, password }) => {
    return registerUser({ name, email, password });
  }, []);

  const logout = useCallback(() => {
    clearStoredToken();
    setUser(null);
    setSessionMessage('');
  }, []);

  const clearSessionMessage = useCallback(() => {
    setSessionMessage('');
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isInitializing,
      sessionMessage,
      login,
      register,
      logout,
      clearSessionMessage,
    }),
    [
      user,
      isInitializing,
      sessionMessage,
      login,
      register,
      logout,
      clearSessionMessage,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
