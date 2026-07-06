/**
 * Pricing service.
 * Handles bulk price updates for product variants.
 */

const PRODUCT_VARIANTS_BULK_UPDATE = `
  mutation productVariantsBulkUpdate($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
    productVariantsBulkUpdate(productId: $productId, variants: $variants) {
      product {
        id
        title
      }
      productVariants {
        id
        price
        compareAtPrice
      }
      userErrors {
        field
        message
      }
    }
  }
`;

/**
 * Calculates the new price based on the action type.
 *
 * @param {number} currentPrice - The current price
 * @param {string} action - The price action type
 * @param {number} value - The action value
 * @returns {number} The new calculated price
 */
export function calculateNewPrice(currentPrice, action, value) {
  const price = parseFloat(currentPrice);
  const val = parseFloat(value);

  if (isNaN(price) || isNaN(val)) return price;

  switch (action) {
    case "increase_percent":
      return Math.round((price * (1 + val / 100)) * 100) / 100;
    case "decrease_percent":
      return Math.max(0, Math.round((price * (1 - val / 100)) * 100) / 100);
    case "increase_fixed":
      return Math.round((price + val) * 100) / 100;
    case "decrease_fixed":
      return Math.max(0, Math.round((price - val) * 100) / 100);
    case "set_fixed":
      return Math.max(0, Math.round(val * 100) / 100);
    case "round_to":
      if (val <= 0) return price;
      // Round to nearest value (e.g., .99 → 24.99, .00 → 25.00)
      const rounded = Math.round(price);
      const decimal = val < 1 ? val : val / 100;
      return Math.max(0, rounded - 1 + decimal);
    default:
      return price;
  }
}

/**
 * Applies bulk price updates to product variants.
 * Groups variants by product and calls productVariantsBulkUpdate per product.
 *
 * @param {Object} admin - Authenticated Shopify admin API client
 * @param {Array} items - Array of { productId, variantId, newPrice, newCompareAtPrice }
 * @returns {Object} { success, results, errors }
 */
export async function applyPriceUpdates(admin, items) {
  const results = [];
  const errors = [];

  // Group variants by product ID
  const productGroups = {};
  for (const item of items) {
    if (!productGroups[item.productId]) {
      productGroups[item.productId] = [];
    }
    productGroups[item.productId].push(item);
  }

  // Update each product's variants
  for (const [productId, variants] of Object.entries(productGroups)) {
    const variantInputs = variants.map((v) => {
      const input = { id: v.variantId };

      if (v.newPrice !== undefined && v.newPrice !== null) {
        input.price = String(v.newPrice);
      }
      if (v.newCompareAtPrice !== undefined) {
        input.compareAtPrice =
          v.newCompareAtPrice !== null ? String(v.newCompareAtPrice) : null;
      }

      return input;
    });

    try {
      const response = await admin.graphql(PRODUCT_VARIANTS_BULK_UPDATE, {
        variables: {
          productId,
          variants: variantInputs,
        },
      });

      const data = await response.json();
      const result = data.data?.productVariantsBulkUpdate;

      if (result?.userErrors?.length > 0) {
        errors.push(
          ...result.userErrors.map((e) => ({
            productId,
            field: e.field,
            message: e.message,
          }))
        );
      } else {
        results.push({
          productId,
          productTitle: result?.product?.title,
          variantsUpdated: result?.productVariants?.length || 0,
        });
      }
    } catch (error) {
      errors.push({
        productId,
        message: error.message || "Failed to update prices",
      });
    }
  }

  return {
    success: errors.length === 0,
    totalProductsUpdated: results.length,
    totalVariantsUpdated: results.reduce(
      (sum, r) => sum + r.variantsUpdated,
      0
    ),
    results,
    errors,
  };
}

/**
 * Fetches ALL products matching a filter (handles pagination internally).
 * Used for price updates where we need to process every matching product.
 *
 * @param {Object} admin - Authenticated Shopify admin API client
 * @param {string} query - GraphQL query string
 * @param {Object} variables - Query variables
 * @param {string} queryTemplate - The GraphQL query template to use
 * @returns {Array} All matching products
 */
export async function fetchAllMatchingProducts(
  admin,
  queryTemplate,
  baseVariables = {}
) {
  const allProducts = [];
  let hasNextPage = true;
  let cursor = null;

  while (hasNextPage) {
    const variables = {
      ...baseVariables,
      first: 25,
      after: cursor,
    };

    const response = await admin.graphql(queryTemplate, { variables });
    const data = await response.json();

    // Handle both direct products query and collection products query
    const productsData =
      data.data?.products || data.data?.collection?.products;

    if (!productsData?.edges) break;

    const products = productsData.edges.map((edge) => {
      const product = { ...edge.node };
      if (product.variants?.edges) {
        product.variants = product.variants.edges.map((ve) => ve.node);
      }
      return product;
    });

    allProducts.push(...products);

    hasNextPage = productsData.pageInfo?.hasNextPage || false;
    cursor = productsData.pageInfo?.endCursor || null;

    // Safety limit: max 2000 products to prevent infinite loops
    if (allProducts.length >= 2000) {
      hasNextPage = false;
    }
  }

  return allProducts;
}
