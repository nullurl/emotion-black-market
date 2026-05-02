export const appConfig = {
  supabaseUrl: window.__EMOTION_MARKET_CONFIG__?.supabaseUrl || "",
  supabaseAnonKey: window.__EMOTION_MARKET_CONFIG__?.supabaseAnonKey || "",
  stateTable: window.__EMOTION_MARKET_CONFIG__?.stateTable || "app_state",
  stateKey: window.__EMOTION_MARKET_CONFIG__?.stateKey || "emotion-black-market-demo"
};

export function hasSupabaseConfig(config = appConfig) {
  return Boolean(config.supabaseUrl && config.supabaseAnonKey);
}