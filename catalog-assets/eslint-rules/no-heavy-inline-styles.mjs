const MAX_INLINE_PROPERTIES = 2;

export const noHeavyInlineStyles = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      heavy: "This inline `style` object has {{count}} entries (the limit is " + MAX_INLINE_PROPERTIES + "). It is rebuilt on every render and cannot be reused. Move it to `StyleSheet.create({ name: { ... } })` and use `style={styles.name}`.",
    },
  },
  create(context) {
    return {
      "JSXAttribute[name.name='style'] > JSXExpressionContainer > ObjectExpression": (node) => {
        const count = node.properties.length;
        if (count > MAX_INLINE_PROPERTIES) context.report({ node, messageId: "heavy", data: { count: String(count) } });
      },
    };
  },
};
