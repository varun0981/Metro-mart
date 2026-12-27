import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getOrCreateSessionId, getToken, setToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadSession = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setAddresses([]);
      setLoading(false);
      return;
    }
    try {
      const data = await api.me();
      setUser(data.user);
      setAddresses(data.addresses || []);
    } catch {
      setToken(null);
      setUser(null);
      setAddresses([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const login = useCallback(async (email, password) => {
    const data = await api.login({ email, password });
    setToken(data.token);
    setUser(data.user);
    // Merge guest cart into authenticated cart
    await api.mergeCart(getOrCreateSessionId()).catch(() => {});
    const profile = await api.me().catch(() => ({ addresses: [] }));
    setAddresses(profile.addresses || []);
    return data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await api.register(payload);
    setToken(data.token);
    setUser(data.user);
    await api.mergeCart(getOrCreateSessionId()).catch(() => {});
    setAddresses([]);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setAddresses([]);
  }, []);

  const refreshAddresses = useCallback(async () => {
    if (!getToken()) return;
    const data = await api.getAddresses();
    setAddresses(data.addresses || []);
  }, []);

  const addAddress = useCallback(async (payload) => {
    const data = await api.addAddress(payload);
    await refreshAddresses();
    return data.address;
  }, [refreshAddresses]);

  const deleteAddress = useCallback(async (id) => {
    await api.deleteAddress(id);
    await refreshAddresses();
  }, [refreshAddresses]);

  const setDefaultAddress = useCallback(async (id) => {
    await api.updateAddress(id, { isDefault: true });
    await refreshAddresses();
  }, [refreshAddresses]);

  const updateProfile = useCallback(async (payload) => {
    const data = await api.updateProfile(payload);
    setUser(data.user);
    return data.user;
  }, []);

  const defaultAddress = addresses.find((a) => a.isDefault) || addresses[0] || null;

  return (
    <AuthContext.Provider
      value={{
        user,
        addresses,
        defaultAddress,
        loading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        refreshAddresses,
        addAddress,
        deleteAddress,
        setDefaultAddress,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
