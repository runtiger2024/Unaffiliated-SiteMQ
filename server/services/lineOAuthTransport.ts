export type LineTokenExchangeInput = {
  code: string;
  redirectUri: string;
  channelId: string;
  channelSecret: string;
};

/**
 * A failed transport has not consumed LINE's authorization code. Retry exactly
 * once for the observed transient TypeError, but never retry an HTTP response:
 * LINE may already have consumed that code and reports invalid_grant on reuse.
 */
export async function exchangeLineTokenWithSingleTransportRetry(input: LineTokenExchangeInput) {
  const submit = () => fetch("https://api.line.me/oauth2/v2.1/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: input.redirectUri,
      client_id: input.channelId,
      client_secret: input.channelSecret,
    }),
  });
  try {
    return await submit();
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    console.warn("[LINE Callback] Token exchange transport error; retrying once", { errorType: error.name });
    return submit();
  }
}
