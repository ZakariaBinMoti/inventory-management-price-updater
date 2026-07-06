import { json } from "@remix-run/node";
import {
  useLoaderData,
  useSubmit,
  useNavigation,
  useActionData,
} from "@remix-run/react";
import { useState, useCallback, useEffect } from "react";
import {
  Page,
  Layout,
  Card,
  Button,
  TextField,
  RadioButton,
  Banner,
  Spinner,
  Text,
  InlineStack,
  BlockStack,
  Box,
  Divider,
  Badge,
  Modal,
  Checkbox,
  Thumbnail,
  EmptyState,
} from "@shopify/polaris";

import { authenticate } from "../shopify.server";
import {
  PRODUCTS_FOR_PRICING_QUERY,
  COLLECTION_PRODUCTS_FOR_PRICING_QUERY,
  COLLECTIONS_QUERY,
  PRODUCT_TYPES_QUERY,
  PRODUCT_VENDORS_QUERY,
  PRODUCT_TAGS_QUERY,
  buildProductQuery,
  normalizeEdges,
} from "../services/shopify-api.server";
import {
  calculateNewPrice,
  applyPriceUpdates,
  fetchAllMatchingProducts,
} from "../services/pricing.server";
import ProductFilter from "../components/ProductFilter";

// ─── Loader ─────────────────────────────────────────────────────────

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  // Fetch filter metadata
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

  return json({
    collections,
    productTypes,
    vendors,
    tags,
  });
};

