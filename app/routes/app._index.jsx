import { json } from "@remix-run/node";
import { useLoaderData, Link } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  InlineStack,
  InlineGrid,
  Box,
  Button,
  Icon,
  Divider,
  Banner,
} from "@shopify/polaris";
import {
  InventoryIcon,
  CashDollarIcon,
  ProductIcon,
  ArrowRightIcon,
} from "@shopify/polaris-icons";

import { authenticate } from "../shopify.server";

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  // Fetch quick stats
  const response = await admin.graphql(`
    query getDashboardStats {
      productsCount {
        count
      }
      products(first: 1, query: "inventory_total:<5 AND inventory_total:>0") {
        edges {
          node { id }
        }
      }
    }
  `);

  const data = await response.json();

  return json({
    totalProducts: data.data?.productsCount?.count || 0,
  });
};

export default function Dashboard() {
  const { totalProducts } = useLoaderData();

  return (
    <Page fullWidth title="Dashboard">
      <BlockStack gap="500">
        {/* Welcome Banner */}
        <Banner tone="info" title="Welcome to Inventory Management & Price Updater">
          <p>
            Manage your product inventory and prices in bulk — all from one
            place. Use the navigation menu or the cards below to get started.
          </p>
        </Banner>

        {/* Stats Row */}
        <InlineGrid columns={{ xs: 1, sm: 2, md: 3 }} gap="400">
          <Card>
            <BlockStack gap="200">
              <InlineStack align="space-between" blockAlign="center">
                <Text variant="headingSm" as="h3" tone="subdued">
                  Total Products
                </Text>
                <Icon source={ProductIcon} tone="base" />
              </InlineStack>
              <Text variant="headingXl" as="p" fontWeight="bold">
                {totalProducts.toLocaleString()}
              </Text>
            </BlockStack>
          </Card>

          <Card>
            <BlockStack gap="200">
              <InlineStack align="space-between" blockAlign="center">
                <Text variant="headingSm" as="h3" tone="subdued">
                  Quick Action
                </Text>
                <Icon source={InventoryIcon} tone="success" />
              </InlineStack>
              <Text variant="headingMd" as="p">
                Inventory Management
              </Text>
              <Text variant="bodySm" as="p" tone="subdued">
                Update stock levels in bulk using the spreadsheet editor
              </Text>
              <Link to="/app/inventory">
                <Button icon={ArrowRightIcon} variant="primary">
                  Open Inventory
                </Button>
              </Link>
            </BlockStack>
          </Card>

          <Card>
            <BlockStack gap="200">
              <InlineStack align="space-between" blockAlign="center">
                <Text variant="headingSm" as="h3" tone="subdued">
                  Quick Action
                </Text>
                <Icon source={CashDollarIcon} tone="success" />
              </InlineStack>
              <Text variant="headingMd" as="p">
                Price Updater
              </Text>
              <Text variant="bodySm" as="p" tone="subdued">
                Update prices by percentage, fixed amount, or set new prices
              </Text>
              <Link to="/app/price-updater">
                <Button icon={ArrowRightIcon} variant="primary">
                  Open Price Updater
                </Button>
              </Link>
            </BlockStack>
          </Card>
        </InlineGrid>

        <Divider />

        {/* Feature Descriptions */}
        <Layout>
          <Layout.Section variant="oneHalf">
            <Card>
              <BlockStack gap="300">
                <InlineStack gap="200" blockAlign="center">
                  <Icon source={InventoryIcon} tone="info" />
                  <Text variant="headingMd" as="h2">
                    Inventory Management
                  </Text>
                </InlineStack>
                <Divider />
                <BlockStack gap="200">
                  <Text as="p" variant="bodyMd">
                    📊 <strong>Excel-like Spreadsheet</strong> — Edit inventory
                    quantities inline, just like a spreadsheet
                  </Text>
                  <Text as="p" variant="bodyMd">
                    🔍 <strong>Smart Filters</strong> — Filter by collection,
                    tags, title, product type, vendor, or SKU
                  </Text>
                  <Text as="p" variant="bodyMd">
                    📍 <strong>Location Support</strong> — Manage inventory
                    across multiple warehouse locations
                  </Text>
                  <Text as="p" variant="bodyMd">
                    ⌨️ <strong>Keyboard Navigation</strong> — Use Tab and
                    Enter to quickly move between cells
                  </Text>
                  <Text as="p" variant="bodyMd">
                    💾 <strong>Bulk Save</strong> — Update all changed
                    quantities with a single click
                  </Text>
                </BlockStack>
              </BlockStack>
            </Card>
          </Layout.Section>

          <Layout.Section variant="oneHalf">
            <Card>
              <BlockStack gap="300">
                <InlineStack gap="200" blockAlign="center">
                  <Icon source={CashDollarIcon} tone="info" />
                  <Text variant="headingMd" as="h2">
                    Price Updater
                  </Text>
                </InlineStack>
                <Divider />
                <BlockStack gap="200">
                  <Text as="p" variant="bodyMd">
                    📈 <strong>Percentage Adjustments</strong> — Increase or
                    decrease all prices by a percentage
                  </Text>
                  <Text as="p" variant="bodyMd">
                    💵 <strong>Fixed Amount</strong> — Add or subtract a fixed
                    dollar amount from prices
                  </Text>
                  <Text as="p" variant="bodyMd">
                    🎯 <strong>Set Fixed Price</strong> — Set all matching
                    products to the same price
                  </Text>
                  <Text as="p" variant="bodyMd">
                    🔄 <strong>Price Rounding</strong> — Round prices to
                    nearest .99, .00, etc.
                  </Text>
                  <Text as="p" variant="bodyMd">
                    👁️ <strong>Preview First</strong> — See all price changes
                    before applying them
                  </Text>
                  <Text as="p" variant="bodyMd">
                    🏷️ <strong>Compare-at Prices</strong> — Update both main
                    and compare-at prices
                  </Text>
                </BlockStack>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
