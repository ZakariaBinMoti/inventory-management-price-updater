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
  Layout,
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
  flattenProductData,
  normalizeEdges,
} from "../services/shopify-api.server";
import { setInventoryQuantities } from "../services/inventory.server";
import ProductFilter from "../components/ProductFilter";

// ─── Loader ─────────────────────────────────────────────────────────

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);

  // Parse query params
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

  // Use first active location as default if none selected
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
      id: c.id,
      title: c.title,
      productsCount: c.productsCount?.count,
    })
  );
  const productTypes = normalizeEdges(
    typesData.data?.shop?.productTypes
  ).filter(Boolean);
  const vendors = normalizeEdges(vendorsData.data?.shop?.productVendors).filter(
    Boolean
  );
  const tags = normalizeEdges(tagsData.data?.shop?.productTags).filter(Boolean);

  // Fetch products based on filter
  let products = [];
  let pageInfo = { hasNextPage: false, hasPreviousPage: false };

  if (filterType === "collection" && filterValue) {
    // Collection-based query
    const variables = {
      collectionId: filterValue,
      first: pageSize,
      after: direction === "next" ? cursor : null,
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
    // Standard products query with filter
    const query = buildProductQuery({ filterType, filterValue });
    const variables = {
      first: pageSize,
      after: direction === "next" ? cursor : null,
      query: query || null,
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

  // Flatten products into spreadsheet rows
  const rows = flattenProductData(products, selectedLocationId);

  return json({
    rows,
    pageInfo,
    locations: activeLocations,
    selectedLocationId,
    collections,
    productTypes,
    vendors,
    tags,
    filterType,
    filterValue,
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
    filterType: initialFilterType,
    filterValue: initialFilterValue,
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
  const [filterType, setFilterType] = useState(initialFilterType);
  const [filterValue, setFilterValue] = useState(initialFilterValue);
  const [changes, setChanges] = useState({}); // { "inventoryItemId:locationId": newQty }
  const [showBanner, setShowBanner] = useState(false);
  const [showDiscardModal, setShowDiscardModal] = useState(false);

  const inputRefs = useRef({});
  const changedCount = Object.keys(changes).length;

  // Show success/error banner after action
  useEffect(() => {
    if (actionData) {
      setShowBanner(true);
      if (actionData.success) {
        setChanges({});
      }
    }
  }, [actionData]);

  // ─── Handlers ───────────────────────────────────────────────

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

  const handleKeyDown = useCallback(
    (e, index) => {
      if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) {
        e.preventDefault();
        const nextIndex = index + 1;
        if (nextIndex < rows.length) {
          inputRefs.current[nextIndex]?.focus();
          inputRefs.current[nextIndex]?.select();
        }
      } else if (e.key === "Tab" && e.shiftKey) {
        e.preventDefault();
        const prevIndex = index - 1;
        if (prevIndex >= 0) {
          inputRefs.current[prevIndex]?.focus();
          inputRefs.current[prevIndex]?.select();
        }
      }
    },
    [rows.length]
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
    if (filterType !== "all") params.set("filterType", filterType);
    if (filterValue) params.set("filterValue", filterValue);
    if (selectedLocationId) params.set("locationId", selectedLocationId);
    setSearchParams(params);
    setChanges({});
  }, [filterType, filterValue, selectedLocationId, setSearchParams]);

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

  // ─── Status helpers ─────────────────────────────────────────

  const getStatusBadge = (quantity) => {
    if (quantity <= 0) return <Badge tone="critical">Out of stock</Badge>;
    if (quantity <= 5) return <Badge tone="warning">Low stock</Badge>;
    return <Badge tone="success">In stock</Badge>;
  };

  // ─── Render ─────────────────────────────────────────────────

  return (
    <Page
      title="Inventory Management"
      subtitle="Update product inventory quantities in bulk"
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
        {/* Success / Error Banner */}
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

        {/* Unsaved changes warning */}
        {changedCount > 0 && (
          <Banner tone="warning" title="Unsaved changes">
            <p>
              You have modified <strong>{changedCount}</strong> inventory{" "}
              {changedCount === 1 ? "item" : "items"}. Click "Save Changes" to
              apply updates.
            </p>
          </Banner>
        )}

        {/* Filters Card */}
        <Card>
          <BlockStack gap="400">
            <InlineStack align="space-between" blockAlign="end">
              <div style={{ flex: 1 }}>
                <ProductFilter
                  filterType={filterType}
                  filterValue={filterValue}
                  onFilterTypeChange={setFilterType}
                  onFilterValueChange={setFilterValue}
                  collections={collections}
                  productTypes={productTypes}
                  vendors={vendors}
                  tags={tags}
                />
              </div>
              <Button onClick={handleFilterApply} variant="primary">
                Apply Filter
              </Button>
            </InlineStack>

            {/* Location Selector */}
            {locations.length > 1 && (
              <>
                <Divider />
                <Select
                  label="Location"
                  options={locations.map((l) => ({
                    label: l.name,
                    value: l.id,
                  }))}
                  value={selectedLocationId}
                  onChange={handleLocationChange}
                />
              </>
            )}
          </BlockStack>
        </Card>

        {/* Spreadsheet */}
        <Card padding="0">
          {isLoading && !isSaving ? (
            <Box padding="800">
              <InlineStack align="center">
                <Spinner size="large" />
                <Text as="p">Loading inventory data...</Text>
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
            <div style={{ overflowX: "auto" }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={{ ...styles.th, ...styles.thNum }}>#</th>
                    <th style={{ ...styles.th, ...styles.thImage }}>Image</th>
                    <th style={{ ...styles.th, ...styles.thProduct }}>
                      Product / Variant
                    </th>
                    <th style={{ ...styles.th, ...styles.thSku }}>SKU</th>
                    <th style={{ ...styles.th, ...styles.thQty }}>Current</th>
                    <th style={{ ...styles.th, ...styles.thInput }}>New Qty</th>
                    <th style={{ ...styles.th, ...styles.thStatus }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => {
                    const key = `${row.inventoryItemId}:${row.locationId}`;
                    const isChanged = key in changes;
                    const displayQty = isChanged
                      ? changes[key].quantity
                      : row.currentQuantity;

                    return (
                      <tr
                        key={key}
                        style={{
                          ...styles.tr,
                          ...(isChanged ? styles.trChanged : {}),
                        }}
                      >
                        {/* Row number */}
                        <td style={{ ...styles.td, ...styles.tdNum }}>
                          <Text variant="bodySm" tone="subdued">
                            {index + 1}
                          </Text>
                        </td>

                        {/* Product image */}
                        <td style={{ ...styles.td, ...styles.tdImage }}>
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

                        {/* Product / Variant name */}
                        <td style={{ ...styles.td, ...styles.tdProduct }}>
                          <BlockStack gap="050">
                            <Text variant="bodyMd" fontWeight="semibold">
                              {row.displayName}
                            </Text>
                            {row.vendor && (
                              <Text variant="bodySm" tone="subdued">
                                {row.vendor}
                              </Text>
                            )}
                          </BlockStack>
                        </td>

                        {/* SKU */}
                        <td style={{ ...styles.td, ...styles.tdSku }}>
                          <Text variant="bodySm" tone="subdued">
                            {row.sku || "—"}
                          </Text>
                        </td>

                        {/* Current quantity */}
                        <td style={{ ...styles.td, ...styles.tdQty }}>
                          <Text variant="bodyMd">{row.currentQuantity}</Text>
                        </td>

                        {/* Editable new quantity */}
                        <td style={{ ...styles.td, ...styles.tdInput }}>
                          {row.tracked ? (
                            <input
                              ref={(el) => (inputRefs.current[index] = el)}
                              type="number"
                              min="0"
                              defaultValue={row.currentQuantity}
                              onChange={(e) =>
                                handleQuantityChange(
                                  row.inventoryItemId,
                                  row.locationId,
                                  row.currentQuantity,
                                  e.target.value
                                )
                              }
                              onKeyDown={(e) => handleKeyDown(e, index)}
                              onFocus={(e) => e.target.select()}
                              style={{
                                ...styles.input,
                                ...(isChanged ? styles.inputChanged : {}),
                              }}
                            />
                          ) : (
                            <Tooltip content="Inventory tracking is disabled for this variant">
                              <Text variant="bodySm" tone="subdued">
                                Not tracked
                              </Text>
                            </Tooltip>
                          )}
                        </td>

                        {/* Status badge */}
                        <td style={{ ...styles.td, ...styles.tdStatus }}>
                          {getStatusBadge(displayQty)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Footer: Pagination + Summary */}
        {rows.length > 0 && (
          <Card>
            <InlineStack align="space-between" blockAlign="center">
              <Text variant="bodySm" tone="subdued">
                Showing {rows.length} variants
                {changedCount > 0 && (
                  <>
                    {" "}
                    · <strong>{changedCount} modified</strong>
                  </>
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

      {/* Discard Confirmation Modal */}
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

// ─── Inline Styles (matching Polaris design tokens) ─────────────────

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
    padding: "10px 12px",
    textAlign: "left",
    fontWeight: "600",
    color: "#6d7175",
    fontSize: "11px",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    whiteSpace: "nowrap",
    zIndex: 1,
  },
  thNum: { width: "45px", textAlign: "center" },
  thImage: { width: "56px" },
  thProduct: { minWidth: "220px" },
  thSku: { width: "120px" },
  thQty: { width: "80px", textAlign: "right" },
  thInput: { width: "100px", textAlign: "center" },
  thStatus: { width: "100px", textAlign: "center" },
  tr: {
    borderBottom: "1px solid #f0f0f0",
    transition: "background-color 0.1s ease",
  },
  trChanged: {
    backgroundColor: "#f0f5ff",
    borderLeft: "3px solid #2c6ecb",
  },
  td: {
    padding: "8px 12px",
    verticalAlign: "middle",
  },
  tdNum: { textAlign: "center", color: "#8c9196" },
  tdImage: { padding: "6px 8px" },
  tdProduct: {},
  tdSku: {},
  tdQty: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
  tdInput: { textAlign: "center" },
  tdStatus: { textAlign: "center" },
  input: {
    width: "80px",
    padding: "6px 8px",
    border: "1px solid #c9cccf",
    borderRadius: "6px",
    textAlign: "right",
    fontSize: "13px",
    fontFamily: "inherit",
    background: "#ffffff",
    transition: "all 0.15s ease",
    outline: "none",
    fontVariantNumeric: "tabular-nums",
  },
  inputChanged: {
    backgroundColor: "#e3f1ff",
    borderColor: "#2c6ecb",
    fontWeight: "600",
    boxShadow: "0 0 0 1px #2c6ecb",
  },
};
