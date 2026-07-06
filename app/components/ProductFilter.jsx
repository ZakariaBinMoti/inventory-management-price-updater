import { useCallback, useState } from "react";
import {
  InlineStack,
  Select,
  TextField,
  Tag,
  BlockStack,
  Card,
  Button,
  Text,
  RadioButton,
  Box,
  Divider,
} from "@shopify/polaris";

/**
 * Multi-Condition Product Filter Component
 * Supports simultaneous filtering by Collection, Product Type, Vendor, Tags, and Search
 * with AND / OR logic.
 */
export default function ProductFilter({
  filters = {},
  onFilterChange,
  collections = [],
  productTypes = [],
  vendors = [],
  tags = [],
}) {
  const {
    collectionId = "",
    productType = "",
    vendor = "",
    tag = "",
    search = "",
    logic = "AND",
  } = filters;

  const handleFieldChange = useCallback(
    (field, value) => {
      onFilterChange({
        ...filters,
        [field]: value,
      });
    },
    [filters, onFilterChange]
  );

  const handleClearAll = useCallback(() => {
    onFilterChange({
      collectionId: "",
      productType: "",
      vendor: "",
      tag: "",
      search: "",
      logic: "AND",
    });
  }, [onFilterChange]);

  const activeFilterCount = [
    collectionId,
    productType,
    vendor,
    tag,
    search,
  ].filter(Boolean).length;

  return (
    <Card>
      <BlockStack gap="400">
        <InlineStack align="space-between" blockAlign="center">
          <Text variant="headingMd" as="h3">
            Filter Products
          </Text>
          {activeFilterCount > 0 && (
            <Button variant="plain" onClick={handleClearAll}>
              Clear all ({activeFilterCount})
            </Button>
          )}
        </InlineStack>

        <Box padding="200" background="bg-surface-secondary" borderRadius="200">
          <BlockStack gap="300">
            <Text variant="bodySm" fontWeight="bold">
              Match Logic:
            </Text>
            <InlineStack gap="400">
              <RadioButton
                label="Match ALL selected filters (AND)"
                checked={logic === "AND"}
                id="logic-and"
                name="logic"
                onChange={() => handleFieldChange("logic", "AND")}
              />
              <RadioButton
                label="Match ANY selected filter (OR)"
                checked={logic === "OR"}
                id="logic-or"
                name="logic"
                onChange={() => handleFieldChange("logic", "OR")}
              />
            </InlineStack>
          </BlockStack>
        </Box>

        <InlineStack gap="300" wrap>
          <div style={{ flex: "1 1 200px", minWidth: "180px" }}>
            <Select
              label="Collection"
              options={[
                { label: "All Collections", value: "" },
                ...collections.map((c) => ({
                  label: `${c.title} (${c.productsCount ?? ""})`,
                  value: String(c.id),
                })),
              ]}
              value={String(collectionId || "")}
              onChange={(val) => handleFieldChange("collectionId", val)}
            />
          </div>

          <div style={{ flex: "1 1 180px", minWidth: "160px" }}>
            <Select
              label="Product Type"
              options={[
                { label: "All Types", value: "" },
                ...productTypes.map((t) => ({ label: String(t), value: String(t) })),
              ]}
              value={String(productType || "")}
              onChange={(val) => handleFieldChange("productType", val)}
            />
          </div>

          <div style={{ flex: "1 1 180px", minWidth: "160px" }}>
            <Select
              label="Vendor"
              options={[
                { label: "All Vendors", value: "" },
                ...vendors.map((v) => ({ label: String(v), value: String(v) })),
              ]}
              value={String(vendor || "")}
              onChange={(val) => handleFieldChange("vendor", val)}
            />
          </div>

          <div style={{ flex: "1 1 180px", minWidth: "160px" }}>
            <Select
              label="Tag"
              options={[
                { label: "All Tags", value: "" },
                ...tags.map((t) => ({ label: String(t), value: String(t) })),
              ]}
              value={String(tag || "")}
              onChange={(val) => handleFieldChange("tag", val)}
            />
          </div>

          <div style={{ flex: "2 1 240px", minWidth: "200px" }}>
            <TextField
              label="Search Title or SKU"
              value={String(search || "")}
              onChange={(val) => handleFieldChange("search", val)}
              placeholder="e.g. shirt, SKU-101..."
              clearButton
              onClearButtonClick={() => handleFieldChange("search", "")}
              autoComplete="off"
            />
          </div>
        </InlineStack>

        {activeFilterCount > 0 && (
          <>
            <Divider />
            <InlineStack gap="200" wrap align="start" blockAlign="center">
              <Text variant="bodySm" tone="subdued">
                Active:
              </Text>
              {collectionId && (
                <Tag onRemove={() => handleFieldChange("collectionId", "")}>
                  {`Collection: ${
                    collections.find((c) => String(c.id) === String(collectionId))?.title ||
                    collectionId
                  }`}
                </Tag>
              )}
              {productType && (
                <Tag onRemove={() => handleFieldChange("productType", "")}>
                  {`Type: ${productType}`}
                </Tag>
              )}
              {vendor && (
                <Tag onRemove={() => handleFieldChange("vendor", "")}>
                  {`Vendor: ${vendor}`}
                </Tag>
              )}
              {tag && (
                <Tag onRemove={() => handleFieldChange("tag", "")}>
                  {`Tag: ${tag}`}
                </Tag>
              )}
              {search && (
                <Tag onRemove={() => handleFieldChange("search", "")}>
                  {`Search: "${search}"`}
                </Tag>
              )}
            </InlineStack>
          </>
        )}
      </BlockStack>
    </Card>
  );
}
