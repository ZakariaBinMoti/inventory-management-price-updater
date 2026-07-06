import { authenticate } from "../shopify.server";

// Handles incoming webhook events from Shopify
// Currently handles APP_UNINSTALLED to clean up session data
export const action = async ({ request }) => {
  const { topic, shop, session, admin } = await authenticate.webhook(request);

  if (!admin) {
    // The admin context isn't returned if the webhook fired after a shop was uninstalled.
    throw new Response();
  }

  switch (topic) {
    case "APP_UNINSTALLED":
      if (session) {
        // Clean up session data when the app is uninstalled
        // The session storage adapter handles this automatically
        console.log(`App uninstalled from ${shop}`);
      }
      break;
    case "CUSTOMERS_DATA_REQUEST":
    case "CUSTOMERS_REDACT":
    case "SHOP_REDACT":
      // Handle mandatory privacy webhooks
      // These are required for app store submission
      console.log(`Received ${topic} webhook for ${shop}`);
      break;
    default:
      throw new Response("Unhandled webhook topic", { status: 404 });
  }

  throw new Response();
};
