import { noStateMutation } from "./no-state-mutation.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-state-mutation", noStateMutation, {
  valid: [
    { code: "function A() { const [items, setItems] = useState([]); setItems([...items, 1]); return items; }" },
    { code: "function A() { const [items] = useState([]); return items.map((x) => x); }" },
    { code: "function A() { const list = []; list.push(1); return list; }" },
  ],
  invalid: [
    { code: "function A() { const [items] = useState([]); items.push(1); return items; }", errors: [{ messageId: "mutation" }] },
    { code: "function A() { const [user] = useState({}); user.name = 'a'; return user; }", errors: [{ messageId: "mutation" }] },
    { code: "function A() { const [state] = useReducer(r, {}); delete state.key; return state; }", errors: [{ messageId: "mutation" }] },
  ],
});
