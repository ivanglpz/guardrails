export function hooksPluginOf(deps: ReadonlySet<string>, version: string | null): { readonly hooksPlugin: boolean; readonly hooksSetState: boolean } {
  const expoConfig = deps.has("eslint-config-expo");
  const present = deps.has("eslint-plugin-react-hooks") || version !== null || expoConfig;
  const major = version === null ? null : Number(version.split(".")[0]);
  return { hooksPlugin: present, hooksSetState: present && (major === null ? expoConfig : major >= 6) };
}
