import { authenticate } from "../shopify.server";

// This catch-all route handles all /auth/* requests
// including the OAuth callback from Shopify
export const loader = async ({ request }) => {
  await authenticate.admin(request);
  return null;
};
