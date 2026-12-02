import { THRESHOLDS } from "../../../core/domain/thresholds.js";
import { own } from "../../js-ts/domain/catalog-specs.js";
import type { EslintSpec } from "../../js-ts/domain/catalog-specs.js";

const WEB_ONLY_IMPORTS: readonly string[] = ["react-dom", "react-dom/*", "next", "next/*", "node:*", "fs", "fs/*", "path", "child_process", "os", "react-native/Libraries/*", "react-native/Libraries/**"];

export const REACT_NATIVE_SPECS: readonly EslintSpec[] = Object.freeze([
  {
    id: "rn-no-heavy-inline-styles",
    title: "No heavy inline style objects",
    why: "An inline style object is rebuilt on every render and cannot be validated or reused; StyleSheet.create builds it once.",
    rules: [{ name: own("no-heavy-inline-styles"), options: () => [{ max: THRESHOLDS.inlineStyleProperties.value }], fix: "Move the style to `StyleSheet.create({ name: { ... } })` and reference it: `style={styles.name}`. Inline is allowed only for one or two dynamic values.", probe: "export const A = () => <View style={{ flex: 1, padding: 8, margin: 4 }} />;\n" }],
  },
  {
    id: "rn-virtualized-lists",
    title: "Lists are virtualized",
    why: "A ScrollView renders every child at once; a long list needs FlatList or FlashList to mount only what is visible.",
    rules: [{ name: own("virtualized-lists"), fix: "Replace `<ScrollView>{items.map(...)}</ScrollView>` with `<FlatList data={items} renderItem={...} keyExtractor={...} />` (or FlashList).", probe: "export const A = ({ items }: { items: string[] }) => <ScrollView>{items.map((item) => <Text key={item}>{item}</Text>)}</ScrollView>;\n" }],
  },
  {
    id: "rn-no-logic-in-render",
    title: "No logic inside JSX",
    why: "Filtering, sorting and multi-statement handlers inside JSX run on every render and hide what the component actually does.",
    rules: [{ name: own("no-logic-in-jsx"), fix: "Compute the value above the return (a derived const or a hook) and handle events with a named handler declared before the return.", probe: "export const A = ({ items }: { items: number[] }) => <List data={items.filter((item) => item > 1)} />;\n" }],
  },
  {
    id: "rn-native-import-limits",
    title: "Native code does not import web or Node modules",
    why: "react-dom, next and Node built-ins do not exist in the native runtime; the bundle fails or ships dead code.",
    rules: [{ name: "no-restricted-imports", options: () => [{ patterns: [{ group: WEB_ONLY_IMPORTS, message: "This module does not exist in React Native. Use a native equivalent (react-native, expo-*) or move the code to a web-only package." }] }], fix: "Remove the web/Node import; use the react-native or expo-* equivalent, or move that code to a web-only package." }],
  },
]);
