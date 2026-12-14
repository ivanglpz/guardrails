export function routerDir(present: readonly string[]): string | null {
  return present.includes("src/app") ? "src/app" : present.includes("app") ? "app" : null;
}

export const routeGlobsFor = (appDir: string): readonly string[] => [`${appDir}/**/*.{ts,tsx,js,jsx}`];
