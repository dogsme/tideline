// Tideline - MagicBlock integration layer.
// Honest status: the Anchor program in programs/tideline is written against
// the MagicBlock VRF SDK but is NOT deployed yet, so PROGRAM_ID stays null
// and no transaction is ever sent or simulated from this page. What does run
// live here: read-only health and slot checks against Solana devnet and the
// MagicBlock Ephemeral Rollup devnet endpoint, plus optional wallet connect.
// Constants below are copied from the MagicBlock docs (docs.magicblock.gg,
// VRF technical details, updated 2026-11-17) and the solana-vrf README.
window.TIDELINE_MB = {
  programId: null, // set after `anchor deploy` to devnet; see docs.html
  solanaDevnetRpc: "https://api.devnet.solana.com",
  erDevnetRpc: "https://devnet.magicblock.app",
  erRouter: "https://devnet-router.magicblock.app",
  // Oracle queues: base layer queue for Solana, delegated queue inside an ER.
  vrfQueueBase: "Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh",
  vrfQueueEphemeral: "5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc",
  erValidatorsDevnet: {
    asia: "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57",
    eu: "MEUGGrYPxKk17hCr7wpT6s8dtNokZj5U2L57vjYMS8e",
    us: "MUS3hc9TCw4cGC12vHNoYcCGzJG1txjgQLZWVoeNHNd",
    tee: "MTEWGuqxUpYZGFJQcp8tLN7x5v9BSeoFHYWQQ3n3xzo"
  },
  async rpc(url, method, params) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: params || [] })
    });
    if (!res.ok) throw new Error(method + " HTTP " + res.status);
    const body = await res.json();
    if (body.error) throw new Error(method + " " + JSON.stringify(body.error));
    return body.result;
  },
  // Real read-only probes. Returns what the endpoints actually answered.
  async probe() {
    const out = { solana: null, er: null, checkedAt: new Date() };
    try {
      out.solana = {
        health: await this.rpc(this.solanaDevnetRpc, "getHealth"),
        slot: await this.rpc(this.solanaDevnetRpc, "getSlot")
      };
    } catch (e) { out.solana = { error: String(e.message || e) }; }
    try {
      out.er = {
        health: await this.rpc(this.erDevnetRpc, "getHealth"),
        slot: await this.rpc(this.erDevnetRpc, "getSlot")
      };
    } catch (e) { out.er = { error: String(e.message || e) }; }
    return out;
  },
  wallet() {
    return (window.solana && window.solana.isPhantom) ? window.solana : null;
  },
  async connectWallet() {
    const w = this.wallet();
    if (!w) throw new Error("No Phantom wallet found in this browser.");
    const r = await w.connect();
    return r.publicKey.toString();
  }
};
