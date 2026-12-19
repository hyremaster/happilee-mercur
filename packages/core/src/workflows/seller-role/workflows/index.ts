import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import {
  createSellerCustomRoleStep,
  deleteSellerCustomRoleStep,
  SellerRoleActor,
  setSellerRolePoliciesStep,
  updateSellerCustomRoleStep,
  validateSellerRoleStep,
} from "../steps"

export type CreateSellerRoleWorkflowInput = {
  seller_id: string
  actor: SellerRoleActor
  name: string
  description?: string | null
  permissions: string[]
}

export const createSellerRoleWorkflow = createWorkflow(
  "create-seller-role",
  function (input: CreateSellerRoleWorkflowInput) {
    const validated = validateSellerRoleStep(input)
    const role = createSellerCustomRoleStep(
      transform({ input, validated }, ({ input, validated }) => ({
        seller_id: input.seller_id,
        label: validated.label as string,
        description: input.description ?? null,
      }))
    )
    setSellerRolePoliciesStep(
      transform({ role, validated }, ({ role, validated }) => ({
        role_id: role.id,
        permissions: validated.permissions,
      }))
    )
    return new WorkflowResponse(role)
  }
)

export type UpdateSellerRoleWorkflowInput = {
  seller_id: string
  actor: SellerRoleActor
  role_id: string
  name?: string
  description?: string | null
  permissions?: string[]
}

export const updateSellerRoleWorkflow = createWorkflow(
  "update-seller-role",
  function (input: UpdateSellerRoleWorkflowInput) {
    const validated = validateSellerRoleStep(input)
    updateSellerCustomRoleStep(
      transform({ input, validated }, ({ input, validated }) => ({
        seller_id: input.seller_id,
        role_id: input.role_id,
        label: validated.label,
        description: validated.description,
      }))
    )
    setSellerRolePoliciesStep(
      transform({ input, validated }, ({ input, validated }) => ({
        role_id: input.role_id,
        permissions: validated.permissions,
      }))
    )
    return new WorkflowResponse(input.role_id)
  }
)

export type DeleteSellerRoleWorkflowInput = {
  seller_id: string
  actor: SellerRoleActor
  role_id: string
  reassign_to?: string | null
}

export const deleteSellerRoleWorkflow = createWorkflow(
  "delete-seller-role",
  function (input: DeleteSellerRoleWorkflowInput) {
    const validated = validateSellerRoleStep(
      transform({ input }, ({ input }) => ({ ...input, deleting: true }))
    )
    deleteSellerCustomRoleStep(
      transform({ input, validated }, ({ input, validated }) => ({
        seller_id: input.seller_id,
        role_id: input.role_id,
        reassign_to: validated.reassign_to,
      }))
    )
    return new WorkflowResponse(input.role_id)
  }
)
