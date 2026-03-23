export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

// Returns the login page URL (home page with login dialog).
// returnPath and refCode are passed as query params.
export const getLoginUrl = (returnPath?: string, refCode?: string) => {
  const params = new URLSearchParams();
  params.set("showLogin", "1");
  if (returnPath) params.set("returnPath", returnPath);
  if (refCode) params.set("refCode", refCode);
  return `/?${params.toString()}`;
};
