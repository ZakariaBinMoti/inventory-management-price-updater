import { json } from "@remix-run/node";
import {
  useLoaderData,
  useSubmit,
  useNavigation,
  useActionData,
  useSearchParams,
} from "@remix-run/react";
import { useState, useCallback, useRef, useEffect } from "react";
import {
  Page,
  Card,
  Button,
  Select,
  Badge,
  Banner,
  Spinner,
  Text,
  InlineStack,
  BlockStack,
  Box,
  Divider,
  Tooltip,
  Thumbnail,
  Modal,
  EmptyState,
} from "@shopify/polaris";
import { ImageIcon } from "@shopify/polaris-icons";
import { authenticate } from "../shopify.server";
import {
  PRODUCTS_WITH_INVENTORY_QUERY,
  COLLECTION_PRODUCTS_QUERY,
  LOCATIONS_QUERY,
  COLLECTIONS_QUERY,
  PRODUCT_TYPES_QUERY,
  PRODUCT_VENDORS_QUERY,
  PRODUCT_TAGS_QUERY,
  buildProductQuery,
  groupProductsForSpreadsheet,
  normalizeEdges,
} from "../services/shopify-api.server";
import { setInventoryQuantities } from "../services/inventory.server";
import ProductFilter from "../components/ProductFilter";

// ─── Loader ─────────────────────────────────────────────────────────

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);

  // Parse multi-condition filter params & legacy fallback
  const collectionId =
    url.searchParams.get("collectionId") ||
    (url.searchParams.get("filterType") === "collection"
      ? url.searchParams.get("filterValue")
      : "") ||
    "";
  const productType = url.searchParams.get("productType") || "";
  const vendor = url.searchParams.get("vendor") || "";
  const tag = url.searchParams.get("tag") || "";
  const search = url.searchParams.get("search") || "";
  const logic = url.searchParams.get("logic") || "AND";
  const filterType = url.searchParams.get("filterType") || "all";
  const filterValue = url.searchParams.get("filterValue") || "";

  const locationId = url.searchParams.get("locationId") || "";
  const cursor = url.searchParams.get("cursor") || null;
  const direction = url.searchParams.get("direction") || "next";
  const pageSize = 25;

  // Fetch locations
  const locationsResponse = await admin.graphql(LOCATIONS_QUERY);
  const locationsData = await locationsResponse.json();
  const locations = normalizeEdges(locationsData.data?.locations);

  const activeLocations = locations.filter((l) => l.isActive);
  const selectedLocationId = locationId || activeLocations[0]?.id || "";

  // Fetch filter metadata (collections, types, vendors, tags)
  const [collectionsRes, typesRes, vendorsRes, tagsRes] = await Promise.all([
    admin.graphql(COLLECTIONS_QUERY, { variables: { first: 250 } }),
    admin.graphql(PRODUCT_TYPES_QUERY),
    admin.graphql(PRODUCT_VENDORS_QUERY),
    admin.graphql(PRODUCT_TAGS_QUERY),
  ]);

  const [collectionsData, typesData, vendorsData, tagsData] = await Promise.all(
    [collectionsRes.json(), typesRes.json(), vendorsRes.json(), tagsRes.json()]
  );

  const collections = normalizeEdges(collectionsData.data?.collections).map(
    (c) => ({
      id: String(c.id),
      title: c.title,
      productsCount: c.productsCount?.count,
    })
  );
  const productTypes = normalizeEdges(typesData.data?.shop?.productTypes)
    .filter(Boolean)
    .map(String);
  const vendors = normalizeEdges(vendorsData.data?.shop?.productVendors)
    .filter(Boolean)
    .map(String);
  const tags = normalizeEdges(tagsData.data?.shop?.productTags)
    .filter(Boolean)
    .map(String);

  // Build query string from active filters
  const filtersObj = {
    collectionId,
    productType,
    vendor,
    tag,
    search,
    logic,
    filterType,
    filterValue,
  };
  const queryString = buildProductQuery(filtersObj);

  // Fetch products
  let products = [];
  let pageInfo = { hasNextPage: false, hasPreviousPage: false };

  if (collectionId) {
    const variables = {
      collectionId,
      first: pageSize,
      after: direction === "next" ? cursor : null,
      query: queryString || null,
    };
    const response = await admin.graphql(COLLECTION_PRODUCTS_QUERY, {
      variables,
    });
    const data = await response.json();
    const collectionProducts = data.data?.collection?.products;

    if (collectionProducts) {
      products = collectionProducts.edges.map((edge) => {
        const product = { ...edge.node };
        product.variants = product.variants?.edges?.map((ve) => {
          const variant = { ...ve.node };
          if (variant.inventoryItem?.inventoryLevels?.edges) {
            variant.inventoryItem.inventoryLevels =
              variant.inventoryItem.inventoryLevels.edges.map((le) => le.node);
          }
          return variant;
        });
        return product;
      });
      pageInfo = collectionProducts.pageInfo;
    }
  } else {
    const variables = {
      first: pageSize,
      after: direction === "next" ? cursor : null,
      query: queryString || null,
    };
    const response = await admin.graphql(PRODUCTS_WITH_INVENTORY_QUERY, {
      variables,
    });
    const data = await response.json();

    if (data.data?.products) {
      products = data.data.products.edges.map((edge) => {
        const product = { ...edge.node };
        product.variants = product.variants?.edges?.map((ve) => {
          const variant = { ...ve.node };
          if (variant.inventoryItem?.inventoryLevels?.edges) {
            variant.inventoryItem.inventoryLevels =
              variant.inventoryItem.inventoryLevels.edges.map((le) => le.node);
          }
          return variant;
        });
        return product;
      });
      pageInfo = data.data.products.pageInfo;
    }
  }

  // Group into compact product rows (1 row per product across columns)
  const rows = groupProductsForSpreadsheet(products, selectedLocationId);

  return json({
    rows,
    pageInfo,
    locations: activeLocations,
    selectedLocationId,
    collections,
    productTypes,
    vendors,
    tags,
    filters: filtersObj,
    cursor,
  });
};

