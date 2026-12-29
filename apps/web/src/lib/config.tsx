'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

/** Public configuration resolved on the server at request time and handed to the browser. */
export interface RuntimeConfig {
  apiUrl: string;
  siteUrl: string;
  googleClientId: string | null;
  appleClientId: string | null;
  mapStyleUrl: string;
}

const FALLBACK: RuntimeConfig = {
  apiUrl: 'http://localhost:8080',
  siteUrl: 'http://localhost:3000',
  googleClientId: null,
  appleClientId: null,
  mapStyleUrl: 'https://tiles.openfreemap.org/styles/liberty',
};

let current: RuntimeConfig = FALLBACK;
const ConfigContext = createContext<RuntimeConfig>(FALLBACK);

/** For non-React modules (API client, analytics). Only meaningful in the browser. */
export function getRuntimeConfig(): RuntimeConfig {
  return current;
}

function setRuntimeConfig(config: RuntimeConfig) {
  if (typeof window !== 'undefined') current = config;
}

export function ConfigProvider({ config, children }: { config: RuntimeConfig; children: ReactNode }) {
  // Set during the first render (not in an effect): child effects run before parent effects and may already call the API.
  useState(() => setRuntimeConfig(config));
  return <ConfigContext.Provider value={config}>{children}</ConfigContext.Provider>;
}

export function useConfig(): RuntimeConfig {
  return useContext(ConfigContext);
}
