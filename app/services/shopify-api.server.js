/**
 * Shared GraphQL query helpers for the Shopify Admin API.
 * Used by both inventory and pricing services.
 */

// ─── Product Queries ────────────────────────────────────────────────

export const PRODUCTS_WITH_INVENTORY_QUERY = `
  query getProducts($first: Int!, $after: String, $query: String) {
    products(first: $first, after: $after, query: $query) {
      edges {
        node {
          id
          title
          handle
          productType
          vendor
          status
          featuredImage {
            url(transform: { maxWidth: 60, maxHeight: 60 })
            altText
          }
          variants(first: 50) {
            edges {
              node {
                id
                title
                sku
                price
                compareAtPrice
                displayName
                inventoryQuantity
                inventoryItem {
                  id
                  tracked
                  inventoryLevels(first: 10) {
                    edges {
                      node {
                        id
                        location {
                          id
                          name
                        }
                        quantities(names: ["available"]) {
                          name
                          quantity
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        endCursor
        startCursor
      }
    }
  }
`;

export const COLLECTION_PRODUCTS_QUERY = `
  query getCollectionProducts($collectionId: ID!, $first: Int!, $after: String, $query: String) {
    collection(id: $collectionId) {
      id
      title
      products(first: $first, after: $after, query: $query) {
        edges {
          node {
            id
            title
            handle
            productType
            vendor
            status
            featuredImage {
              url(transform: { maxWidth: 60, maxHeight: 60 })
              altText
            }
            variants(first: 50) {
              edges {
                node {
                  id
                  title
                  sku
                  price
                  compareAtPrice
                  displayName
                  inventoryQuantity
                  inventoryItem {
                    id
                    tracked
                    inventoryLevels(first: 10) {
                      edges {
                        node {
                          id
                          location {
                            id
                            name
                          }
                          quantities(names: ["available"]) {
                            name
                            quantity
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
        pageInfo {
          hasNextPage
          hasPreviousPage
          endCursor
          startCursor
        }
      }
    }
  }
`;

// ─── Pricing Specific Queries (No Inventory Fields to save Query Cost) ────

export const PRODUCTS_FOR_PRICING_QUERY = `
  query getProductsForPricing($first: Int!, $after: String, $query: String) {
    products(first: $first, after: $after, query: $query) {
      edges {
        node {
          id
          title
          handle
          productType
          vendor
          status
          featuredImage {
            url(transform: { maxWidth: 60, maxHeight: 60 })
            altText
          }
          variants(first: 50) {
            edges {
              node {
                id
                title
                sku
                price
                compareAtPrice
                displayName
              }
            }
          }
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        endCursor
        startCursor
      }
    }
  }
`;

export const COLLECTION_PRODUCTS_FOR_PRICING_QUERY = `
  query getCollectionProductsForPricing($collectionId: ID!, $first: Int!, $after: String, $query: String) {
    collection(id: $collectionId) {
      id
      title
      products(first: $first, after: $after, query: $query) {
        edges {
          node {
            id
            title
            handle
            productType
            vendor
            status
            featuredImage {
              url(transform: { maxWidth: 60, maxHeight: 60 })
              altText
            }
            variants(first: 50) {
              edges {
                node {
                  id
                  title
                  sku
                  price
                  compareAtPrice
                  displayName
                }
              }
            }
          }
        }
        pageInfo {
          hasNextPage
          hasPreviousPage
          endCursor
          startCursor
        }
      }
    }
  }
`;

// ─── Metadata Queries ───────────────────────────────────────────────

export const LOCATIONS_QUERY = `
  query getLocations {
    locations(first: 50) {
      edges {
        node {
          id
          name
          isActive
        }
      }
    }
  }
`;

export const COLLECTIONS_QUERY = `
  query getCollections($first: Int!) {
    collections(first: $first) {
      edges {
        node {
          id
          title
          handle
          productsCount {
            count
          }
        }
      }
    }
  }
`;

export const PRODUCT_TYPES_QUERY = `
  query getProductTypes {
    shop {
      productTypes(first: 250) {
        edges {
          node
        }
      }
    }
  }
`;

export const PRODUCT_VENDORS_QUERY = `
  query getProductVendors {
    shop {
      productVendors(first: 250) {
        edges {
          node
        }
      }
    }
  }
`;

export const PRODUCT_TAGS_QUERY = `
  query getProductTags {
    shop {
      productTags(first: 250) {
        edges {
          node
        }
      }
    }
  }
`;

// ─── Helper Functions ───────────────────────────────────────────────

/**
 * Builds a Shopify search query string from filter parameters.
 * @param {Object} filters - Filter parameters
 * @returns {string} Shopify query string
 */
