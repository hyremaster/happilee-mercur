import { UIMatch } from "react-router-dom"

import { useSale } from "@hooks/api/store-pricing"

export const Breadcrumb = (props: UIMatch<unknown>) => {
  const { id } = props.params || {}
  const { data } = useSale(id ?? "")
  return data ? <span>{data.sale.title}</span> : null
}
