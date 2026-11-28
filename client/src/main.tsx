import { trpc } from "@/lib/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { Capacitor } from "@capacitor/core";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import "./index.css";
import { feedbackFetch } from "./lib/operationFeedback";
import { clearPrivateAuthCache, handleAuthUnauthorized, resolveAuthApiUrl } from "./lib/managementAuth";
import { listenWebSessionReset, registerWebSessionCleaner, resetWebSession } from "./lib/v402W0/session";

const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
registerWebSessionCleaner(() => clearPrivateAuthCache(queryClient));
listenWebSessionReset(() => {
  void resetWebSession();
  queryClient.setQueryData([["auth", "me"], { type: "query" }], null);
  void queryClient.invalidateQueries({ queryKey: [["auth", "me"]] });
});

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    handleAuthUnauthorized(error, event.query.queryKey, queryClient, window.location);
    console.error("[API Query Error]", error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    handleAuthUnauthorized(error, event.mutation.options.mutationKey, queryClient, window.location);
    console.error("[API Mutation Error]", error);
  }
});

const API_BASE_URL = resolveAuthApiUrl(window.location, import.meta.env.VITE_APP_API_URL, Capacitor.isNativePlatform());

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