// ─── Action ─────────────────────────────────────────────────────────

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");

  const collectionId = formData.get("collectionId") || (formData.get("filterType") === "collection" ? formData.get("filterValue") : "") || "";
  const productType = formData.get("productType") || "";
  const vendor = formData.get("vendor") || "";
  const tag = formData.get("tag") || "";
  const search = formData.get("search") || "";
  const logic = formData.get("logic") || "AND";
  const filterType = formData.get("filterType") || "all";
  const filterValue = formData.get("filterValue") || "";
  const priceAction = formData.get("priceAction");
  const actionValue = parseFloat(formData.get("actionValue") || "0");
  const updateMainPrice = formData.get("updateMainPrice") === "true";
  const updateCompareAtPrice =
    formData.get("updateCompareAtPrice") === "true";

  // Build query
  const query = buildProductQuery({ collectionId, productType, vendor, tag, search, logic, filterType, filterValue });

  // Determine which query template to use
  const isCollectionFilter = Boolean(collectionId);
  const queryTemplate = isCollectionFilter
    ? COLLECTION_PRODUCTS_FOR_PRICING_QUERY
    : PRODUCTS_FOR_PRICING_QUERY;

  const baseVariables = isCollectionFilter
    ? { collectionId, query: query || null }
    : { query: query || null };

  if (intent === "preview") {
    // Fetch matching products for preview (limit to first page)
    try {
      const variables = {
        ...baseVariables,
        first: 20,
        after: null,
      };

      const response = await admin.graphql(queryTemplate, { variables });
      const data = await response.json();

      const productsData =
        data.data?.products || data.data?.collection?.products;

      if (!productsData?.edges) {
        return json({
          intent: "preview",
          preview: [],
          totalCount: 0,
        });
      }

      const products = productsData.edges.map((edge) => {
        const product = { ...edge.node };
        product.variants = product.variants?.edges?.map((ve) => ve.node) || [];
        return product;
      });

      // Calculate preview prices
      const preview = [];
      for (const product of products) {
        for (const variant of product.variants) {
          const currentPrice = parseFloat(variant.price);
          const currentCompareAt = variant.compareAtPrice
            ? parseFloat(variant.compareAtPrice)
            : null;

          const newPrice = updateMainPrice
            ? calculateNewPrice(currentPrice, priceAction, actionValue)
            : currentPrice;

          const newCompareAt =
            updateCompareAtPrice && currentCompareAt !== null
              ? calculateNewPrice(currentCompareAt, priceAction, actionValue)
              : currentCompareAt;

          preview.push({
            productId: product.id,
            productTitle: product.title,
            productImage: product.featuredImage?.url || null,
            variantId: variant.id,
            variantTitle: variant.title,
            sku: variant.sku || "",
            displayName:
              product.variants.length > 1
                ? `${product.title} / ${variant.title}`
                : product.title,
            currentPrice,
            newPrice,
            currentCompareAt,
            newCompareAt,
            priceChanged: newPrice !== currentPrice,
          });
        }
      }

      return json({
        intent: "preview",
        preview,
        hasMore: productsData.pageInfo?.hasNextPage || false,
      });
    } catch (error) {
      return json({
        intent: "preview",
        error: error.message || "Failed to fetch products for preview.",
        preview: [],
      });
    }
  }

  if (intent === "apply") {
    try {
      // Fetch ALL matching products
      const allProducts = await fetchAllMatchingProducts(
        admin,
        queryTemplate,
        baseVariables
      );

      // Calculate new prices and build update items
      const updateItems = [];
      for (const product of allProducts) {
        for (const variant of product.variants) {
          const currentPrice = parseFloat(variant.price);
          const currentCompareAt = variant.compareAtPrice
            ? parseFloat(variant.compareAtPrice)
            : null;

          const item = {
            productId: product.id,
            variantId: variant.id,
          };

          if (updateMainPrice) {
            item.newPrice = calculateNewPrice(
              currentPrice,
              priceAction,
              actionValue
            );
          }

          if (updateCompareAtPrice && currentCompareAt !== null) {
            item.newCompareAtPrice = calculateNewPrice(
              currentCompareAt,
              priceAction,
              actionValue
            );
          }

          // Only include if something actually changes
          if (item.newPrice !== undefined || item.newCompareAtPrice !== undefined) {
            updateItems.push(item);
          }
        }
      }

      if (updateItems.length === 0) {
        return json({
          intent: "apply",
          success: false,
          message: "No prices to update.",
        });
      }

      // Apply updates
      const result = await applyPriceUpdates(admin, updateItems);

      return json({
        intent: "apply",
        success: result.success,
        message: result.success
          ? `Successfully updated prices for ${result.totalVariantsUpdated} variants across ${result.totalProductsUpdated} products.`
          : `Updated with ${result.errors.length} error(s).`,
        totalProducts: result.totalProductsUpdated,
        totalVariants: result.totalVariantsUpdated,
        errors: result.errors,
      });
    } catch (error) {
      return json({
        intent: "apply",
        success: false,
        message: error.message || "Failed to apply price updates.",
      });
    }
  }

  return json({ success: false, message: "Unknown action." });
};

// ─── Component ──────────────────────────────────────────────────────