export function buildProductQuery(filters) {
  if (!filters) return "";

  // Support legacy single filter fallback if no multi-condition fields are present
  if (
    !filters.tag &&
    !filters.productType &&
    !filters.vendor &&
    !filters.search &&
    filters.filterType &&
    filters.filterType !== "all" &&
    filters.filterValue
  ) {
    switch (filters.filterType) {
      case "tags":
        return `tag:${filters.filterValue}`;
      case "title":
        return `title:*${filters.filterValue}*`;
      case "type":
        return `product_type:${filters.filterValue}`;
      case "vendor":
        return `vendor:${filters.filterValue}`;
      case "sku":
        return `sku:*${filters.filterValue}*`;
      default:
        return "";
    }
  }

  const conditions = [];

  if (filters.tag) {
    const tags = filters.tag.split(",").map((t) => t.trim()).filter(Boolean);
    tags.forEach((t) => conditions.push(`tag:${t}`));
  }
  if (filters.productType) {
    conditions.push(`product_type:${filters.productType}`);
  }
  if (filters.vendor) {
    conditions.push(`vendor:${filters.vendor}`);
  }
  if (filters.search) {
    conditions.push(`(title:*${filters.search}* OR sku:*${filters.search}*)`);
  }

  if (conditions.length === 0) return "";
  const joiner = filters.logic === "OR" ? " OR " : " AND ";
  return conditions.join(joiner);
}

/**
 * Flattens the nested GraphQL product/variant/inventory structure
 * into flat rows suitable for the spreadsheet UI.
 */
export function flattenProductData(products, selectedLocationId) {
  const rows = [];

  for (const product of products) {
    for (const variant of product.variants) {
      // Find inventory level for the selected location
      const inventoryLevel = variant.inventoryItem?.inventoryLevels?.find(
        (level) => !selectedLocationId || level.location.id === selectedLocationId
      );

      const availableQty =
        inventoryLevel?.quantities?.find((q) => q.name === "available")
          ?.quantity ?? 0;

      rows.push({
        productId: product.id,
        productTitle: product.title,
        productImage: product.featuredImage?.url || null,
        productType: product.productType,
        vendor: product.vendor,
        variantId: variant.id,
        variantTitle: variant.title,
        sku: variant.sku || "",
        price: variant.price,
        compareAtPrice: variant.compareAtPrice,
        inventoryItemId: variant.inventoryItem?.id,
        tracked: variant.inventoryItem?.tracked ?? false,
        locationId: inventoryLevel?.location?.id || selectedLocationId,
        locationName: inventoryLevel?.location?.name || "",
        currentQuantity: availableQty,
        displayName:
          product.variants.length > 1
            ? `${product.title} / ${variant.title}`
            : product.title,
      });
    }
  }

  return rows;
}

/**
 * Groups products and their variants into a single row structure for the compact spreadsheet view.
 */
export function groupProductsForSpreadsheet(products, selectedLocationId) {
  return products.map((product) => {
    const variants = (product.variants || []).map((variant) => {
      const inventoryLevel = variant.inventoryItem?.inventoryLevels?.find(
        (level) => !selectedLocationId || level.location.id === selectedLocationId
      );
      const availableQty =
        inventoryLevel?.quantities?.find((q) => q.name === "available")
          ?.quantity ?? 0;

      return {
        variantId: variant.id,
        variantTitle: variant.title,
        sku: variant.sku || "",
        price: variant.price,
        compareAtPrice: variant.compareAtPrice,
        inventoryItemId: variant.inventoryItem?.id,
        tracked: variant.inventoryItem?.tracked ?? false,
        locationId: inventoryLevel?.location?.id || selectedLocationId,
        locationName: inventoryLevel?.location?.name || "",
        currentQuantity: availableQty,
        displayName: variant.title,
      };
    });

    return {
      productId: product.id,
      productTitle: product.title,
      productImage: product.featuredImage?.url || null,
      productType: product.productType || "",
      vendor: product.vendor || "",
      variants,
      totalInventory: variants.reduce((sum, v) => sum + v.currentQuantity, 0),
    };
  });
}

/**
 * Normalizes the GraphQL edges/nodes structure into a flat array.
 */
export function normalizeEdges(data) {
  if (!data?.edges) return [];
  return data.edges.map((edge) => {
    if (typeof edge.node !== "object" || edge.node === null) {
      return edge.node;
    }
    const node = { ...edge.node };
    // Recursively normalize nested edges
    for (const key of Object.keys(node)) {
      if (node[key]?.edges) {
        node[key] = normalizeEdges(node[key]);
      }
    }
    return node;
  });
}
