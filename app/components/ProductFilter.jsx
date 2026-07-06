import { useCallback } from "react";
import {
  InlineStack,
  Select,
  TextField,
  Tag,
  BlockStack,
} from "@shopify/polaris";


/**
 * Shared product filter component used by both Inventory Management and Price Updater.
 *
 * Props:
 * - filterType: string - Current filter type (all, collection, tags, title, type, vendor, sku)
 * - filterValue: string - Current filter value
 * - onFilterTypeChange: (value) => void
 * - onFilterValueChange: (value) => void
 * - collections: Array<{ id, title }> - Available collections
 * - productTypes: Array<string> - Available product types
 * - vendors: Array<string> - Available vendors
 * - tags: Array<string> - Available tags
 * - compact: boolean - If true, renders in a more compact layout
 */
export default function ProductFilter({
  filterType = "all",
  filterValue = "",
  onFilterTypeChange,
  onFilterValueChange,
  collections = [],
  productTypes = [],
  vendors = [],
  tags = [],
  compact = false,
}) {
  const filterTypeOptions = [
    { label: "All Products", value: "all" },
    { label: "By Collection", value: "collection" },
    { label: "By Tags", value: "tags" },
    { label: "By Product Title", value: "title" },
    { label: "By Product Type", value: "type" },
    { label: "By Vendor", value: "vendor" },
    { label: "By SKU", value: "sku" },
  ];

  const handleFilterTypeChange = useCallback(
    (value) => {
      onFilterTypeChange(value);
      onFilterValueChange(""); // Reset value when type changes
    },
    [onFilterTypeChange, onFilterValueChange]
  );

  // Render the appropriate value input based on filter type
  const renderFilterValueInput = () => {
    switch (filterType) {
      case "all":
        return null;

      case "collection":
        return (
          <Select
            label="Collection"
            labelHidden
            options={[
              { label: "Select a collection...", value: "" },
              ...collections.map((c) => ({
                label: `${c.title} (${c.productsCount ?? ""})`,
                value: c.id,
              })),
            ]}
            value={filterValue}
            onChange={onFilterValueChange}
          />
        );

      case "tags":
        return (
          <Select
            label="Tag"
            labelHidden
            options={[
              { label: "Select a tag...", value: "" },
              ...tags.map((t) => ({ label: t, value: t })),
            ]}
            value={filterValue}
            onChange={onFilterValueChange}
          />
        );

      case "title":
        return (
          <TextField
            label="Search by title"
            labelHidden
            value={filterValue}
            onChange={onFilterValueChange}
            placeholder="Enter product title..."
            autoComplete="off"
            clearButton
            onClearButtonClick={() => onFilterValueChange("")}
          />
        );

      case "type":
        return (
          <Select
            label="Product Type"
            labelHidden
            options={[
              { label: "Select a product type...", value: "" },
              ...productTypes.map((t) => ({ label: t, value: t })),
            ]}
            value={filterValue}
            onChange={onFilterValueChange}
          />
        );

      case "vendor":
        return (
          <Select
            label="Vendor"
            labelHidden
            options={[
              { label: "Select a vendor...", value: "" },
              ...vendors.map((v) => ({ label: v, value: v })),
            ]}
            value={filterValue}
            onChange={onFilterValueChange}
          />
        );

      case "sku":
        return (
          <TextField
            label="Search by SKU"
            labelHidden
            value={filterValue}
            onChange={onFilterValueChange}
            placeholder="Enter SKU..."
            autoComplete="off"
            clearButton
            onClearButtonClick={() => onFilterValueChange("")}
          />
        );

      default:
        return null;
    }
  };

  return (
    <BlockStack gap="300">
      <InlineStack gap="300" align="start" blockAlign="end" wrap>
        <div style={{ minWidth: "200px" }}>
          <Select
            label="Filter products"
            options={filterTypeOptions}
            value={filterType}
            onChange={handleFilterTypeChange}
          />
        </div>
        {filterType !== "all" && (
          <div style={{ minWidth: "280px", flex: 1 }}>
            {renderFilterValueInput()}
          </div>
        )}
      </InlineStack>
      {filterType !== "all" && filterValue && (
        <InlineStack gap="200">
          <Tag onRemove={() => onFilterValueChange("")}>
            {filterType === "collection"
              ? collections.find((c) => c.id === filterValue)?.title ||
                filterValue
              : filterValue}
          </Tag>
        </InlineStack>
      )}
    </BlockStack>
  );
}
