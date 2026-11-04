import { useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { resolveBillingCategoryLabel } from "@shared/billingCategoryLabels";

export function useBillingCategoryLabel() {
  const { data } = trpc.calculator.config.useQuery(undefined, {
    staleTime: 60000,
    refetchOnMount: "always",
    retry: 1,
  });
  const categories = data?.rates.categories;

  return useCallback(
    (category: string | null | undefined) => resolveBillingCategoryLabel(category, categories),
    [categories],
  );
}
