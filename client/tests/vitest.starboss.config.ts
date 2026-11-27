import { defineConfig } from "vitest/config";
import base from "../../vitest.config";
export default defineConfig({ ...base, test: { ...base.test, include: [
  "server/starboss-web-*.spec.ts",
  "client/src/components/agentSubscription/*.starBossRegression.test.ts*",
  "client/src/components/agentSubscription/manualRetentionUI.test.tsx",
  "client/src/components/agentSubscription/starBossPrivateOnboarding.test.tsx",
  "server/invite-unified-presentation.test.ts",
  "server/ordinary-referral-annual-a.test.ts",
  "server/navigation-services-ui.test.tsx",
] } });
