import { clientImportsServer } from "./client-imports-server.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("client-imports-server", clientImportsServer, {
  valid: [
    { code: "import { cookies } from 'next/headers';\nexport const a = cookies;" },
    { code: "'use client';\nimport { useState } from 'react';\nexport const a = useState;" },
  ],
  invalid: [
    { code: "'use client';\nimport { cookies } from 'next/headers';\nexport const a = cookies;", errors: [{ messageId: "server" }] },
    { code: "'use client';\nimport { db } from '@/server/db';\nexport const a = db;", errors: [{ messageId: "server" }] },
    { code: "'use client';\nimport fs from 'node:fs';\nexport const a = fs;", errors: [{ messageId: "server" }] },
  ],
});
