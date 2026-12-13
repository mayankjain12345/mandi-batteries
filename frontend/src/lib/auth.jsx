import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, clearToken, getToken, setToken } from "@/lib/api";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export const homeFor = (user) => {
  if (!user) return "/";
  if (!user.role) return "/choose-role";
  if (user.role === "admin") return "/admin";
  return user.has_organisation ? `/${user.role}` : `/${user.role}/register`;
};

// Where the landing page actions take someone who is already signed in.
export const actionFor = (user, side) => {
  if (!user) return `/signin?intent=${side === "sell" ? "supplier" : "buyer"}`;
  if (side === "sell" && user.role === "supplier" && user.has_organisation) return "/supplier/add-stock";
  return homeFor(user);
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return null;
    }
    // The server may be restarting or the phone may be offline. Keep the session and keep trying; never show sign-in for that.
    for (let attempt = 0; ; attempt += 1) {
      try {
        const { data } = await api.get("/auth/me");
        setUser(data);
        setOffline(false);
        setLoading(false);
        return data;
      } catch (e) {
        if (!getToken() || e.response?.status === 401) {
          setUser(null);
          setOffline(false);
          setLoading(false);
          return null;
        }
        setOffline(true);
        await new Promise((r) => setTimeout(r, Math.min(1500 * (attempt + 1), 8000)));
      }
    }
  }, []);

  useEffect(() => {
    refresh();
    const onSignedOut = () => setUser(null);
    window.addEventListener("r9-signed-out", onSignedOut);
    return () => window.removeEventListener("r9-signed-out", onSignedOut);
  }, [refresh]);

  const signIn = (token, me) => {
    setToken(token);
    setUser(me);
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } catch (e) {
      // session is cleared locally either way
    }
    clearToken();
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, loading, offline, refresh, signIn, logout, setUser }}>{children}</AuthContext.Provider>;
};
