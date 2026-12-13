import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  clearServerConfig,
  defaultApiUrl,
  loadServerConfig,
  saveServerConfig,
  type ServerConfig,
} from "./config";
import { useMarketStream, type MarketView } from "./use-market-stream";

export interface MarketContextValue extends MarketView {
  serverUrl: string;
  apiToken: string;
  setServerConfig: (url: string, token: string) => Promise<boolean>;
  resetServerConfig: () => Promise<void>;
}

const MarketContext = createContext<MarketContextValue | null>(null);

export function MarketProvider({ children }: { children: ReactNode }) {
  const [serverConfig, setServerConfigState] = useState<ServerConfig>(() => ({
    apiUrl: defaultApiUrl(),
    apiToken: "",
  }));

  useEffect(() => {
    let cancelled = false;
    void loadServerConfig().then((persisted) => {
      if (!cancelled) setServerConfigState(persisted);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const market = useMarketStream(serverConfig.apiUrl, serverConfig.apiToken);

  const setServerConfig = useCallback(
    async (url: string, token: string): Promise<boolean> => {
      const saved = await saveServerConfig(url, token);
      if (!saved) return false;
      setServerConfigState(saved);
      return true;
    },
    [],
  );

  const resetServerConfig = useCallback(async () => {
    setServerConfigState(await clearServerConfig());
  }, []);

  return (
    <MarketContext.Provider
      value={{
        ...market,
        serverUrl: serverConfig.apiUrl,
        apiToken: serverConfig.apiToken,
        setServerConfig,
        resetServerConfig,
      }}
    >
      {children}
    </MarketContext.Provider>
  );
}

export function useMarketView(): MarketContextValue {
  const value = useContext(MarketContext);
  if (!value) {
    throw new Error("useMarketView must be used inside MarketProvider");
  }
  return value;
}
