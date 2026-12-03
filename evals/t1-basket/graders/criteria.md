---
type: llm
---

PASS if the reply contains two findings tagged [T1] for src/web/cart.ts: one for the identifier "basketTotal" on line 1, and one for the word "basket" in the string on line 5, each with the replacement "cart". FAIL if either finding is missing.
