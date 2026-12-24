import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      setUser(await api.getCurrentUser());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser().catch(() => {
      setUser(null);
    });
  }, [refreshUser]);

  const value = useMemo(() => ({
    user,
    loading,
    async signIn(credentials) {
      const session = await api.login(credentials);
      setUser(session.user);
      return session.user;
    },
    async signOut() {
      await api.logout();
      setUser(null);
    },
    async deleteAccount() {
      await api.deleteAccount();
      setUser(null);
    },
    clearUser() {
      setUser(null);
    },
  }), [loading, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
