import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("Global Better Together references three approved native font files",()=>{const css=source("src/index.css");for(const [w,n] of [[400,"Regular"],[500,"Medium"],[700,"Bold"]]){assert.ok(css.includes("BetterTogether-"+n+".otf"));assert.ok(css.includes("font-weight: "+w+";"));}for(const k of ["heading","body","display","mono"])assert.ok(css.includes('--font-'+k+': "Better Together"'));assert.ok(css.includes("font-synthesis: none"));assert.ok(!css.includes("fonts.googleapis.com"));});

test("original font weights and Tailwind configuration are preserved", () => {
  const css = source("src/index.css");
  const config = source("tailwind.config.js");
  const authLayout = source("src/components/AuthLayout.jsx");
  for (const key of ["heading", "body", "display", "mono"])
    assert.ok(config.includes(key + ": ['var(--font-" + key + ")']"), key);
  assert.ok(config.includes("fontFamily"));
  assert.ok(css.includes("@apply bg-shell text-foreground font-body antialiased"));
  assert.ok(authLayout.includes("text-3xl font-bold"));
});
