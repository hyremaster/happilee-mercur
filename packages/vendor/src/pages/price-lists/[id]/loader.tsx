import { LoaderFunctionArgs } from "react-router-dom"

import { fetchQuery } from "@lib/client"
import { queryClient } from "@lib/query-client"

export const loader = async ({ params }: LoaderFunctionArgs) => {
  const id = params.id as string
  return queryClient.ensureQueryData({
    queryKey: ["vendor-sales", "detail", id],
    queryFn: async () => await fetchQuery(`/vendor/sales/${id}`, { method: "GET" }),
  })
}
