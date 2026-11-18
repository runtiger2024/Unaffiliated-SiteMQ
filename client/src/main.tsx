import { trpc } from "@/lib/trpc";
import { UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import { getLoginUrl } from "./const";
import "./index.css";
import { feedbackFetch } from "./lib/operationFeedback";
import { isPrivateWebQuery, listenWebSessionReset, registerWebSessionCleaner, resetWebSession } from "./lib/v402W0/session";

const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
registerWebSessionCleaner(() => {
  const cancellation = queryClient.cancelQueries({ predicate: isPrivateWebQuery });
  queryClient.removeQueries({ predicate: isPrivateWebQuery });
  queryClient.getMutationCache().clear();
  return cancellation;
});
listenWebSessionReset(() => {
  void resetWebSession();
  queryClient.setQueryData([["auth", "me"], { type: "query" }], null);
  void queryClient.invalidateQueries({ queryKey: [["auth", "me"]] });
});

const redirectToLoginIfUnauthorized = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  if (typeof window === "undefined") return;

  const isUnauthorized = error.data?.code === "UNAUTHORIZED" || error.message === UNAUTHED_ERR_MSG;

  if (!isUnauthorized) return;

  void resetWebSession();
  window.location.href = getLoginUrl();
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Query Error]", error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Mutation Error]", error);
  }
});

// APP 環境（Capacitor 打包）使用 VITE_APP_API_URL 指向 Render 後端
// 網頁環境使用相對路徑 /api/trpc（前後端同一伺服器）
const API_BASE_URL = import.meta.env.VITE_APP_API_URL
  ? `${import.meta.env.VITE_APP_API_URL.replace(/\/$/, "")}/api/trpc`
  : "/api/trpc";

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: API_BASE_URL,
      transformer: superjson,
      fetch(input, init) {
        return feedbackFetch(input, init);
      },
    }),
  ],
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);