// ─── Action ─────────────────────────────────────────────────────────

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "save") {
    const changesJson = formData.get("changes");
    const changes = JSON.parse(changesJson || "[]");

    if (changes.length === 0) {
      return json({ success: false, message: "No changes to save." });
    }

    const result = await setInventoryQuantities(admin, changes);

    return json({
      success: result.success,
      message: result.success
        ? `Successfully updated ${result.totalUpdated} inventory items.`
        : `Updated with ${result.errors.length} error(s).`,
      errors: result.errors,
      totalUpdated: result.totalUpdated,
    });
  }

  return json({ success: false, message: "Unknown action." });
};

// ─── Component ──────────────────────────────────────────────────────

export default function InventoryManagement() {
  const {
    rows,
    pageInfo,
    locations,
    selectedLocationId,
    collections,
    productTypes,
    vendors,
    tags,
    filters: initialFilters,
  } = useLoaderData();

  const actionData = useActionData();
  const submit = useSubmit();
  const navigation = useNavigation();
  const [searchParams, setSearchParams] = useSearchParams();

  const isLoading = navigation.state !== "idle";
  const isSaving =
    navigation.state === "submitting" &&
    navigation.formData?.get("intent") === "save";

  // State
  const [filters, setFilters] = useState(initialFilters || {});
  const [changes, setChanges] = useState({}); // { "inventoryItemId:locationId": newQty }
  const [showBanner, setShowBanner] = useState(false);
  const [showDiscardModal, setShowDiscardModal] = useState(false);

  const inputRefs = useRef({});
  const changedCount = Object.keys(changes).length;

  // Calculate max variants across loaded products for table columns
  const maxVariants = Math.max(
    1,
    ...rows.map((p) => (p.variants || []).length)
  );
  const variantHeaders = Array.from(
    { length: maxVariants },
    (_, i) => `Variant ${i + 1}`
  );

  useEffect(() => {
    if (actionData) {
      setShowBanner(true);
      if (actionData.success) {
        setChanges({});
      }
    }
  }, [actionData]);

  const handleQuantityChange = useCallback(
    (inventoryItemId, locationId, originalQty, newValue) => {
      const key = `${inventoryItemId}:${locationId}`;
      const newQty = newValue === "" ? 0 : parseInt(newValue, 10);

      if (isNaN(newQty)) return;

      if (newQty === originalQty) {
        setChanges((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      } else {
        setChanges((prev) => ({
          ...prev,
          [key]: {
            inventoryItemId,
            locationId,
            quantity: newQty,
          },
        }));
      }
    },
    []
  );

  const handleSave = useCallback(() => {
    const changesArray = Object.values(changes);
    const formData = new FormData();
    formData.set("intent", "save");
    formData.set("changes", JSON.stringify(changesArray));
    submit(formData, { method: "post" });
  }, [changes, submit]);

  const handleDiscard = useCallback(() => {
    setChanges({});
    setShowDiscardModal(false);
  }, []);

  const handleFilterApply = useCallback(() => {
    const params = new URLSearchParams();
    if (filters.collectionId) params.set("collectionId", filters.collectionId);
    if (filters.productType) params.set("productType", filters.productType);
    if (filters.vendor) params.set("vendor", filters.vendor);
    if (filters.tag) params.set("tag", filters.tag);
    if (filters.search) params.set("search", filters.search);
    if (filters.logic) params.set("logic", filters.logic);
    if (selectedLocationId) params.set("locationId", selectedLocationId);
    setSearchParams(params);
    setChanges({});
  }, [filters, selectedLocationId, setSearchParams]);

  const handleLocationChange = useCallback(
    (newLocationId) => {
      const params = new URLSearchParams(searchParams);
      params.set("locationId", newLocationId);
      setSearchParams(params);
      setChanges({});
    },
    [searchParams, setSearchParams]
  );

  const handlePageChange = useCallback(
    (direction) => {
      const params = new URLSearchParams(searchParams);
      params.set("direction", direction);
      if (direction === "next" && pageInfo.endCursor) {
        params.set("cursor", pageInfo.endCursor);
      } else if (direction === "previous" && pageInfo.startCursor) {
        params.set("cursor", pageInfo.startCursor);
      }
      setSearchParams(params);
      setChanges({});
    },
    [searchParams, setSearchParams, pageInfo]
  );

  const getStatusBadge = (quantity) => {
    if (quantity <= 0) return <Badge tone="critical">Out of stock</Badge>;
    if (quantity <= 5) return <Badge tone="warning">Low stock</Badge>;
    return <Badge tone="success">In stock</Badge>;
  };

  return (
    <Page
      fullWidth
      title="Inventory Management"
      subtitle="Compact Spreadsheet View: Update product & variant quantities horizontally in bulk"
      primaryAction={{
        content: isSaving ? "Saving..." : `Save Changes (${changedCount})`,
        disabled: changedCount === 0 || isSaving,
        loading: isSaving,
        onAction: handleSave,
      }}
      secondaryActions={
        changedCount > 0
          ? [
              {
                content: "Discard Changes",
                destructive: true,
                onAction: () => setShowDiscardModal(true),
              },
            ]
          : []
      }
    >
      <BlockStack gap="400">
        {showBanner && actionData && (
          <Banner
            title={actionData.success ? "Success" : "Error"}
            tone={actionData.success ? "success" : "critical"}
            onDismiss={() => setShowBanner(false)}
          >
            <p>{actionData.message}</p>
            {actionData.errors?.length > 0 && (
              <ul>
                {actionData.errors.map((err, i) => (
                  <li key={i}>{err.message}</li>
                ))}
              </ul>
            )}
          </Banner>
        )}

        {changedCount > 0 && (
          <Banner tone="warning" title="Unsaved changes">
            <p>
              You have modified <strong>{changedCount}</strong> inventory{" "}
              {changedCount === 1 ? "item" : "items"}. Click "Save Changes" to
              apply updates.
            </p>
          </Banner>
        )}

        {/* Multi-Condition Filters */}
        <ProductFilter
          filters={filters}
          onFilterChange={setFilters}
          collections={collections}
          productTypes={productTypes}
          vendors={vendors}
          tags={tags}
        />

        <Card>
          <InlineStack align="space-between" blockAlign="center" wrap>
            <InlineStack gap="300" blockAlign="center">
              <Button onClick={handleFilterApply} variant="primary">
                Apply Filters
              </Button>
              {locations.length > 1 && (
                <div style={{ width: "220px" }}>
                  <Select
                    label="Location"
                    labelHidden
                    options={locations.map((l) => ({
                      label: `📍 ${l.name}`,
                      value: String(l.id),
                    }))}
                    value={String(selectedLocationId)}
                    onChange={handleLocationChange}
                  />
                </div>
              )}
            </InlineStack>
            <Text variant="bodySm" tone="subdued">
              Showing <strong>{rows.length}</strong> products across{" "}
              <strong>{maxVariants}</strong> variant columns
            </Text>
          </InlineStack>
        </Card>

        {/* Compact Spreadsheet View */}
        <Card padding="0">
          {isLoading && !isSaving ? (
            <Box padding="800">
              <InlineStack align="center">
                <Spinner size="large" />
                <Text as="p">Loading compact inventory spreadsheet...</Text>
              </InlineStack>
            </Box>
          ) : rows.length === 0 ? (
            <EmptyState
              heading="No products found"
              image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
            >
              <p>
                Try adjusting your filters or check that your products have
                inventory tracking enabled.
              </p>
            </EmptyState>
          ) : (
            <div className="spreadsheet-table-wrapper">
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th className="sticky-col-num" style={{ ...styles.th, ...styles.thNum }}>#</th>
                    <th className="sticky-col-img" style={{ ...styles.th, ...styles.thImage }}>Image</th>
                    <th className="sticky-col-info" style={{ ...styles.th, ...styles.thProduct }}>
                      Product Info
                    </th>
                    {variantHeaders.map((header, idx) => (
                      <th
                        key={idx}
                        style={{
                          ...styles.th,
                          ...styles.thVariant,
                          borderLeft: "2px solid #e1e3e5",
                        }}
                      >
                        {header}
                      </th>
                    ))}
                    <th
                      style={{
                        ...styles.th,
                        ...styles.thTotal,
                        borderLeft: "2px solid #e1e3e5",
                      }}
                    >
                      Total Qty
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => {
                    // Check if any variant in this row is modified
                    const rowModified = row.variants.some((v) => {
                      const k = `${v.inventoryItemId}:${v.locationId}`;
                      return k in changes;
                    });

                    // Calculate live total for row
                    const liveTotal = row.variants.reduce((sum, v) => {
                      const k = `${v.inventoryItemId}:${v.locationId}`;
                      const q = k in changes ? changes[k].quantity : v.currentQuantity;
                      return sum + q;
                    }, 0);

                    return (
                      <tr
                        key={row.productId}
                        style={{
                          ...styles.tr,
                          ...(rowModified ? styles.trChanged : {}),
                        }}
                      >
                        <td className="sticky-col-num" style={{ ...styles.td, ...styles.tdNum }}>
                          <Text variant="bodySm" tone="subdued">
                            {index + 1}
                          </Text>
                        </td>

                        <td className="sticky-col-img" style={{ ...styles.td, ...styles.tdImage }}>
                          {row.productImage ? (
                            <Thumbnail
                              source={row.productImage}
                              alt={row.productTitle}
                              size="small"
                            />
                          ) : (
                            <Thumbnail
                              source={ImageIcon}
                              alt="No image"
                              size="small"
                            />
                          )}
                        </td>

                        <td className="sticky-col-info" style={{ ...styles.td, ...styles.tdProduct }}>
                          <BlockStack gap="050">
                            <Text variant="bodyMd" fontWeight="bold">
                              {row.productTitle}
                            </Text>
                            <InlineStack gap="100">
                              {row.vendor && (
                                <Badge tone="info">{row.vendor}</Badge>
                              )}
                              {row.productType && (
                                <Badge>{row.productType}</Badge>
                              )}
                            </InlineStack>
                          </BlockStack>
                        </td>

                        {/* Horizontal Variant Columns */}
                        {Array.from({ length: maxVariants }).map((_, vIdx) => {
                          const varItem = row.variants[vIdx];
                          if (!varItem) {
                            return (
                              <td
                                key={vIdx}
                                style={{
                                  ...styles.td,
                                  ...styles.tdVariantEmpty,
                                  borderLeft: "2px solid #f0f0f0",
                                }}
                              >
                                <Text tone="subdued">—</Text>
                              </td>
                            );
                          }

                          const k = `${varItem.inventoryItemId}:${varItem.locationId}`;
                          const isChanged = k in changes;
                          const displayQty = isChanged
                            ? changes[k].quantity
                            : varItem.currentQuantity;

                          return (
                            <td
                              key={vIdx}
                              style={{
                                ...styles.td,
                                ...styles.tdVariantCell,
                                borderLeft: "2px solid #e1e3e5",
                                backgroundColor: isChanged
                                  ? "#fff8db"
                                  : "transparent",
                              }}
                            >
                              <BlockStack gap="100">
                                <InlineStack
                                  align="space-between"
                                  blockAlign="center"
                                >
                                  <Text
                                    variant="bodySm"
                                    fontWeight="bold"
                                    truncate
                                  >
                                    {varItem.variantTitle !== "Default Title"
                                      ? varItem.variantTitle
                                      : "Standard"}
                                  </Text>
                                  {getStatusBadge(displayQty)}
                                </InlineStack>

                                {varItem.sku && (
                                  <Text variant="bodySm" tone="subdued">
                                    SKU: {varItem.sku}
                                  </Text>
                                )}

                                <div style={{ marginTop: "4px" }}>
                                  {varItem.tracked ? (
                                    <input
                                      type="number"
                                      min="0"
                                      defaultValue={varItem.currentQuantity}
                                      onChange={(e) =>
                                        handleQuantityChange(
                                          varItem.inventoryItemId,
                                          varItem.locationId,
                                          varItem.currentQuantity,
                                          e.target.value
                                        )
                                      }
                                      onFocus={(e) => e.target.select()}
                                      style={{
                                        ...styles.input,
                                        ...(isChanged
                                          ? styles.inputChanged
                                          : {}),
                                      }}
                                    />
                                  ) : (
                                    <Text variant="bodySm" tone="subdued">
                                      Not tracked
                                    </Text>
                                  )}
                                </div>
                              </BlockStack>
                            </td>
                          );
                        })}

                        {/* Total Stock */}
                        <td
                          style={{
                            ...styles.td,
                            ...styles.tdTotal,
                            borderLeft: "2px solid #e1e3e5",
                            fontWeight: "bold",
                            fontSize: "14px",
                          }}
                        >
                          {liveTotal}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {rows.length > 0 && (
          <Card>
            <InlineStack align="space-between" blockAlign="center">
              <Text variant="bodySm" tone="subdued">
                Showing {rows.length} products ·{" "}
                {changedCount > 0 && (
                  <strong>{changedCount} modified items</strong>
                )}
              </Text>
              <InlineStack gap="200">
                <Button
                  disabled={!pageInfo.hasPreviousPage || isLoading}
                  onClick={() => handlePageChange("previous")}
                >
                  ← Previous
                </Button>
                <Button
                  disabled={!pageInfo.hasNextPage || isLoading}
                  onClick={() => handlePageChange("next")}
                >
                  Next →
                </Button>
              </InlineStack>
            </InlineStack>
          </Card>
        )}
      </BlockStack>

      <Modal
        open={showDiscardModal}
        onClose={() => setShowDiscardModal(false)}
        title="Discard changes?"
        primaryAction={{
          content: "Discard",
          destructive: true,
          onAction: handleDiscard,
        }}
        secondaryActions={[
          {
            content: "Keep editing",
            onAction: () => setShowDiscardModal(false),
          },
        ]}
      >
        <Modal.Section>
          <Text as="p">
            You have <strong>{changedCount}</strong> unsaved change(s). Are you
            sure you want to discard them?
          </Text>
        </Modal.Section>
      </Modal>
    </Page>
  );
}

// ─── Styles ─────────────────────────────────────────────────────────

const styles = {
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "13px",
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "San Francisco", "Segoe UI", Roboto, "Helvetica Neue", sans-serif',
  },
  th: {
    position: "sticky",
    top: 0,
    background: "#f6f6f7",
    borderBottom: "2px solid #e1e3e5",
    padding: "12px 14px",
    textAlign: "left",
    fontWeight: "600",
    color: "#4a4f54",
    fontSize: "12px",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    whiteSpace: "nowrap",
    zIndex: 1,
  },
  thNum: { width: "45px", textAlign: "center" },
  thImage: { width: "60px", textAlign: "center" },
  thProduct: { minWidth: "240px", maxWidth: "320px" },
  thVariant: { minWidth: "180px", background: "#f8f9fb" },
  thTotal: { width: "100px", textAlign: "center", background: "#f0f2f5" },
  tr: {
    borderBottom: "1px solid #e1e3e5",
    transition: "background-color 0.15s ease",
  },
  trChanged: {
    backgroundColor: "#f4f8ff",
    borderLeft: "4px solid #2c6ecb",
  },
  td: {
    padding: "12px 14px",
    verticalAlign: "top",
  },
  tdNum: { textAlign: "center", color: "#8c9196", verticalAlign: "middle" },
  tdImage: { padding: "8px 10px", verticalAlign: "middle" },
  tdProduct: { minWidth: "240px", maxWidth: "320px", verticalAlign: "middle" },
  tdVariantCell: { minWidth: "180px", padding: "10px 12px" },
  tdVariantEmpty: { minWidth: "180px", textAlign: "center", verticalAlign: "middle", background: "#fafbfc" },
  tdTotal: { textAlign: "center", verticalAlign: "middle", fontVariantNumeric: "tabular-nums" },
  input: {
    width: "100%",
    padding: "6px 8px",
    border: "1px solid #c9cccf",
    borderRadius: "6px",
    textAlign: "right",
    fontSize: "14px",
    fontFamily: "inherit",
    background: "#ffffff",
    transition: "all 0.15s ease",
    outline: "none",
    fontVariantNumeric: "tabular-nums",
    boxSizing: "border-box",
  },
  inputChanged: {
    backgroundColor: "#e3f1ff",
    borderColor: "#2c6ecb",
    fontWeight: "bold",
    boxShadow: "0 0 0 1px #2c6ecb",
  },
};
