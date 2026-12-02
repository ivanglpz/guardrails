function hasMapCall(node) {
  if (node === null || typeof node !== "object") return false;
  if (
    node.type === "CallExpression" &&
    node.callee.type === "MemberExpression" &&
    !node.callee.computed &&
    node.callee.property.type === "Identifier" &&
    node.callee.property.name === "map"
  ) {
    return true;
  }
  return Object.entries(node)
    .filter(([key]) => key !== "parent")
    .some(([, child]) => (Array.isArray(child) ? child.some(hasMapCall) : hasMapCall(child)));
}

export const virtualizedLists = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      scrollMap: "This `ScrollView` renders a mapped list, so every item mounts at once. Use `FlatList` (or FlashList) with `data`, `renderItem` and `keyExtractor` so only visible rows are mounted.",
    },
  },
  create(context) {
    return {
      "JSXElement[openingElement.name.name='ScrollView']": (node) => {
        if (node.children.some(hasMapCall)) context.report({ node: node.openingElement, messageId: "scrollMap" });
      },
    };
  },
};
