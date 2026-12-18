import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ComparisonResult } from '../lib/compare';
import type { AppData } from '../types';
import {
  applyAttempt,
  clearAllData,
  loadAppData,
  saveAppData,
  STORAGE_KEY,
} from '../lib/storage';

interface AppDataContextValue {
  data: AppData;
  recordAttempt: (poemId: string, result: ComparisonResult) => void;
  resetData: () => void;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => loadAppData());

  useEffect(() => {
    saveAppData(data);
  }, [data]);

  // 同一浏览器打开多个标签页时，让进度保持一致。
  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (event.key === STORAGE_KEY) setData(loadAppData());
    }
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const recordAttempt = useCallback((poemId: string, result: ComparisonResult) => {
    setData((previous) => applyAttempt(previous, poemId, result));
  }, []);

  const resetData = useCallback(() => {
    setData(clearAllData());
  }, []);

  const value = useMemo<AppDataContextValue>(
    () => ({ data, recordAttempt, resetData }),
    [data, recordAttempt, resetData],
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppDataContextValue {
  const context = useContext(AppDataContext);
  if (!context) throw new Error('useAppData 必须在 AppDataProvider 内使用');
  return context;
}
