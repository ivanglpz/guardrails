import { virtualizedLists } from "./virtualized-lists.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("virtualized-lists", virtualizedLists, {
  valid: [
    { code: "const a = <FlatList data={items} renderItem={render} />;" },
    { code: "const a = <ScrollView><Header /><Footer /></ScrollView>;" },
  ],
  invalid: [{ code: "const a = <ScrollView>{items.map((i) => <Row key={i} />)}</ScrollView>;", errors: [{ messageId: "scrollMap" }] }],
});
