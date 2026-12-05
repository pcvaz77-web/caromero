import test from 'node:test';
import assert from 'node:assert/strict';
import {createExamUsageProof, verifyExamUsageProof} from '../../../supabase/functions/generate-siap-ai-draft/usage-proof.mjs';

test('proof de uso vincula a conta e a sessão e rejeita adulteração ou expiração', async () => {
  const userId='11111111-1111-4111-8111-111111111111';
  const sessionId='22222222-2222-4222-8222-222222222222';
  const secret='chave-de-teste';
  const now=Date.parse('2026-12-04T18:00:00Z');
  const proof=await createExamUsageProof(userId,sessionId,secret,now);
  assert.deepEqual(await verifyExamUsageProof(proof,secret,now),{userId,sessionId});
  assert.equal(await verifyExamUsageProof(proof.replace(userId,sessionId),secret,now),null);
  assert.equal(await verifyExamUsageProof(proof,'outra-chave',now),null);
  assert.equal(await verifyExamUsageProof(proof,secret,now+2*60*60*1000),null);
});
