import { envThroughConfig } from "./env-through-config.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("env-through-config", envThroughConfig, {
  valid: [{ code: "const url = config.databaseUrl;" }, { code: "const env = other.env;" }],
  invalid: [
    { code: "const url = process.env.DATABASE_URL;", errors: [{ messageId: "env" }] },
    { code: "const all = { ...process.env };", errors: [{ messageId: "env" }] },
  ],
});
