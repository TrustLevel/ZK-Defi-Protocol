// Reclaim circuit: a real Groth16 proof over the compiled circuit and its key.
// A collateral that never backed a loan is reclaimed with a proof that binds the
// spent commitment to its loan nullifier N, from one secret. Valid proofs verify;
// a wrong secret, a foreign commitment, a nullifier from another scope or a
// changed public signal do not.
// Run from circuits/:  node --test tests/reclaim.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as snarkjs from "snarkjs";
import {
  computeCommitment, computeNullifier, reclaimInput, EXTERNAL_NULLIFIER,
} from "../../packages/protocol/src/crypto.mjs";

const C = new URL("../", import.meta.url).pathname;
const WASM = C + "reclaim_proof_js/reclaim_proof.wasm";
const ZKEY = C + "keys/reclaim_proof_final.zkey";
const vkey = JSON.parse(readFileSync(C + "keys/verification_key_reclaim.json", "utf8"));

const secret = 987654321987654321987654321n;
const prove = (input) => snarkjs.groth16.fullProve(input, WASM, ZKEY);

after(async () => { await globalThis.curve_bls12381?.terminate(); });

test("reclaimInput derives the commitment and the loan nullifier of the borrow circuit", () => {
  const { commitment, nullifier, input } = reclaimInput({ secret });
  assert.equal(commitment, computeCommitment(secret));
  assert.equal(nullifier, computeNullifier(secret));
  assert.deepEqual(Object.keys(input).sort(), ["commitment", "external_nullifier", "loan_nullifier", "secret"]);
});

test("a valid reclaim verifies and exposes [commitment, loan_nullifier, external_nullifier]", async () => {
  const { commitment, nullifier, input } = reclaimInput({ secret });
  const { proof, publicSignals } = await prove(input);
  assert.deepEqual(publicSignals, [commitment.toString(), nullifier.toString(), EXTERNAL_NULLIFIER.toString()]);
  assert.equal(await snarkjs.groth16.verify(vkey, publicSignals, proof), true);
});

test("a changed public signal fails verification", async () => {
  const { input } = reclaimInput({ secret });
  const { proof, publicSignals } = await prove(input);
  for (let i = 0; i < publicSignals.length; i++) {
    const tampered = [...publicSignals];
    tampered[i] = (BigInt(tampered[i]) + 1n).toString();
    assert.equal(await snarkjs.groth16.verify(vkey, tampered, proof), false, `signal ${i}`);
  }
});

test("a wrong secret cannot produce a witness", async () => {
  const { input } = reclaimInput({ secret });
  await assert.rejects(prove({ ...input, secret: (secret + 1n).toString() }));
});

test("another deposit's commitment cannot be reclaimed with my secret", async () => {
  const { input } = reclaimInput({ secret });
  await assert.rejects(prove({ ...input, commitment: computeCommitment(secret + 1n).toString() }));
});

test("a nullifier from another scope cannot produce a witness", async () => {
  const { input } = reclaimInput({ secret });
  // the repay scope's nullifier of the same secret is not the loan nullifier
  await assert.rejects(prove({ ...input, external_nullifier: "8888" }));
});

test("the proof does not verify under the borrow or settlement key", async () => {
  const { input } = reclaimInput({ secret });
  const { proof, publicSignals } = await prove(input);
  for (const k of ["semaphore", "settlement"]) {
    const other = JSON.parse(readFileSync(C + `keys/verification_key_${k}.json`, "utf8"));
    const ok = await snarkjs.groth16.verify(other, publicSignals, proof).catch(() => false);
    assert.equal(ok, false, k);
  }
});
