import { noHeavyInlineStyles } from "./no-heavy-inline-styles.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-heavy-inline-styles", noHeavyInlineStyles, {
  valid: [
    { code: "const a = <View style={styles.box} />;" },
    { code: "const a = <View style={{ opacity }} />;" },
    { code: "const a = <View style={{ flex: 1, opacity }} />;" },
  ],
  invalid: [
    { code: "const a = <View style={{ flex: 1, padding: 8, margin: 4 }} />;", errors: [{ messageId: "heavy" }] },
    { code: "const a = <View style={{ flex: 1, padding: 8 }} />;", options: [{ max: 1 }], errors: [{ messageId: "heavy" }] },
  ],
});
