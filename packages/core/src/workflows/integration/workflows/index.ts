import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import {
  applyIntegrationInventoryStep,
  ApplyIntegrationInventoryStepInput,
} from "../steps/apply-integration-inventory"
import {
  reconcileIntegrationInventoryStep,
  ReconcileIntegrationInventoryStepInput,
} from "../steps/reconcile-integration-inventory"
import {
  projectIntegrationProductsStep,
  ProjectIntegrationProductsStepInput,
} from "../steps/project-integration-products"
import {
  syncIntegrationCatalogStreamStep,
  SyncIntegrationCatalogStreamStepInput,
} from "../steps/sync-integration-catalog-stream"
import {
  syncIntegrationSalesStep,
  SyncIntegrationSalesStepInput,
} from "../steps/sync-integration-sales"
import {
  syncIntegrationLocationsStep,
  SyncIntegrationLocationsStepInput,
} from "../steps/sync-integration-locations"
import {
  updateIntegrationLocationMappingStep,
  UpdateIntegrationLocationMappingStepInput,
} from "../steps/update-integration-location-mapping"
import {
  deleteStoreIntegrationStep,
  DeleteStoreIntegrationStepInput,
} from "../steps/delete-store-integration"
import {
  testStoreIntegrationStep,
  TestStoreIntegrationStepInput,
} from "../steps/test-store-integration"
import {
  upsertStoreIntegrationStep,
  UpsertStoreIntegrationStepInput,
} from "../steps/upsert-store-integration"

export const upsertStoreIntegrationWorkflowId = "upsert-store-integration"

/** Save a store's connection. Input credentials must already be encrypted. */
export const upsertStoreIntegrationWorkflow = createWorkflow(
  upsertStoreIntegrationWorkflowId,
  function (input: UpsertStoreIntegrationStepInput) {
    const saved = upsertStoreIntegrationStep(input)
    return new WorkflowResponse(saved)
  }
)

export const testStoreIntegrationWorkflowId = "test-store-integration"

/** Test a saved connection and record its status. */
export const testStoreIntegrationWorkflow = createWorkflow(
  testStoreIntegrationWorkflowId,
  function (input: TestStoreIntegrationStepInput) {
    const result = testStoreIntegrationStep(input)
    return new WorkflowResponse(result)
  }
)

export const deleteStoreIntegrationWorkflowId = "delete-store-integration"

export const deleteStoreIntegrationWorkflow = createWorkflow(
  deleteStoreIntegrationWorkflowId,
  function (input: DeleteStoreIntegrationStepInput) {
    const deleted = deleteStoreIntegrationStep(input)
    return new WorkflowResponse(deleted)
  }
)

export const syncIntegrationLocationsWorkflowId = "sync-integration-locations"

/**
 * Converge a store's external locations to what the provider reports.
 * Never throws for provider/API failures: the returned run carries the error.
 * `already_running` is true when another sync for the same store/provider
 * holds the lock.
 */
export const syncIntegrationLocationsWorkflow = createWorkflow(
  syncIntegrationLocationsWorkflowId,
  function (input: SyncIntegrationLocationsStepInput) {
    const result = syncIntegrationLocationsStep(input)
    return new WorkflowResponse(result)
  }
)

export const updateIntegrationLocationMappingWorkflowId =
  "update-integration-location-mapping"

export const updateIntegrationLocationMappingWorkflow = createWorkflow(
  updateIntegrationLocationMappingWorkflowId,
  function (input: UpdateIntegrationLocationMappingStepInput) {
    const location = updateIntegrationLocationMappingStep(input)
    return new WorkflowResponse(location)
  }
)

export const syncIntegrationCatalogStreamWorkflowId = "sync-integration-catalog-stream"

/**
 * Pull one catalogue stream (items, prices, stock) into the staging tables.
 * Never throws for provider/API failures: the returned run carries the error.
 */
export const syncIntegrationCatalogStreamWorkflow = createWorkflow(
  syncIntegrationCatalogStreamWorkflowId,
  function (input: SyncIntegrationCatalogStreamStepInput) {
    const result = syncIntegrationCatalogStreamStep(input)
    return new WorkflowResponse(result)
  }
)

export const applyIntegrationInventoryWorkflowId = "apply-integration-inventory"

/**
 * Write staged stock to inventory levels. Uses staged data only. Never throws
 * for row failures: the returned run carries the counts.
 */
export const applyIntegrationInventoryWorkflow = createWorkflow(
  applyIntegrationInventoryWorkflowId,
  function (input: ApplyIntegrationInventoryStepInput) {
    const result = applyIntegrationInventoryStep(input)
    return new WorkflowResponse(result)
  }
)

export const reconcileIntegrationInventoryWorkflowId = "reconcile-integration-inventory"

/**
 * Nightly check of inventory levels against staged stock: corrects drift and
 * reports it on the run. Uses staged data only.
 */
export const reconcileIntegrationInventoryWorkflow = createWorkflow(
  reconcileIntegrationInventoryWorkflowId,
  function (input: ReconcileIntegrationInventoryStepInput) {
    const result = reconcileIntegrationInventoryStep(input)
    return new WorkflowResponse(result)
  }
)

export const projectIntegrationProductsWorkflowId = "project-integration-products"

/**
 * Turn staged items into draft products. Uses staged data only. Never throws
 * for item failures: the returned run carries the counts.
 */
export const projectIntegrationProductsWorkflow = createWorkflow(
  projectIntegrationProductsWorkflowId,
  function (input: ProjectIntegrationProductsStepInput) {
    const result = projectIntegrationProductsStep(input)
    return new WorkflowResponse(result)
  }
)

export const syncIntegrationSalesWorkflowId = "sync-integration-sales"

/**
 * Pull POS bills into staging (delta, nightly resync or backfill). Never
 * throws for provider/API failures: the returned run carries the error.
 */
export const syncIntegrationSalesWorkflow = createWorkflow(
  syncIntegrationSalesWorkflowId,
  function (input: SyncIntegrationSalesStepInput) {
    const result = syncIntegrationSalesStep(input)
    return new WorkflowResponse(result)
  }
)
