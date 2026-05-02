import { appConfig, hasSupabaseConfig } from "./config.js";

function headers(config = appConfig, extra = {}) {
  return {
    apikey: config.supabaseAnonKey,
    Authorization: `Bearer ${config.supabaseAnonKey}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
    ...extra
  };
}

async function supabaseRequest(path, options = {}, config = appConfig) {
  const response = await fetch(`${config.supabaseUrl}${path}`, {
    ...options,
    headers: headers(config, options.headers)
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const message = data?.msg || data?.message || response.statusText;
    throw new Error(message);
  }
  return data;
}

function mockUser(profile, mode) {
  const alias = `${profile.alias || "匿名摊主"}#${Math.floor(100 + Math.random() * 900)}`;
  return {
    alias,
    mood: profile.mood,
    role: profile.role,
    provider: "mock",
    mode
  };
}

export function createBackend({ storageKey, config = appConfig } = {}) {
  const supabaseEnabled = hasSupabaseConfig(config);

  return {
    mode: supabaseEnabled ? "supabase" : "mock",

    async loadState() {
      if (supabaseEnabled) {
        try {
          const rows = await supabaseRequest(`/rest/v1/${config.stateTable}?key=eq.${encodeURIComponent(config.stateKey)}&select=value`, { method: "GET" }, config);
          if (Array.isArray(rows) && rows[0]?.value) return rows[0].value;
        } catch (error) {
          console.warn("Supabase 状态读取失败，回退到本地状态", error);
        }
      }
      const saved = localStorage.getItem(storageKey) || localStorage.getItem("emotion-black-market-state-v2");
      return saved ? JSON.parse(saved) : null;
    },

    async saveState(state) {
      localStorage.setItem(storageKey, JSON.stringify(state));
      if (!supabaseEnabled) return;
      try {
        await supabaseRequest(`/rest/v1/${config.stateTable}?on_conflict=key`, {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates" },
          body: JSON.stringify({ key: config.stateKey, value: state, updated_at: new Date().toISOString() })
        }, config);
      } catch (error) {
        console.warn("Supabase 状态保存失败，已保留本地状态", error);
      }
    },

    async signIn(profile) {
      if (!supabaseEnabled) return mockUser(profile, "login");
      try {
        const email = `${encodeURIComponent(profile.alias || "demo")}@emotion-market.local`;
        const auth = await supabaseRequest("/auth/v1/token?grant_type=password", {
          method: "POST",
          body: JSON.stringify({ email, password: "mock-demo-password" })
        }, config);
        return { ...mockUser(profile, "login"), provider: "supabase", accessToken: auth.access_token };
      } catch (error) {
        console.warn("Supabase 登录失败，使用 mock 身份", error);
        return mockUser(profile, "login");
      }
    },

    async signUp(profile) {
      if (!supabaseEnabled) return mockUser(profile, "register");
      try {
        const email = `${encodeURIComponent(profile.alias || "demo")}@emotion-market.local`;
        const auth = await supabaseRequest("/auth/v1/signup", {
          method: "POST",
          body: JSON.stringify({
            email,
            password: "mock-demo-password",
            data: { alias: profile.alias, mood: profile.mood, role: profile.role }
          })
        }, config);
        return { ...mockUser(profile, "register"), provider: "supabase", userId: auth.user?.id };
      } catch (error) {
        console.warn("Supabase 注册失败，使用 mock 身份", error);
        return mockUser(profile, "register");
      }
    }
  };
}