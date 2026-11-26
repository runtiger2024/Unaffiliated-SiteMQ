import { createPrivateCloudinaryAdapter, createPrivateCloudinaryCredentialGetter, type PrivateCloudinaryDependencies, type PrivateCloudinaryPolicyProof } from './privateCloudinaryAdapter';
import type { PrivateObjectAdapter } from './privateVerificationObjects';

export interface PrivateCloudinaryFormalEvidence {
  /** Reader is supplied only by the trusted server composition, never an RPC/client/config boolean. */
  source: 'FORMAL_SERVER_OWNED_VERIFICATION';
  approvalReference: string;
  proof: PrivateCloudinaryPolicyProof;
}
export interface PrivateCloudinaryServerConfiguration {
  /** Independently confirmed existing account. Never derived from credentials or client input. */
  expectedCloudName: string;
  /** Read-only persisted formal evidence. Preserve original verifiedAt/expiresAt; NO implicit probes/writes. */
  evidenceReader?: { read(binding: { cloudName: string; credentialSha256: string }): Promise<PrivateCloudinaryFormalEvidence | null> };
}
export interface PrivateCloudinaryFactoryDependencies {
  getSettingByKey?: (key: string) => Promise<{ value: string | null } | null | undefined>;
  /** Explicit transport/clock seams for isolated tests or an approved server transport, not proof authority. */
  sdk?: PrivateCloudinaryDependencies['sdk'];
  request?: PrivateCloudinaryDependencies['request'];
  clock?: PrivateCloudinaryDependencies['clock'];
}
const readExistingSetting = async (key: string) => {
  const { getSettingByKey } = await import('../db');
  return getSettingByKey(key);
};

/** Factory is actually selected by completeStageRuntime. Construction has zero DB/provider IO.
 * Existing DB > individual ENV fallback is retained; a different account NEVER becomes approved.
 * Proof refresh needs a separately approved verifier. Reading an expired receipt cannot renew it.
 */
export function createConfiguredPrivateCloudinaryObjects(
  env: Record<string, string | undefined>,
  server?: PrivateCloudinaryServerConfiguration,
  dependencies: PrivateCloudinaryFactoryDependencies = {},
): PrivateObjectAdapter {
  const expectedCloudName = server?.expectedCloudName;
  const reader = server?.evidenceReader;
  return createPrivateCloudinaryAdapter({ expectedCloudName }, {
    getCredentials: createPrivateCloudinaryCredentialGetter(env, dependencies.getSettingByKey ?? readExistingSetting),
    sdk: dependencies.sdk, request: dependencies.request, clock: dependencies.clock,
    verifyPolicy: async binding => {
      // Never manufacture fresh timestamps, infer approval from ENV, or run synthetic mutations here.
      const evidence = reader ? await reader.read({ ...binding }) : null;
      if (!evidence || evidence.source !== 'FORMAL_SERVER_OWNED_VERIFICATION' ||
          !/^[A-Za-z0-9_-]{8,160}$/.test(evidence.approvalReference) ||
          /(?:synthetic|fake|test|candidate)/i.test(evidence.approvalReference) || !evidence.proof) return null;
      return { ...evidence.proof, checks: { ...evidence.proof.checks } };
    },
  });
}
