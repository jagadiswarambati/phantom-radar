"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { StoreSummary } from "@/lib/data";

export interface ShellDateControl {
  dates: ReadonlyArray<string>;
  selectedDate: string;
  onSelectDate: (date: string) => void;
}

export interface ShellStoreControl {
  stores: ReadonlyArray<StoreSummary>;
  selectedStore: string;
  onSelectStore: (storeId: string) => void;
}

interface ShellContextValue {
  stores: ReadonlyArray<StoreSummary>;
  selectedStore: string;
  onSelectStore?: (storeId: string) => void;
  dates: ReadonlyArray<string>;
  selectedDate: string;
  onSelectDate?: (date: string) => void;
  onExportCsv: (() => void) | null;
  registerStoreControl: (ctrl: ShellStoreControl | null) => void;
  registerDateControl: (ctrl: ShellDateControl | null) => void;
  registerExportCsv: (fn: (() => void) | null) => void;
  openPalette: () => void;
  setPaletteOpener: (fn: () => void) => void;
}

const ShellContext = createContext<ShellContextValue>({
  stores: [],
  selectedStore: "",
  dates: [],
  selectedDate: "",
  onExportCsv: null,
  registerStoreControl: () => {},
  registerDateControl: () => {},
  registerExportCsv: () => {},
  openPalette: () => {},
  setPaletteOpener: () => {},
});

export function ShellProvider({ children }: { children: ReactNode }) {
  const [storeCtrl, setStoreCtrl] = useState<ShellStoreControl | null>(null);
  const [dateCtrl, setDateCtrl] = useState<ShellDateControl | null>(null);
  const [exportCsvFn, setExportCsvFn] = useState<(() => void) | null>(null);
  const openerRef = useRef<() => void>(() => {});

  const registerStoreControl = useCallback((ctrl: ShellStoreControl | null) => {
    setStoreCtrl(ctrl);
  }, []);

  const registerDateControl = useCallback((ctrl: ShellDateControl | null) => {
    setDateCtrl(ctrl);
  }, []);

  const registerExportCsv = useCallback((fn: (() => void) | null) => {
    setExportCsvFn(() => fn);
  }, []);

  const setPaletteOpener = useCallback((fn: () => void) => {
    openerRef.current = fn;
  }, []);

  const openPalette = useCallback(() => {
    openerRef.current();
  }, []);

  const value = useMemo<ShellContextValue>(
    () => ({
      stores: storeCtrl?.stores ?? [],
      selectedStore: storeCtrl?.selectedStore ?? "",
      onSelectStore: storeCtrl?.onSelectStore,
      dates: dateCtrl?.dates ?? [],
      selectedDate: dateCtrl?.selectedDate ?? "",
      onSelectDate: dateCtrl?.onSelectDate,
      onExportCsv: exportCsvFn,
      registerStoreControl,
      registerDateControl,
      registerExportCsv,
      openPalette,
      setPaletteOpener,
    }),
    [
      dateCtrl,
      exportCsvFn,
      openPalette,
      registerDateControl,
      registerExportCsv,
      registerStoreControl,
      setPaletteOpener,
      storeCtrl,
    ],
  );

  return (
    <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
  );
}

export function useShellContext() {
  return useContext(ShellContext);
}

/** Allows child pages inside `/app` to safely provide CSV export to the Command Palette. */
export function useRegisterPaletteCsvExport(fn: (() => void) | null) {
  const { registerExportCsv } = useShellContext();
  useEffect(() => {
    registerExportCsv(fn);
    return () => registerExportCsv(null);
  }, [fn, registerExportCsv]);
}