export default function PriceUpdater() {
  const { collections, productTypes, vendors, tags } = useLoaderData();
  const actionData = useActionData();
  const submit = useSubmit();
  const navigation = useNavigation();

  const isLoading = navigation.state !== "idle";
  const isSubmitting = navigation.state === "submitting";

  // State
  const [filters, setFilters] = useState({});
  const [filterType, setFilterType] = useState("all");
  const [filterValue, setFilterValue] = useState("");
  const [priceAction, setPriceAction] = useState("increase_percent");
  const [actionValue, setActionValue] = useState("");
  const [updateMainPrice, setUpdateMainPrice] = useState(true);
  const [updateCompareAtPrice, setUpdateCompareAtPrice] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showResultBanner, setShowResultBanner] = useState(false);

  const preview =
    actionData?.intent === "preview" ? actionData.preview : null;
  const applyResult =
    actionData?.intent === "apply" ? actionData : null;

  useEffect(() => {
    if (applyResult) {
      setShowResultBanner(true);
      setShowConfirmModal(false);
    }
  }, [applyResult]);

  // ─── Handlers ───────────────────────────────────────────────

  const handlePreview = useCallback(() => {
    if (!actionValue) return;

    const formData = new FormData();
    formData.set("intent", "preview");
    formData.set("filterType", filterType);
    formData.set("filterValue", filterValue);
    if (filters.collectionId) formData.set("collectionId", filters.collectionId);
    if (filters.productType) formData.set("productType", filters.productType);
    if (filters.vendor) formData.set("vendor", filters.vendor);
    if (filters.tag) formData.set("tag", filters.tag);
    if (filters.search) formData.set("search", filters.search);
    if (filters.logic) formData.set("logic", filters.logic);
    formData.set("priceAction", priceAction);
    formData.set("actionValue", actionValue);
    formData.set("updateMainPrice", String(updateMainPrice));
    formData.set("updateCompareAtPrice", String(updateCompareAtPrice));
    submit(formData, { method: "post" });
  }, [
    filterType,
    filterValue,
    filters,
    priceAction,
    actionValue,
    updateMainPrice,
    updateCompareAtPrice,
    submit,
  ]);

  const handleApply = useCallback(() => {
    const formData = new FormData();
    formData.set("intent", "apply");
    formData.set("filterType", filterType);
    formData.set("filterValue", filterValue);
    if (filters.collectionId) formData.set("collectionId", filters.collectionId);
    if (filters.productType) formData.set("productType", filters.productType);
    if (filters.vendor) formData.set("vendor", filters.vendor);
    if (filters.tag) formData.set("tag", filters.tag);
    if (filters.search) formData.set("search", filters.search);
    if (filters.logic) formData.set("logic", filters.logic);
    formData.set("priceAction", priceAction);
    formData.set("actionValue", actionValue);
    formData.set("updateMainPrice", String(updateMainPrice));
    formData.set("updateCompareAtPrice", String(updateCompareAtPrice));
    submit(formData, { method: "post" });
  }, [
    filterType,
    filterValue,
    filters,
    priceAction,
    actionValue,
    updateMainPrice,
    updateCompareAtPrice,
    submit,
  ]);

  // ─── Price action label helper ──────────────────────────────

  const getPriceActionLabel = () => {
    switch (priceAction) {
      case "increase_percent":
        return `Increase by ${actionValue || "..."}%`;
      case "decrease_percent":
        return `Decrease by ${actionValue || "..."}%`;
      case "increase_fixed":
        return `Increase by $${actionValue || "..."}`;
      case "decrease_fixed":
        return `Decrease by $${actionValue || "..."}`;
      case "set_fixed":
        return `Set to $${actionValue || "..."}`;
      case "round_to":
        return `Round to .${actionValue || "..."}`;
      default:
        return "";
    }
  };

  const getValuePrefix = () => {
    if (
      priceAction === "increase_fixed" ||
      priceAction === "decrease_fixed" ||
      priceAction === "set_fixed"
    )
      return "$";
    return "";
  };

  const getValueSuffix = () => {
    if (
      priceAction === "increase_percent" ||
      priceAction === "decrease_percent"
    )
      return "%";
    return "";
  };

  // ─── Render ─────────────────────────────────────────────────

  return (
    <Page
      fullWidth
      title="Price Updater"
      subtitle="Update product prices in bulk"
    >
      <BlockStack gap="400">
        {/* Result Banner */}
        {showResultBanner && applyResult && (
          <Banner
            title={applyResult.success ? "Prices Updated" : "Error"}
            tone={applyResult.success ? "success" : "critical"}
            onDismiss={() => setShowResultBanner(false)}
          >
            <p>{applyResult.message}</p>
            {applyResult.errors?.length > 0 && (
              <ul>
                {applyResult.errors.map((err, i) => (
                  <li key={i}>
                    {err.productId}: {err.message}
                  </li>
                ))}
              </ul>
            )}
          </Banner>
        )}

        {/* Preview Error Banner */}
        {actionData?.intent === "preview" && actionData?.error && (
          <Banner title="Error loading preview" tone="critical">
            <p>{actionData.error}</p>
          </Banner>
        )}

        <Layout>
          {/* Left Column: Controls */}
          <Layout.Section>
            <BlockStack gap="400">
              {/* Step 1: Filter */}
              <Card>
                <BlockStack gap="400">
                  <InlineStack gap="200" blockAlign="center">
                    <div
                      style={{
                        ...stepBadgeStyle,
                        background: "#2c6ecb",
                      }}
                    >
                      1
                    </div>
                    <Text variant="headingMd" as="h2">
                      Select Products
                    </Text>
                  </InlineStack>
                  <Divider />
                  <ProductFilter
                    filters={filters}
                    onFilterChange={setFilters}
                    collections={collections}
                    productTypes={productTypes}
                    vendors={vendors}
                    tags={tags}
                  />
                </BlockStack>
              </Card>

              {/* Step 2: Price Action */}
              <Card>
                <BlockStack gap="400">
                  <InlineStack gap="200" blockAlign="center">
                    <div
                      style={{
                        ...stepBadgeStyle,
                        background: "#008060",
                      }}
                    >
                      2
                    </div>
                    <Text variant="headingMd" as="h2">
                      Price Action
                    </Text>
                  </InlineStack>
                  <Divider />
                  <BlockStack gap="200">
                    <RadioButton
                      label="Increase by percentage"
                      id="increase_percent"
                      checked={priceAction === "increase_percent"}
                      onChange={() => setPriceAction("increase_percent")}
                    />
                    <RadioButton
                      label="Decrease by percentage"
                      id="decrease_percent"
                      checked={priceAction === "decrease_percent"}
                      onChange={() => setPriceAction("decrease_percent")}
                    />
                    <RadioButton
                      label="Increase by fixed amount"
                      id="increase_fixed"
                      checked={priceAction === "increase_fixed"}
                      onChange={() => setPriceAction("increase_fixed")}
                    />
                    <RadioButton
                      label="Decrease by fixed amount"
                      id="decrease_fixed"
                      checked={priceAction === "decrease_fixed"}
                      onChange={() => setPriceAction("decrease_fixed")}
                    />
                    <RadioButton
                      label="Set to fixed price"
                      id="set_fixed"
                      checked={priceAction === "set_fixed"}
                      onChange={() => setPriceAction("set_fixed")}
                    />
                    <RadioButton
                      label="Round prices to nearest"
                      id="round_to"
                      checked={priceAction === "round_to"}
                      onChange={() => setPriceAction("round_to")}
                    />
                  </BlockStack>
                  <TextField
                    label="Value"
                    type="number"
                    value={actionValue}
                    onChange={setActionValue}
                    prefix={getValuePrefix()}
                    suffix={getValueSuffix()}
                    placeholder={
                      priceAction === "round_to"
                        ? "e.g. 99 for .99"
                        : "Enter value"
                    }
                    min="0"
                    autoComplete="off"
                    helpText={
                      priceAction === "round_to"
                        ? "Enter the decimal ending (e.g., 99 → prices become $X.99)"
                        : priceAction === "set_fixed"
                          ? "All matching variants will be set to this exact price"
                          : ""
                    }
                  />
                </BlockStack>
              </Card>

              {/* Step 3: Price Type */}
              <Card>
                <BlockStack gap="400">
                  <InlineStack gap="200" blockAlign="center">
                    <div
                      style={{
                        ...stepBadgeStyle,
                        background: "#b98900",
                      }}
                    >
                      3
                    </div>
                    <Text variant="headingMd" as="h2">
                      Which Prices to Update
                    </Text>
                  </InlineStack>
                  <Divider />
                  <BlockStack gap="200">
                    <Checkbox
                      label="Main Price (Selling Price)"
                      checked={updateMainPrice}
                      onChange={setUpdateMainPrice}
                    />
                    <Checkbox
                      label="Compare-at Price (Original/Strikethrough Price)"
                      checked={updateCompareAtPrice}
                      onChange={setUpdateCompareAtPrice}
                      helpText="Only updates variants that already have a compare-at price set"
                    />
                  </BlockStack>
                </BlockStack>
              </Card>

              {/* Action Buttons */}
              <div className="price-updater-actions" style={{ display: "flex", justifyContent: "flex-end", gap: "12px" }}>
                <Button
                  onClick={handlePreview}
                  disabled={!actionValue || (!updateMainPrice && !updateCompareAtPrice) || isSubmitting}
                  loading={isSubmitting && navigation.formData?.get("intent") === "preview"}
                >
                  Preview Changes
                </Button>
                <Button
                  variant="primary"
                  tone="critical"
                  onClick={() => setShowConfirmModal(true)}
                  disabled={!actionValue || (!updateMainPrice && !updateCompareAtPrice) || isSubmitting}
                >
                  Apply Changes
                </Button>
              </div>
            </BlockStack>
          </Layout.Section>

          {/* Right Column: Preview */}
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="400">
                <Text variant="headingMd" as="h2">
                  📋 Change Summary
                </Text>
                <Divider />

                {/* Summary */}
                <BlockStack gap="200">
                  <InlineStack align="space-between" wrap>
                    <Text tone="subdued">Filter:</Text>
                    <InlineStack gap="100" wrap>
                      {Object.entries(filters || {})
                        .filter(([k, v]) => v && k !== "logic" && k !== "filterType" && k !== "filterValue")
                        .map(([k, v]) => (
                          <Badge key={k}>{`${k}: ${v}`}</Badge>
                        ))}
                      {Object.entries(filters || {}).filter(([k, v]) => v && k !== "logic" && k !== "filterType" && k !== "filterValue").length === 0 && (
                        <Badge>All products</Badge>
                      )}
                    </InlineStack>
                  </InlineStack>
                  <InlineStack align="space-between">
                    <Text tone="subdued">Action:</Text>
                    <Text fontWeight="semibold">
                      {actionValue ? getPriceActionLabel() : "Not set"}
                    </Text>
                  </InlineStack>
                  <InlineStack align="space-between">
                    <Text tone="subdued">Main Price:</Text>
                    <Badge tone={updateMainPrice ? "success" : "new"}>
                      {updateMainPrice ? "Yes" : "No"}
                    </Badge>
                  </InlineStack>
                  <InlineStack align="space-between">
                    <Text tone="subdued">Compare-at:</Text>
                    <Badge tone={updateCompareAtPrice ? "success" : "new"}>
                      {updateCompareAtPrice ? "Yes" : "No"}
                    </Badge>
                  </InlineStack>
                </BlockStack>
              </BlockStack>
            </Card>

            {/* Preview Results */}
            {preview && preview.length > 0 && (
              <div style={{ marginTop: "16px" }}>
                <Card>
                  <BlockStack gap="300">
                    <Text variant="headingMd" as="h2">
                      👁️ Price Preview
                    </Text>
                    <Divider />

                    <div className="preview-table-wrapper">
                      <table style={previewTableStyles.table}>
                        <thead>
                          <tr>
                            <th style={previewTableStyles.th}>Product</th>
                            <th style={previewTableStyles.thPrice}>Current</th>
                            <th style={previewTableStyles.thArrow}></th>
                            <th style={previewTableStyles.thPrice}>New</th>
                          </tr>
                        </thead>
                        <tbody>
                          {preview.map((item, i) => (
                            <tr key={i} style={previewTableStyles.tr}>
                              <td style={previewTableStyles.td}>
                                <BlockStack gap="050">
                                  <Text variant="bodySm" fontWeight="semibold">
                                    {item.displayName}
                                  </Text>
                                  {item.sku && (
                                    <Text variant="bodySm" tone="subdued">
                                      SKU: {item.sku}
                                    </Text>
                                  )}
                                </BlockStack>
                              </td>
                              <td style={previewTableStyles.tdPrice}>
                                ${item.currentPrice.toFixed(2)}
                              </td>
                              <td style={previewTableStyles.tdArrow}>→</td>
                              <td
                                style={{
                                  ...previewTableStyles.tdPrice,
                                  ...(item.priceChanged
                                    ? previewTableStyles.tdPriceChanged
                                    : {}),
                                }}
                              >
                                ${item.newPrice.toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {actionData?.hasMore && (
                      <Banner tone="info">
                        <p>
                          Showing first {preview.length} variants. More products
                          will be affected when you apply changes.
                        </p>
                      </Banner>
                    )}
                  </BlockStack>
                </Card>
              </div>
            )}

            {preview && preview.length === 0 && (
              <div style={{ marginTop: "16px" }}>
                <Card>
                  <EmptyState
                    heading="No matching products"
                    image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                  >
                    <p>
                      No products match your current filter. Try adjusting your
                      filter settings.
                    </p>
                  </EmptyState>
                </Card>
              </div>
            )}
          </Layout.Section>
        </Layout>
      </BlockStack>

      {/* Confirmation Modal */}
      <Modal
        open={showConfirmModal}
        onClose={() => setShowConfirmModal(false)}
        title="⚠️ Confirm Price Update"
        primaryAction={{
          content: isSubmitting ? "Applying..." : "Yes, Apply Changes",
          destructive: true,
          loading: isSubmitting && navigation.formData?.get("intent") === "apply",
          onAction: handleApply,
        }}
        secondaryActions={[
          {
            content: "Cancel",
            onAction: () => setShowConfirmModal(false),
          },
        ]}
      >
        <Modal.Section>
          <BlockStack gap="300">
            <Banner tone="warning">
              <p>
                This action will permanently update prices. Please make sure
                you've reviewed the changes before proceeding.
              </p>
            </Banner>
            <BlockStack gap="200">
              <Text as="p">
                <strong>Action:</strong> {getPriceActionLabel()}
              </Text>
              <Text as="p">
                <strong>Filter:</strong>{" "}
                {filterType === "all"
                  ? "All products"
                  : `${filterType}: ${filterValue}`}
              </Text>
              <Text as="p">
                <strong>Updating:</strong>{" "}
                {[
                  updateMainPrice && "Main Price",
                  updateCompareAtPrice && "Compare-at Price",
                ]
                  .filter(Boolean)
                  .join(", ")}
              </Text>
            </BlockStack>
            <Text as="p" tone="critical" fontWeight="semibold">
              This cannot be automatically undone. Consider previewing changes
              first and noting current prices.
            </Text>
          </BlockStack>
        </Modal.Section>
      </Modal>
    </Page>
  );
}

// ─── Styles ─────────────────────────────────────────────────────────

const stepBadgeStyle = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: "24px",
  height: "24px",
  borderRadius: "50%",
  color: "#ffffff",
  fontSize: "12px",
  fontWeight: "700",
};

const previewTableStyles = {
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "12px",
  },
  th: {
    padding: "6px 8px",
    textAlign: "left",
    borderBottom: "1px solid #e1e3e5",
    color: "#6d7175",
    fontSize: "11px",
    fontWeight: "600",
    textTransform: "uppercase",
  },
  thPrice: {
    padding: "6px 8px",
    textAlign: "right",
    borderBottom: "1px solid #e1e3e5",
    color: "#6d7175",
    fontSize: "11px",
    fontWeight: "600",
    textTransform: "uppercase",
    whiteSpace: "nowrap",
  },
  thArrow: {
    padding: "6px 4px",
    textAlign: "center",
    borderBottom: "1px solid #e1e3e5",
    width: "20px",
  },
  tr: {
    borderBottom: "1px solid #f0f0f0",
  },
  td: {
    padding: "8px 8px",
    verticalAlign: "middle",
  },
  tdPrice: {
    padding: "8px 8px",
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  tdArrow: {
    padding: "8px 4px",
    textAlign: "center",
    color: "#8c9196",
  },
  tdPriceChanged: {
    color: "#2c6ecb",
    fontWeight: "600",
  },
};
