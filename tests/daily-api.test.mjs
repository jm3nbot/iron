import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";

const compiled = ts.transpileModule(readFileSync(new URL("../app/api/daily/route.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture(checks) {
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    from(table) {
      const filters = [];
      let remove = false;
      let range = [0, 1000];
      return {
        delete() { assert.equal(table, "daily_completions"); remove = true; return this; },
        eq(field, value) { filters.push(row => row[field] === value); return this; },
        select() { return this; }, order() { return this; }, gte() { return this; },
        range(start, end) { range = [start, end + 1]; return this; },
        then(resolve) {
          const result = table === "daily_completions" ? checks.filter(row => filters.every(f => f(row))) : [];
          if (remove) for (const row of result) checks.splice(checks.indexOf(row), 1);
          resolve({ data: result.slice(...range), error: null });
        },
      };
    },
  };
  const api = {};
  new Function("require", "exports", compiled)(name => {
    if (name === "@supabase/supabase-js") return { createClient: () => client };
    if (name === "@/lib/supabase-config") return { supabaseUrl:"http://test.invalid", supabasePublishableKey:"test" };
    throw new Error(name);
  }, api);
  return (method, body) => api[method](new Request("http://test.invalid/api/daily", {
    method, headers: { Authorization:"Bearer test" }, body: JSON.stringify(body),
  }));
}

test("unchecking is idempotent, limited to one account, day and routine, and cannot delete the routine", async () => {
  const check = { user_id:"owner", daily_id:"read", completion_date:"2026-12-13" };
  const preserved = [{...check,user_id:"other"}, {...check,completion_date:"2026-12-12"}, {...check,daily_id:"walk"}];
  const rows = [check, ...preserved];
  const request = fixture(rows);
  const undo = { action:"uncomplete", dailyId:"read", completionDate:"2026-12-13" };
  assert.equal((await request("DELETE", { action:"uncomplete", id:"read" })).status, 400);
  assert.equal((await request("DELETE", undo)).status, 200);
  assert.equal((await request("DELETE", undo)).status, 200);
  assert.deepEqual(rows, preserved);
});

test("daily history remains available beyond the first thousand completions", async () => {
  const rows = Array.from({length:1002}, (_,i) => ({daily_id:String(i),completion_date:"2026-12-13"}));
  const response = await fixture(rows)("GET");
  const data = await response.json();
  assert.equal(data.completions.length, 1002);
  assert.equal(data.completions.at(-1).dailyId, "1001");
});
