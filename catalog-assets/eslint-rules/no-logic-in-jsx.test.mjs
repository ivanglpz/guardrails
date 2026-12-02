import { noLogicInJsx } from "./no-logic-in-jsx.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-logic-in-jsx", noLogicInJsx, {
  valid: [
    { code: "const a = <List data={visible} onPress={handlePress} />;" },
    { code: "const a = <Button onPress={() => open(id)} />;" },
    { code: "const a = <View>{items.map((i) => <Row key={i} />)}</View>;" },
  ],
  invalid: [
    { code: "const a = <List data={items.filter((i) => i > 1)} />;", errors: [{ messageId: "method" }] },
    { code: "const a = <Button onPress={() => { track(); open(id); }} />;", errors: [{ messageId: "handler" }] },
  ],
});
