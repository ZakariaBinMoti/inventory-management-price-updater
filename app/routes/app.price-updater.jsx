import { json } from "@remix-run/node";
import {
  useLoaderData,
  useSubmit,
  useNavigation,
  useActionData,
  useSearchParams,
} from "@remix-run/react";
import { useState, useCallback, useEffect, useMemo } from "react";
import {
  Page,
  Card,
  Button,
  TextField,
  Banner,
  Spinner,
  Text,
  InlineStack,
  BlockStack,
  Box,
  Divider,
  Modal,
  Checkbox,
  Thumbnail,
  EmptyState,
  Select,
} from "@shopify/polaris";
import { ImageIcon } from "@shopify/polaris-icons";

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
  const url = new URL(request.url);

  const conditions = url.searchParams.get("conditions") || null;
  let collectionId =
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

  if (!collectionId && conditions) {
    try {
      const parsed = typeof conditions === "string" ? JSON.parse(conditions) : conditions;
      if (Array.isArray(parsed)) {
        const collCond = parsed.find((c) => c.field === "collection" && c.value);
        if (collCond) collectionId = collCond.value;
      }
    } catch (e) {}
  }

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

  // Build query and fetch matching products for live preview table
  const filtersObj = {
    conditions,
    collectionId,
    productType,
    vendor,
    tag,
    search,
    logic,
    filterType,
    filterValue,
  };
  const query = buildProductQuery(filtersObj);

  const isCollectionFilter = Boolean(collectionId);
  const queryTemplate = isCollectionFilter
    ? COLLECTION_PRODUCTS_FOR_PRICING_QUERY
    : PRODUCTS_FOR_PRICING_QUERY;
  const variables = isCollectionFilter
    ? { collectionId, first: 50, after: null, query: query || null }
    : { first: 50, after: null, query: query || null };

  let products = [];
  let totalVariants = 0;

  try {
    const response = await admin.graphql(queryTemplate, { variables });
    const data = await response.json();
    const productsData = data.data?.products || data.data?.collection?.products;

    if (productsData?.edges) {
      products = productsData.edges.map((edge) => {
        const p = { ...edge.node };
        p.variants = p.variants?.edges?.map((ve) => ve.node) || [];
        totalVariants += p.variants.length;
        return p;
      });
    }
  } catch (e) {
    console.error("Error loading pricing preview products:", e);
  }

  return json({
    products,
    totalVariants,
    collections,
    productTypes,
    vendors,
    tags,
    filters: filtersObj,
  });
};

