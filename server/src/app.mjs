/**
 * HTTP API of the M4 backend. Everything it serves is public chain data; it
 * never receives a secret or a note. Dependencies are injected so the routes
 * are testable without the chain.
 *
 *   GET  /api/state          pool UTxO + decoded datum + the three trees' leaves + the
 *                            nullifier sets (open, used, reclaimed loans; withdrawn shares)
 *   POST /api/loans-proof    MPF proof + new loans root for a repay or a reclaim (the
 *                            MPF library is Node-only, so the browser asks for it)
 *   GET  /api/utxos/:txHash  outputs of a transaction (for the browser's tx builder)
 *   GET  /api/cost-models    Plutus cost models of the current epoch (same)
 *   POST /api/evaluate {tx}  script budgets for a transaction built in the browser
 *   POST /api/submit   {tx}  submit a transaction signed in the browser
 *   POST /api/relay/borrow   relayer builds, pays and submits a borrow (see relayer.mjs)
 *   POST /api/relay/unlock   relayer builds, pays and submits an unlock
 *   POST /api/relay/withdraw relayer builds, pays and submits a lender withdrawal
 *   POST /api/events         anonymous usage counters (see analytics.mjs)
 *   GET  /api/analytics      the counters, public
 */
import Fastify from "fastify";
import rateLimit from "@fastify/rate-limit";
import { IndexLagError } from "./chain-service.mjs";
import { EVENT } from "./analytics.mjs";
import { classifyBuildError } from "./relayer.mjs";

// BigInt-safe JSON: every integer of the protocol goes out as a decimal string.
const toJson = (v) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

// trustProxy: behind a reverse proxy, take the client from X-Forwarded-For (for
// the rate limit only; addresses are never logged or stored).
export async function buildApp({ chain, txService, relayer, analytics, deployment, logger = false, trustProxy = false }) {
  // Unknown fields are refused, not silently dropped (Fastify's default).
  const app = Fastify({ logger, trustProxy, bodyLimit: 64 * 1024, ajv: { customOptions: { removeAdditional: false } } });
  await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof IndexLagError) return reply.code(503).header("retry-after", "5").send({ error: "indexing", message: err.message });
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: err.code || "bad_request", message: err.message });
    app.log.error(err);
    return reply.code(502).send({ error: "upstream", message: err.message });
  });

  app.get("/api/health", async () => ({ ok: true }));

  app.get("/api/state", async () => {
    const { pool, leaves, deposits, activity = [], at, sets } = await chain.state();
    return toJson({
      deployment: { network: deployment.network, policyId: deployment.policyId, poolAddress: deployment.poolAddress, collateralAddress: deployment.collateralAddress },
      pool: { utxo: pool.utxo, datum: pool.datum },
      leaves,
      sets: {
        loansRoot: sets.loansRoot, withdrawnRoot: sets.withdrawnRoot, openLoans: sets.openLoans,
        usedLoans: sets.usedLoans, reclaimedLoans: sets.reclaimedLoans, withdrawnNotes: sets.withdrawnNotes,
      },
      deposits,
      activity,
      indexedAt: at,
    });
  });

  // Outputs of a transaction, for the browser's transaction builder (reference
  // inputs such as the parked verification keys).
  app.get("/api/utxos/:txHash", {
    schema: { params: { type: "object", properties: { txHash: { type: "string", pattern: "^[0-9a-f]{64}$" } } } },
  }, async (req) => toJson(await txService.utxos(req.params.txHash)));

  // Plutus cost models of the current epoch: the browser's builder needs them for
  // the script integrity hash (Mesh's defaults may differ from the network's).
  app.get("/api/cost-models", async () => txService.costModels());

  // The loans-set proof for a repay (N open -> settled) or a reclaim (N absent ->
  // reclaimed), against the same snapshot /api/state serves. N is public in the
  // transaction moments later; the request is not logged with its sender.
  app.post("/api/loans-proof", {
    schema: {
      body: {
        type: "object", additionalProperties: false, required: ["kind", "nullifier"],
        properties: { kind: { enum: ["repay", "reclaim"] }, nullifier: { type: "string", pattern: "^[0-9]{1,80}$" } },
      },
    },
  }, async (req, reply) => {
    const { sets } = await chain.state();
    try {
      return toJson(await sets[req.body.kind](BigInt(req.body.nullifier)));
    } catch (e) {
      return reply.code(409).send({ error: "refused", message: e.message });
    }
  });

  const txBody = { body: { type: "object", required: ["tx"], properties: { tx: { type: "string", pattern: "^[0-9a-fA-F]+$", maxLength: 32768 } } } };
  // Right after a confirmation the evaluator may not know the new UTxOs yet:
  // answer 503 so the client asks again, as while the index lags.
  app.post("/api/evaluate", { schema: txBody }, async (req, reply) => {
    try {
      return toJson({ redeemers: await txService.evaluate(req.body.tx) });
    } catch (e) {
      if (classifyBuildError(e).code !== "evaluator_lag") throw e;
      return reply.code(503).header("retry-after", "5").send({ error: "evaluator_lag", message: "the evaluator has not caught up with the chain yet" });
    }
  });
  app.post("/api/submit", { schema: txBody }, async (req) => ({ txHash: await txService.submit(req.body.tx) }));

  if (relayer) {
    const relayLimit = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };
    app.post("/api/relay/borrow", relayLimit, async (req) => relayer.borrow(req.body));
    app.post("/api/relay/unlock", relayLimit, async (req) => relayer.unlock(req.body));
    app.post("/api/relay/withdraw", relayLimit, async (req) => relayer.withdraw(req.body));
  }

  if (analytics) {
    // One request carries the events of one step only, so a request never links two steps.
    app.post("/api/events", {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: { body: { type: "object", additionalProperties: false, required: ["events"], properties: { events: { type: "array", maxItems: 20, items: EVENT } } } },
    }, async (req, reply) => {
      for (const e of req.body.events) analytics.record(e);
      return reply.code(204).send();
    });
    app.get("/api/analytics", async () => analytics.summary());
  }
  return app;
}
