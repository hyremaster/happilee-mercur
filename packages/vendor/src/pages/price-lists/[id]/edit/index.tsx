// Route: /price-lists/:id/edit
import { useParams } from "react-router-dom"

import { RouteFocusModal } from "@components/modals"
import { useSale } from "@hooks/api/store-pricing"

import { SaleWizard } from "../../_components/sale-wizard/sale-wizard"

export const Component = () => {
  const { id } = useParams()
  const { data, isPending, isError, error } = useSale(id!)
  if (isError) {
    throw error
  }
  return (
    <RouteFocusModal>
      {!isPending && data && (
        <SaleWizard sale={data.sale} productIdsHint={[...new Set(data.lines.map((l) => l.product_id))]} />
      )}
    </RouteFocusModal>
  )
}
