# AGENTS.todo.md — Remaining work

Open work only. Completed items are deleted, not kept as `[x]`; completion history
lives in git. `AGENTS.md` is the binding contract — subagents must read it first.

- [ ] Blocked until a `@browser-ai/wllama` release stops pinning `@wllama/wllama` to
      exactly 3.6.1 (no override). Then upgrade wllama to 4.x, re-test the
      Ternary-Bonsai 2 `Q2_0` files, and add Ternary-Bonsai 2 2B, 4B and 9B, and
      restore the wllama build of LFM3 1.7B (`LiquidAI/LFM3-1.7B-GGUF`,
      `LFM3-1.7B-Q4_K_M.gguf`, 1.1 GB, `thinking: true`): wllama 3.6.1 fails with
      `unknown model architecture: 'lfm3'`, 4.0.0 knows it.
