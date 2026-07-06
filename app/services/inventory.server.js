/**
 * Inventory management service.
 * Handles fetching inventory data and setting absolute inventory quantities.
 */

const INVENTORY_SET_QUANTITIES_MUTATION = `
  mutation inventorySetQuantities($input: InventorySetQuantitiesInput!) {
    inventorySetQuantities(input: $input) {
      inventoryAdjustmentGroup {
        id
        reason
        changes {
          name
          delta
          quantityAfterChange
        }
      }
      userErrors {
        field
        message
        code
      }
    }
  }
`;

/**
 * Sets absolute inventory quantities for multiple items at a specific location.
 * Uses the inventorySetQuantities mutation which sets exact values (not deltas).
 * Batches updates in groups of 250 (Shopify's limit per mutation call).
 *
 * @param {Object} admin - Authenticated Shopify admin API client
 * @param {Array} items - Array of { inventoryItemId, locationId, quantity }
 * @returns {Object} { success, results, errors }
 */
export async function setInventoryQuantities(admin, items) {
  const BATCH_SIZE = 250;
  const results = [];
  const errors = [];

  // Split items into batches of 250
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);

    const quantities = batch.map((item) => ({
      inventoryItemId: item.inventoryItemId,
      locationId: item.locationId,
      quantity: parseInt(item.quantity, 10),
    }));

    try {
      const response = await admin.graphql(INVENTORY_SET_QUANTITIES_MUTATION, {
        variables: {
          input: {
            name: "available",
            reason: "correction",
            ignoreCompareQuantity: true,
            quantities,
          },
        },
      });

      const data = await response.json();
      const result = data.data?.inventorySetQuantities;

      if (result?.userErrors?.length > 0) {
        errors.push(
          ...result.userErrors.map((e) => ({
            batch: Math.floor(i / BATCH_SIZE) + 1,
            field: e.field,
            message: e.message,
          }))
        );
      } else {
        results.push({
          batch: Math.floor(i / BATCH_SIZE) + 1,
          itemsUpdated: batch.length,
          adjustmentGroupId: result?.inventoryAdjustmentGroup?.id,
        });
      }
    } catch (error) {
      errors.push({
        batch: Math.floor(i / BATCH_SIZE) + 1,
        message: error.message || "Failed to update inventory",
      });
    }
  }

  return {
    success: errors.length === 0,
    totalUpdated: results.reduce((sum, r) => sum + r.itemsUpdated, 0),
    totalBatches: Math.ceil(items.length / BATCH_SIZE),
    results,
    errors,
  };
}
