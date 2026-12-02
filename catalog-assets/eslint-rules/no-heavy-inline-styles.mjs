const DEFAULT_MAX = 2;

export const noHeavyInlineStyles = {
  meta: {
    type: "problem",
    schema: [{ type: "object", properties: { max: { type: "integer" } }, additionalProperties: false }],
    messages: {
      heavy: "This inline `style` object has {{count}} entries (the limit is {{max}}). It is rebuilt on every render and cannot be reused. Move it to `StyleSheet.create({ name: { ... } })` and use `style={styles.name}`.",
    },
  },
  create(context) {
    const max = context.options[0]?.max ?? DEFAULT_MAX;
    return {
      "JSXAttribute[name.name='style'] > JSXExpressionContainer > ObjectExpression": (node) => {
        const count = node.properties.length;
        if (count > max) context.report({ node, messageId: "heavy", data: { count: String(count), max: String(max) } });
      },
    };
  },
};