// ─── Action ─────────────────────────────────────────────────────────

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");

  const conditions = formData.get("conditions") || null;
  const collectionId =
    formData.get("collectionId") ||
    (formData.get("filterType") === "collection" ? formData.get("filterValue") : "") ||
    "";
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
  const updateCompareAtPrice = formData.get("updateCompareAtPrice") === "true";

  const query = buildProductQuery({
    conditions,
    collectionId,
    productType,
    vendor,
    tag,
    search,
    logic,
    filterType,
    filterValue,
  });

  const isCollectionFilter = Boolean(collectionId);
  const queryTemplate = isCollectionFilter
    ? COLLECTION_PRODUCTS_FOR_PRICING_QUERY
    : PRODUCTS_FOR_PRICING_QUERY;
  const baseVariables = isCollectionFilter
    ? { collectionId, query: query || null }
    : { query: query || null };

  if (intent === "apply") {
    try {
      const allProducts = await fetchAllMatchingProducts(
        admin,
        queryTemplate,
        baseVariables
      );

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
  const {
    products = [],
    totalVariants = 0,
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
  const isSubmitting = navigation.state === "submitting";

  const [filters, setFilters] = useState(initialFilters || {});
  const [priceAction, setPriceAction] = useState("increase_percent");
  const [actionValue, setActionValue] = useState("");
  const [updateMainPrice, setUpdateMainPrice] = useState(true);
  const [updateCompareAtPrice, setUpdateCompareAtPrice] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showBanner, setShowBanner] = useState(true);

  useEffect(() => {
    if (actionData?.intent === "apply") {
      setShowBanner(true);
      setShowConfirmModal(false);
      if (actionData.success) {
        setActionValue("");
      }
    }
  }, [actionData]);

  const handleFilterApply = useCallback(() => {
    const params = new URLSearchParams();
    if (filters.conditions) params.set("conditions", filters.conditions);
    if (filters.collectionId) params.set("collectionId", filters.collectionId);
    if (filters.productType) params.set("productType", filters.productType);
    if (filters.vendor) params.set("vendor", filters.vendor);
    if (filters.tag) params.set("tag", filters.tag);
    if (filters.search) params.set("search", filters.search);
    if (filters.logic) params.set("logic", filters.logic);
    setSearchParams(params);
  }, [filters, setSearchParams]);

  const handleApply = useCallback(() => {
    const formData = new FormData();
    formData.set("intent", "apply");
    if (filters.conditions) formData.set("conditions", filters.conditions);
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
    setShowConfirmModal(false);
  }, [
    filters,
    priceAction,
    actionValue,
    updateMainPrice,
    updateCompareAtPrice,
    submit,
  ]);

  // Client-side instant live price calculator
  const calcLivePrice = useCallback(
    (currentPriceStr) => {
      const price = parseFloat(currentPriceStr || "0");
      const val = parseFloat(actionValue || "0");
      if (isNaN(price) || isNaN(val) || !actionValue) return null;

      switch (priceAction) {
        case "increase_percent":
          return (price * (1 + val / 100)).toFixed(2);
        case "decrease_percent":
          return Math.max(0, price * (1 - val / 100)).toFixed(2);
        case "increase_fixed":
          return (price + val).toFixed(2);
        case "decrease_fixed":
          return Math.max(0, price - val).toFixed(2);
        case "set_fixed":
          return Math.max(0, val).toFixed(2);
        case "round_to": {
          const integerPart = Math.floor(price);
          let decimalPart = val;
          if (val >= 1) decimalPart = val / Math.pow(10, String(val).length);
          return (integerPart + decimalPart).toFixed(2);
        }
        default:
          return price.toFixed(2);
      }
    },
    [priceAction, actionValue]
  );

  // Flatten products for compact table view
  const flatVariants = useMemo(() => {
    const rows = [];
    for (const p of products) {
      for (const v of p.variants) {
        rows.push({
          productId: p.id,
          productTitle: p.title,
          productImage: p.featuredImage?.url,
          variantId: v.id,
          variantTitle: v.title,
          sku: v.sku,
          price: v.price,
          compareAtPrice: v.compareAtPrice,
        });
      }
    }
    return rows;
  }, [products]);

  return (
    <Page
      fullWidth
      title="Bulk Price Updater"
      subtitle="Filter products with conditions, select a price action, and see instant live price previews in an ultra-compact table"
    >
      <BlockStack gap="400">
        {/* Banner */}
        {showBanner && actionData?.intent === "apply" && (
          <Banner
            title={actionData.success ? "Price Update Complete" : "Update Failed"}
            tone={actionData.success ? "success" : "critical"}
            onDismiss={() => setShowBanner(false)}
          >
            <p>{actionData.message}</p>
            {actionData.errors?.length > 0 && (
              <ul>
                {actionData.errors.map((err, i) => (
                  <li key={i}>
                    {err.field ? `${err.field}: ` : ""}
                    {err.message}
                  </li>
                ))}
              </ul>
            )}
          </Banner>
        )}

        {/* Smart Collection Conditions Builder */}
        <ProductFilter
          filters={filters}
          onFilterChange={setFilters}
          collections={collections}
          productTypes={productTypes}
          vendors={vendors}
          tags={tags}
        />

        {/* Compact Price Action Selection Bar */}
        <Card>
          <BlockStack gap="300">
            <InlineStack align="space-between" blockAlign="center" wrap>
              <InlineStack gap="300" blockAlign="center" wrap>
                <div style={{ width: "240px", minWidth: "200px" }}>
                  <Select
                    label="Price Action Type"
                    options={[
                      { label: "Increase by percentage (+%)", value: "increase_percent" },
                      { label: "Decrease by percentage (-%)", value: "decrease_percent" },
                      { label: "Increase by fixed amount (+$)", value: "increase_fixed" },
                      { label: "Decrease by fixed amount (-$)", value: "decrease_fixed" },
                      { label: "Set to fixed price ($)", value: "set_fixed" },
                      { label: "Round prices to nearest (.99, .00)", value: "round_to" },
                    ]}
                    value={priceAction}
                    onChange={setPriceAction}
                  />
                </div>

                <div style={{ width: "160px", minWidth: "130px" }}>
                  <TextField
                    label={priceAction === "round_to" ? "Ending digits (e.g. 99)" : "Value"}
                    type="number"
                    value={actionValue}
                    onChange={setActionValue}
                    placeholder={priceAction === "round_to" ? "99" : "e.g. 10"}
                    autoComplete="off"
                  />
                </div>

                <InlineStack gap="400" blockAlign="center">
                  <Checkbox
                    label="Main Price"
                    checked={updateMainPrice}
                    onChange={setUpdateMainPrice}
                  />
                  <Checkbox
                    label="Compare-at Price"
                    checked={updateCompareAtPrice}
                    onChange={setUpdateCompareAtPrice}
                  />
                </InlineStack>
              </InlineStack>

              <InlineStack gap="200" blockAlign="center">
                <Button onClick={handleFilterApply} variant="secondary">
                  Apply Filters
                </Button>
                <Button
                  variant="primary"
                  tone="critical"
                  onClick={() => setShowConfirmModal(true)}
                  disabled={
                    !actionValue ||
                    (!updateMainPrice && !updateCompareAtPrice) ||
                    isSubmitting ||
                    flatVariants.length === 0
                  }
                  loading={isSubmitting}
                >
                  Apply Changes to {totalVariants} Variants
                </Button>
              </InlineStack>
            </InlineStack>
          </BlockStack>
        </Card>

        {/* Live Filtered Products & Real-Time Price Preview Table */}
        <Card padding="0">
          <Box padding="300" background="bg-surface-secondary">
            <InlineStack align="space-between" blockAlign="center">
              <Text variant="bodyMd" fontWeight="bold">
                👁️ Live Price Preview: Showing {products.length} matching products ({flatVariants.length} variants)
              </Text>
              {actionValue && (
                <Badge tone="info">
                  Live calculation active: {priceAction.replace("_", " ")} ({actionValue})
                </Badge>
              )}
            </InlineStack>
          </Box>
          <Divider />

          {isLoading && !isSubmitting ? (
            <Box padding="800">
              <InlineStack align="center">
                <Spinner size="large" />
                <Text as="p">Loading matching products for price update...</Text>
              </InlineStack>
            </Box>
          ) : flatVariants.length === 0 ? (
            <EmptyState
              heading="No products match your conditions"
              image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
            >
              <p>Try adjusting your conditions or click "Apply Filters" above.</p>
            </EmptyState>
          ) : (
            <div className="spreadsheet-table-wrapper">
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th className="sticky-col-num" style={{ ...styles.th, ...styles.thNum }}>#</th>
                    <th className="sticky-col-img" style={{ ...styles.th, ...styles.thImage }}>Image</th>
                    <th className="sticky-col-info" style={{ ...styles.th, ...styles.thProduct }}>
                      Product & Variant
                    </th>
                    <th style={styles.thPrice}>Current Price</th>
                    <th style={styles.thPrice}>Current Compare-at</th>
                    <th style={{ ...styles.thPrice, background: "#f0f8ff" }}>
                      New Price (Live)
                    </th>
                    <th style={{ ...styles.thPrice, background: "#f0f8ff" }}>
                      New Compare-at (Live)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {flatVariants.map((row, index) => {
                    const liveMain = updateMainPrice ? calcLivePrice(row.price) : null;
                    const liveCompare = updateCompareAtPrice && row.compareAtPrice
                      ? calcLivePrice(row.compareAtPrice)
                      : null;

                    const isMainChanged = liveMain !== null && liveMain !== parseFloat(row.price).toFixed(2);
                    const isCompareChanged = liveCompare !== null && liveCompare !== parseFloat(row.compareAtPrice).toFixed(2);

                    return (
                      <tr
                        key={`${row.productId}-${row.variantId}`}
                        style={{
                          ...styles.tr,
                          ...(isMainChanged || isCompareChanged ? styles.trChanged : {}),
                        }}
                      >
                        <td className="sticky-col-num" style={{ ...styles.td, ...styles.tdNum }}>
                          {index + 1}
                        </td>
                        <td className="sticky-col-img" style={{ ...styles.td, ...styles.tdImage }}>
                          <Thumbnail
                            source={row.productImage || ImageIcon}
                            alt={row.productTitle}
                            size="small"
                          />
                        </td>
                        <td className="sticky-col-info" style={{ ...styles.td, ...styles.tdProduct }}>
                          <Text variant="bodySm" fontWeight="bold" truncate>
                            {row.productTitle}
                          </Text>
                          <Text variant="bodySm" tone="subdued" truncate>
                            {row.variantTitle !== "Default Title" ? row.variantTitle : "Standard"}
                          </Text>
                        </td>
                        <td style={styles.tdPrice}>
                          ${parseFloat(row.price || "0").toFixed(2)}
                        </td>
                        <td style={styles.tdPrice}>
                          {row.compareAtPrice
                            ? `$${parseFloat(row.compareAtPrice).toFixed(2)}`
                            : "—"}
                        </td>
                        <td
                          style={{
                            ...styles.tdPrice,
                            ...(isMainChanged ? styles.tdNewPrice : {}),
                          }}
                        >
                          {liveMain !== null ? (
                            <strong>${liveMain}</strong>
                          ) : (
                            <span style={{ color: "#8c9196" }}>—</span>
                          )}
                        </td>
                        <td
                          style={{
                            ...styles.tdPrice,
                            ...(isCompareChanged ? styles.tdNewPrice : {}),
                          }}
                        >
                          {liveCompare !== null ? (
                            <strong>${liveCompare}</strong>
                          ) : (
                            <span style={{ color: "#8c9196" }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </BlockStack>

      {/* Confirm Modal */}
      <Modal
        open={showConfirmModal}
        onClose={() => setShowConfirmModal(false)}
        title="Confirm Bulk Price Update"
        primaryAction={{
          content: `Update ${totalVariants} Variants`,
          onAction: handleApply,
          destructive: true,
          loading: isSubmitting,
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
                You are about to update prices for{" "}
                <strong>{totalVariants} variants</strong> across{" "}
                <strong>{products.length} products</strong> matching your conditions.
              </p>
            </Banner>
            <Text as="p">
              <strong>Action:</strong> {priceAction.replace("_", " ")} by{" "}
              <strong>{actionValue}</strong>
            </Text>
            <Text as="p">
              <strong>Updating:</strong>{" "}
              {[
                updateMainPrice ? "Main Price" : null,
                updateCompareAtPrice ? "Compare-at Price" : null,
              ]
                .filter(Boolean)
                .join(" and ")}
            </Text>
            <Text as="p" tone="subdued">
              This action modifies prices directly in Shopify and cannot be automatically undone.
            </Text>
          </BlockStack>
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
    fontSize: "12px",
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "San Francisco", "Segoe UI", Roboto, "Helvetica Neue", sans-serif',
  },
  th: {
    position: "sticky",
    top: 0,
    background: "#f6f6f7",
    borderBottom: "2px solid #e1e3e5",
    padding: "8px 10px",
    textAlign: "left",
    fontWeight: "600",
    color: "#4a4f54",
    fontSize: "11px",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    whiteSpace: "nowrap",
    zIndex: 1,
  },
  thNum: { width: "35px", textAlign: "center" },
  thImage: { width: "45px", textAlign: "center" },
  thProduct: { minWidth: "180px", maxWidth: "260px" },
  thPrice: {
    minWidth: "120px",
    padding: "8px 10px",
    textAlign: "right",
    background: "#f8f9fb",
    borderLeft: "1px solid #e1e3e5",
  },
  tr: {
    borderBottom: "1px solid #e1e3e5",
    transition: "background-color 0.15s ease",
  },
  trChanged: {
    backgroundColor: "#f4f8ff",
    borderLeft: "3px solid #2c6ecb",
  },
  td: {
    padding: "4px 8px",
    verticalAlign: "middle",
  },
  tdNum: { textAlign: "center", color: "#8c9196", verticalAlign: "middle" },
  tdImage: { padding: "2px 4px", verticalAlign: "middle", textAlign: "center" },
  tdProduct: { minWidth: "180px", maxWidth: "260px", verticalAlign: "middle" },
  tdPrice: {
    minWidth: "120px",
    padding: "4px 10px",
    textAlign: "right",
    verticalAlign: "middle",
    borderLeft: "1px solid #e1e3e5",
    fontVariantNumeric: "tabular-nums",
  },
  tdNewPrice: {
    backgroundColor: "#e3f1ff",
    color: "#004085",
    fontWeight: "bold",
  },
};
