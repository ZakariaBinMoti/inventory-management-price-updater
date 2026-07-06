import { useCallback, useState, useEffect } from "react";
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
import { DeleteIcon, PlusIcon } from "@shopify/polaris-icons";

/**
 * Advanced Smart Collection Condition Builder
 * Replicates Shopify's Smart Collection rule builder (AND / OR logic across dynamic condition rows).
 */
export default function ProductFilter({
  filters = {},
  onFilterChange,
  collections = [],
  productTypes = [],
  vendors = [],
  tags = [],
}) {
  const [logic, setLogic] = useState(filters.logic || "AND");
  const [conditions, setConditions] = useState(() => getInitialConditions(filters));

  useEffect(() => {
    // If external filters change significantly, sync logic
    if (filters.logic && filters.logic !== logic) {
      setLogic(filters.logic);
    }
  }, [filters.logic]);

  function getInitialConditions(f) {
    if (f && f.conditions) {
      let conds = f.conditions;
      if (typeof conds === "string") {
        try {
          conds = JSON.parse(conds);
        } catch (e) {}
      }
      if (Array.isArray(conds) && conds.length > 0) return conds;
    }
    // Convert legacy fields if any exist
    const conds = [];
    if (f?.collectionId)
      conds.push({ id: "coll", field: "collection", operator: "equals", value: String(f.collectionId) });
    if (f?.tag)
      conds.push({ id: "tag", field: "tag", operator: "equals", value: String(f.tag) });
    if (f?.productType)
      conds.push({ id: "type", field: "type", operator: "equals", value: String(f.productType) });
    if (f?.vendor)
      conds.push({ id: "vendor", field: "vendor", operator: "equals", value: String(f.vendor) });
    if (f?.search)
      conds.push({ id: "search", field: "title", operator: "contains", value: String(f.search) });

    if (conds.length > 0) return conds;
    return [{ id: Date.now().toString(), field: "tag", operator: "equals", value: "" }];
  }

  const notifyChange = useCallback(
    (newConditions, newLogic) => {
      const collCond = newConditions.find((c) => c.field === "collection" && c.value);
      const collectionId = collCond ? collCond.value : "";

      onFilterChange({
        conditions: JSON.stringify(newConditions),
        logic: newLogic,
        collectionId: collectionId,
      });
    },
    [onFilterChange]
  );

  const handleLogicChange = (newLogic) => {
    setLogic(newLogic);
    notifyChange(conditions, newLogic);
  };

  const addRow = () => {
    const newRow = { id: Date.now().toString(), field: "tag", operator: "equals", value: "" };
    const updated = [...conditions, newRow];
    setConditions(updated);
    notifyChange(updated, logic);
  };

  const removeRow = (id) => {
    const updated = conditions.filter((c) => c.id !== id);
    // Always keep at least one empty condition row for good UI
    const finalConds =
      updated.length === 0
        ? [{ id: Date.now().toString(), field: "tag", operator: "equals", value: "" }]
        : updated;
    setConditions(finalConds);
    notifyChange(finalConds, logic);
  };

  const updateRow = (id, key, val) => {
    const updated = conditions.map((c) => {
      if (c.id !== id) return c;
      const next = { ...c, [key]: val };
      // Reset operator & value if field changes
      if (key === "field") {
        next.value = "";
        if (val === "title") next.operator = "contains";
        else if (val === "inventory_total" || val === "price") next.operator = "greater_than";
        else next.operator = "equals";
      }
      return next;
    });
    setConditions(updated);
    notifyChange(updated, logic);
  };

  const handleClearAll = () => {
    const defaultConds = [{ id: Date.now().toString(), field: "tag", operator: "equals", value: "" }];
    setConditions(defaultConds);
    setLogic("AND");
    notifyChange(defaultConds, "AND");
  };

  const getOperatorsForField = (field) => {
    switch (field) {
      case "title":
        return [
          { label: "contains", value: "contains" },
          { label: "is equal to", value: "equals" },
          { label: "starts with", value: "starts_with" },
        ];
      case "inventory_total":
      case "price":
        return [
          { label: "is greater than", value: "greater_than" },
          { label: "is less than", value: "less_than" },
          { label: "is equal to", value: "equals" },
        ];
      case "collection":
        return [{ label: "is equal to", value: "equals" }];
      default:
        // tag, type, vendor
        return [
          { label: "is equal to", value: "equals" },
          { label: "is not equal to", value: "not_equals" },
          { label: "contains", value: "contains" },
        ];
    }
  };

  const renderValueInput = (cond) => {
    switch (cond.field) {
      case "collection":
        return (
          <Select
            label="Value"
            labelHidden
            options={[
              { label: "Select collection...", value: "" },
              ...collections.map((c) => ({
                label: `${c.title} (${c.productsCount ?? ""})`,
                value: String(c.id),
              })),
            ]}
            value={String(cond.value || "")}
            onChange={(val) => updateRow(cond.id, "value", val)}
          />
        );
      case "type":
        return (
          <Select
            label="Value"
            labelHidden
            options={[
              { label: "Select product type...", value: "" },
              ...productTypes.map((t) => ({ label: String(t), value: String(t) })),
            ]}
            value={String(cond.value || "")}
            onChange={(val) => updateRow(cond.id, "value", val)}
          />
        );
      case "vendor":
        return (
          <Select
            label="Value"
            labelHidden
            options={[
              { label: "Select vendor...", value: "" },
              ...vendors.map((v) => ({ label: String(v), value: String(v) })),
            ]}
            value={String(cond.value || "")}
            onChange={(val) => updateRow(cond.id, "value", val)}
          />
        );
      case "tag":
        return (
          <Select
            label="Value"
            labelHidden
            options={[
              { label: "Select tag...", value: "" },
              ...tags.map((t) => ({ label: String(t), value: String(t) })),
            ]}
            value={String(cond.value || "")}
            onChange={(val) => updateRow(cond.id, "value", val)}
          />
        );
      case "inventory_total":
      case "price":
        return (
          <TextField
            label="Value"
            labelHidden
            type="number"
            placeholder={cond.field === "price" ? "e.g. 49.99" : "e.g. 10"}
            value={String(cond.value || "")}
            onChange={(val) => updateRow(cond.id, "value", val)}
            autoComplete="off"
          />
        );
      default:
        // title / sku
        return (
          <TextField
            label="Value"
            labelHidden
            placeholder="e.g. shirt, SKU-101..."
            value={String(cond.value || "")}
            onChange={(val) => updateRow(cond.id, "value", val)}
            autoComplete="off"
          />
        );
    }
  };

  const activeCount = conditions.filter((c) => c.value !== "").length;

  return (
    <Card>
      <BlockStack gap="400">
        <InlineStack align="space-between" blockAlign="center">
          <Text variant="headingMd" as="h3">
            Conditions
          </Text>
          {activeCount > 0 && (
            <Button variant="plain" onClick={handleClearAll}>
              Clear all ({activeCount})
            </Button>
          )}
        </InlineStack>

        {/* Top Match Logic Selector (like screenshot) */}
        <InlineStack gap="400" blockAlign="center" wrap>
          <Text variant="bodyMd" tone="subdued">
            Products must match:
          </Text>
          <InlineStack gap="400">
            <RadioButton
              label="all conditions"
              checked={logic === "AND"}
              id="logic-all"
              name="logic"
              onChange={() => handleLogicChange("AND")}
            />
            <RadioButton
              label="any condition"
              checked={logic === "OR"}
              id="logic-any"
              name="logic"
              onChange={() => handleLogicChange("OR")}
            />
          </InlineStack>
        </InlineStack>

        <Divider />

        {/* Condition Rows */}
        <BlockStack gap="300">
          {conditions.map((cond) => (
            <div
              key={cond.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                flexWrap: "wrap",
                background: "#f8f9fb",
                padding: "10px 12px",
                borderRadius: "8px",
                border: "1px solid #e1e3e5",
              }}
            >
              {/* 1. Field Selector */}
              <div style={{ width: "160px", flexGrow: 1, minWidth: "140px" }}>
                <Select
                  label="Condition Field"
                  labelHidden
                  options={[
                    { label: "Tag", value: "tag" },
                    { label: "Product type", value: "type" },
                    { label: "Vendor", value: "vendor" },
                    { label: "Collection", value: "collection" },
                    { label: "Title / SKU", value: "title" },
                    { label: "Inventory stock", value: "inventory_total" },
                    { label: "Price", value: "price" },
                  ]}
                  value={cond.field}
                  onChange={(val) => updateRow(cond.id, "field", val)}
                />
              </div>

              {/* 2. Operator Selector */}
              <div style={{ width: "160px", flexGrow: 1, minWidth: "140px" }}>
                <Select
                  label="Condition Operator"
                  labelHidden
                  options={getOperatorsForField(cond.field)}
                  value={cond.operator}
                  onChange={(val) => updateRow(cond.id, "operator", val)}
                />
              </div>

              {/* 3. Value Selector / Input */}
              <div style={{ width: "220px", flexGrow: 2, minWidth: "180px" }}>
                {renderValueInput(cond)}
              </div>

              {/* 4. Delete Button */}
              <div>
                <Button
                  icon={DeleteIcon}
                  variant="tertiary"
                  tone="critical"
                  onClick={() => removeRow(cond.id)}
                  accessibilityLabel="Remove condition"
                />
              </div>
            </div>
          ))}
        </BlockStack>

        {/* Add Condition Button */}
        <div>
          <Button icon={PlusIcon} onClick={addRow}>
            Add another condition
          </Button>
        </div>
      </BlockStack>
    </Card>
  );
}
