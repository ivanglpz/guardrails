const HEAVY_METHODS = ["filter", "reduce", "sort", "flatMap", "toSorted"];

export const noLogicInJsx = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      method: "`{{name}}` runs inside JSX on every render. Compute the value above the return (a derived const or a hook) and pass the result in.",
      handler: "This handler has a multi-statement body inside JSX. Declare a named handler before the return and pass it: `onPress={handlePress}`.",
    },
  },
  create(context) {
    return {
      "JSXExpressionContainer CallExpression[callee.type='MemberExpression']": (node) => {
        const name = node.callee.property.type === "Identifier" ? node.callee.property.name : null;
        if (name !== null && HEAVY_METHODS.includes(name)) context.report({ node, messageId: "method", data: { name } });
      },
      "JSXAttribute > JSXExpressionContainer > ArrowFunctionExpression[body.type='BlockStatement']": (node) => {
        if (node.body.body.length > 1) context.report({ node, messageId: "handler" });
      },
    };
  },
};
