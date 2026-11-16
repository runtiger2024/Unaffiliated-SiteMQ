/** Isolated provider boundary; callers and tests keep formatting/dispatch real. */
export function requestLinePush(init: RequestInit): Promise<Response> {
  return fetch("https://api.line.me/v2/bot/message/push", init);
}
